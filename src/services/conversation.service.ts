/**
 * Conversation Service
 * 
 * Handles business logic for conversations, message processing,
 * and integration with the agent system and NLP pipeline.
 */

import { Database } from '../persistence/database.js';
import { AgentRegistry } from '../core/agent-registry.js';
import { NLPPipeline } from '../nlp/nlp-pipeline.js';
import { logger } from '../utils/logger.js';
import { v4 as uuidv4 } from 'uuid';

// Types
import { 
  ConversationContext, 
  ConversationMessage, 
  MessageRole,
  ConversationMetadata 
} from '../types/conversation.types.js';
import { NLPResult } from '../types/nlp.js';
import { OrchestrationRequest } from '../agents/orchestrator-agent.js';

export interface ConversationServiceConfig {
  /** Maximum number of messages to keep in memory per conversation */
  maxMessagesInMemory?: number;
  /** Maximum conversation history to store */
  maxConversationHistory?: number;
  /** Enable conversation persistence */
  enablePersistence?: boolean;
  /** Auto-expire conversations after inactivity (ms) */
  conversationTtl?: number;
}

export interface ProcessMessageRequest {
  conversationId?: string;
  message: string;
  context?: ConversationContext;
  userId?: string;
  metadata?: Record<string, any>;
}

export interface ProcessMessageResult {
  conversationId: string;
  response: string;
  nlpResult?: NLPResult;
  agentResponse?: any;
  metadata: ConversationMetadata;
  suggestions?: string[];
  errors?: string[];
}

export interface ConversationSummary {
  id: string;
  userId?: string;
  messageCount: number;
  createdAt: Date;
  updatedAt: Date;
  lastMessage?: string;
  metadata: ConversationMetadata;
}

export class ConversationService {
  private database: Database | null;
  private agentRegistry: AgentRegistry | null = null;
  private nlpPipeline: NLPPipeline | null = null;
  private config: ConversationServiceConfig;
  
  // In-memory conversation cache
  private conversationCache = new Map<string, {
    context: ConversationContext;
    messages: ConversationMessage[];
    lastActivity: Date;
  }>();

  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(
    database: Database | null,
    config?: ConversationServiceConfig
  ) {
    this.database = database;
    this.config = {
      maxMessagesInMemory: 50,
      maxConversationHistory: 1000,
      enablePersistence: !!database,
      conversationTtl: 24 * 60 * 60 * 1000, // 24 hours
      ...config
    };

    logger.info('ConversationService initialized', { config: this.config });
  }

  async initialize(): Promise<void> {
    try {
      logger.info('Initializing ConversationService...');

      // Setup cleanup interval for expired conversations
      this.setupCleanupInterval();

      // Initialize database tables if persistence is enabled
      if (this.config.enablePersistence && this.database) {
        await this.initializeDatabaseTables();
      }

      logger.info('ConversationService initialization complete');
    } catch (error) {
      logger.error('Failed to initialize ConversationService', { 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    }
  }

  /**
   * Set dependencies (for dependency injection)
   */
  setDependencies(agentRegistry?: AgentRegistry, nlpPipeline?: NLPPipeline): void {
    this.agentRegistry = agentRegistry || null;
    this.nlpPipeline = nlpPipeline || null;
    
    logger.info('ConversationService dependencies set', {
      hasAgents: !!this.agentRegistry,
      hasNLP: !!this.nlpPipeline
    });
  }

  /**
   * Process a message through the complete pipeline
   */
  async processMessage(request: ProcessMessageRequest): Promise<ProcessMessageResult> {
    const startTime = Date.now();
    const conversationId = request.conversationId || uuidv4();

    try {
      logger.info('Processing message', { 
        conversationId, 
        messageLength: request.message.length,
        hasContext: !!request.context 
      });

      // Get or create conversation context
      const context = await this.getOrCreateConversationContext(
        conversationId, 
        request.context,
        request.userId
      );

      // Add user message to conversation
      const userMessage: ConversationMessage = {
        id: uuidv4(),
        conversationId,
        role: MessageRole.USER,
        content: request.message,
        timestamp: new Date(),
        metadata: request.metadata || {}
      };

      await this.addMessageToConversation(conversationId, userMessage);

      let nlpResult: NLPResult | undefined;
      let agentResponse: any;
      let response: string;
      let suggestions: string[] = [];
      let errors: string[] = [];

      // Process through NLP pipeline if available
      if (this.nlpPipeline) {
        try {
          nlpResult = await this.nlpPipeline.process(request.message, context);
          logger.debug('NLP processing complete', { 
            intent: nlpResult.intent?.intent,
            entityCount: nlpResult.entities?.entities?.length || 0
          });
          
          if (nlpResult.suggestions) {
            suggestions.push(...nlpResult.suggestions);
          }
          
          if (nlpResult.errors) {
            errors.push(...nlpResult.errors);
          }
        } catch (error) {
          logger.error('NLP processing failed', { error: error instanceof Error ? error.message : 'Unknown error' });
          errors.push('Natural language processing failed');
        }
      }

      // Process through agent system if available and needed
      if (this.agentRegistry && nlpResult) {
        try {
          agentResponse = await this.processWithAgents(nlpResult, context);
          response = agentResponse.response || nlpResult.response || 'Query processed successfully';
        } catch (error) {
          logger.error('Agent processing failed', { error: error instanceof Error ? error.message : 'Unknown error' });
          errors.push('Agent processing failed');
          response = nlpResult.response || 'I encountered an error processing your request';
        }
      } else {
        response = nlpResult?.response || 'I understand your message, but I need more information to help you';
      }

      // Add assistant response to conversation
      const assistantMessage: ConversationMessage = {
        id: uuidv4(),
        conversationId,
        role: MessageRole.ASSISTANT,
        content: response,
        timestamp: new Date(),
        metadata: {
          nlpResult: nlpResult ? {
            intent: nlpResult.intent?.intent,
            confidence: nlpResult.intent?.confidence,
            entityCount: nlpResult.entities?.entities?.length || 0
          } : undefined,
          agentResponse: agentResponse ? {
            agentId: agentResponse.agentId,
            success: agentResponse.success
          } : undefined,
          processingTime: Date.now() - startTime
        }
      };

      await this.addMessageToConversation(conversationId, assistantMessage);

      // Update conversation metadata
      const metadata: ConversationMetadata = {
        messageCount: await this.getMessageCount(conversationId),
        lastActivity: new Date(),
        nlpStats: nlpResult ? {
          intentConfidence: nlpResult.intent?.confidence || 0,
          entityCount: nlpResult.entities?.entities?.length || 0
        } : undefined,
        processingTime: Date.now() - startTime
      };

      // Persist conversation if enabled
      if (this.config.enablePersistence) {
        await this.persistConversationUpdate(conversationId, metadata);
      }

      const result: ProcessMessageResult = {
        conversationId,
        response,
        nlpResult,
        agentResponse,
        metadata,
        suggestions: suggestions.length > 0 ? suggestions : undefined,
        errors: errors.length > 0 ? errors : undefined
      };

      logger.info('Message processing complete', {
        conversationId,
        processingTime: metadata.processingTime,
        success: errors.length === 0
      });

      return result;

    } catch (error) {
      logger.error('Message processing failed', { 
        conversationId,
        error: error instanceof Error ? error.message : 'Unknown error',
        processingTime: Date.now() - startTime
      });

      return {
        conversationId,
        response: 'I apologize, but I encountered an error processing your message. Please try again.',
        metadata: {
          messageCount: 0,
          lastActivity: new Date(),
          processingTime: Date.now() - startTime,
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        errors: [error instanceof Error ? error.message : 'Unknown error']
      };
    }
  }

  /**
   * Get conversation history
   */
  async getConversationHistory(
    conversationId: string,
    limit?: number,
    offset?: number
  ): Promise<ConversationMessage[]> {
    try {
      // Try cache first
      const cached = this.conversationCache.get(conversationId);
      if (cached) {
        const messages = cached.messages;
        const start = offset || 0;
        const end = limit ? start + limit : messages.length;
        return messages.slice(start, end);
      }

      // Fallback to database if persistence is enabled
      if (this.config.enablePersistence && this.database) {
        return await this.database.getConversationMessages(conversationId, limit, offset);
      }

      return [];
    } catch (error) {
      logger.error('Failed to get conversation history', { 
        conversationId,
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      return [];
    }
  }

  /**
   * Get conversation summaries for a user
   */
  async getUserConversations(userId: string, limit = 20, offset = 0): Promise<ConversationSummary[]> {
    try {
      if (this.config.enablePersistence && this.database) {
        return await this.database.getUserConversations(userId, limit, offset);
      }

      // Return from cache for non-persistent setups
      const summaries: ConversationSummary[] = [];
      for (const [id, conversation] of this.conversationCache.entries()) {
        if (conversation.context.userId === userId) {
          const lastMessage = conversation.messages[conversation.messages.length - 1];
          summaries.push({
            id,
            userId,
            messageCount: conversation.messages.length,
            createdAt: conversation.messages[0]?.timestamp || new Date(),
            updatedAt: conversation.lastActivity,
            lastMessage: lastMessage?.content,
            metadata: {
              messageCount: conversation.messages.length,
              lastActivity: conversation.lastActivity
            }
          });
        }
      }

      return summaries
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
        .slice(offset, offset + limit);
    } catch (error) {
      logger.error('Failed to get user conversations', { 
        userId,
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      return [];
    }
  }

  /**
   * Create a new conversation
   */
  async createConversation(userId?: string): Promise<string> {
    const conversationId = uuidv4();
    
    // Create initial context
    const context: ConversationContext = {
      sessionId: conversationId,
      previousQueries: [],
      mentionedEntities: [],
      userId
    };

    this.conversationCache.set(conversationId, {
      context,
      messages: [],
      lastActivity: new Date()
    });

    // Persist if enabled
    if (this.config.enablePersistence && this.database) {
      await this.database.createConversation(conversationId, userId);
    }

    logger.info('New conversation created', { conversationId, userId });
    return conversationId;
  }

  /**
   * Get conversation context
   */
  async getConversation(conversationId: string): Promise<ConversationContext | null> {
    const cached = this.conversationCache.get(conversationId);
    if (cached) {
      return cached.context;
    }

    // Try to load from database if persistence is enabled
    if (this.config.enablePersistence && this.database) {
      const conversation = await this.database.getConversation(conversationId);
      if (conversation) {
        // Reconstruct context from database data
        const context: ConversationContext = {
          sessionId: conversationId,
          previousQueries: [],
          mentionedEntities: [],
          userId: conversation.userId
        };
        return context;
      }
    }

    return null;
  }

  /**
   * Get conversation messages (alias for getConversationHistory)
   */
  async getConversationMessages(
    conversationId: string,
    limit?: number,
    offset?: number
  ): Promise<ConversationMessage[]> {
    return this.getConversationHistory(conversationId, limit, offset);
  }

  /**
   * Get conversation summary
   */
  async getConversationSummary(conversationId: string): Promise<ConversationSummary | null> {
    const cached = this.conversationCache.get(conversationId);
    if (cached) {
      const firstMessage = cached.messages[0];
      const lastMessage = cached.messages[cached.messages.length - 1];
      
      return {
        id: conversationId,
        userId: cached.context.userId,
        messageCount: cached.messages.length,
        createdAt: firstMessage?.timestamp || cached.lastActivity,
        updatedAt: cached.lastActivity,
        lastMessage: lastMessage?.content,
        metadata: {
          messageCount: cached.messages.length,
          lastActivity: cached.lastActivity
        }
      };
    }

    // Try database if persistence is enabled
    if (this.config.enablePersistence && this.database) {
      const summaries = await this.database.getUserConversations('', 1, 0);
      return summaries.length > 0 ? summaries[0] : null;
    }

    return null;
  }

  /**
   * Update conversation status/metadata
   */
  async updateConversationStatus(conversationId: string, status: string, metadata?: Record<string, any>): Promise<void> {
    const cached = this.conversationCache.get(conversationId);
    if (cached) {
      cached.lastActivity = new Date();
      if (metadata) {
        cached.context = { ...cached.context, ...metadata };
      }
    }

    // Persist if enabled
    if (this.config.enablePersistence && this.database) {
      await this.database.updateConversationMetadata(conversationId, {
        messageCount: cached?.messages.length || 0,
        lastActivity: new Date(),
        ...metadata
      });
    }

    logger.info('Conversation status updated', { conversationId, status });
  }

  /**
   * Process message with streaming support
   */
  async processMessageWithStreaming(
    request: ProcessMessageRequest,
    onChunk: (chunk: string) => void
  ): Promise<ProcessMessageResult> {
    // For now, just call regular processMessage and emit the full response
    // In a real implementation, this would stream chunks as they're generated
    const result = await this.processMessage(request);
    
    // Emit the response in chunks for streaming effect
    const response = result.response;
    const chunkSize = 50;
    for (let i = 0; i < response.length; i += chunkSize) {
      const chunk = response.slice(i, i + chunkSize);
      onChunk(chunk);
      await new Promise(resolve => setTimeout(resolve, 10)); // Small delay for streaming effect
    }

    return result;
  }

  /**
   * Delete a conversation
   */
  async deleteConversation(conversationId: string): Promise<boolean> {
    try {
      // Remove from cache
      this.conversationCache.delete(conversationId);

      // Remove from database if persistence is enabled
      if (this.config.enablePersistence && this.database) {
        await this.database.deleteConversation(conversationId);
      }

      logger.info('Conversation deleted', { conversationId });
      return true;
    } catch (error) {
      logger.error('Failed to delete conversation', { 
        conversationId,
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      return false;
    }
  }

  /**
   * Cleanup expired conversations
   */
  async cleanupExpiredConversations(): Promise<number> {
    try {
      const now = Date.now();
      const expiredIds: string[] = [];

      // Check cache for expired conversations
      for (const [id, conversation] of this.conversationCache.entries()) {
        if (now - conversation.lastActivity.getTime() > this.config.conversationTtl!) {
          expiredIds.push(id);
        }
      }

      // Remove expired conversations
      for (const id of expiredIds) {
        await this.deleteConversation(id);
      }

      if (expiredIds.length > 0) {
        logger.info('Cleaned up expired conversations', { count: expiredIds.length });
      }

      return expiredIds.length;
    } catch (error) {
      logger.error('Failed to cleanup expired conversations', { 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      return 0;
    }
  }

  /**
   * Get service health status
   */
  async getHealthStatus(): Promise<{
    status: 'healthy' | 'unhealthy' | 'degraded';
    details: Record<string, any>;
  }> {
    try {
      const details: Record<string, any> = {
        cacheSize: this.conversationCache.size,
        persistenceEnabled: this.config.enablePersistence,
        hasAgentRegistry: !!this.agentRegistry,
        hasNLPPipeline: !!this.nlpPipeline
      };

      // Check database health if persistence is enabled
      if (this.config.enablePersistence && this.database) {
        const dbHealth = await this.database.healthCheck();
        details.database = dbHealth;
      }

      const allHealthy = !details.database || details.database.status === 'healthy';
      
      return {
        status: allHealthy ? 'healthy' : 'degraded',
        details
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        details: {
          error: error instanceof Error ? error.message : 'Unknown error'
        }
      };
    }
  }

  /**
   * Shutdown the service
   */
  async shutdown(): Promise<void> {
    logger.info('Shutting down ConversationService...');

    // Clear cleanup interval
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }

    // Clear cache
    this.conversationCache.clear();

    logger.info('ConversationService shutdown complete');
  }

  private async getOrCreateConversationContext(
    conversationId: string,
    providedContext?: ConversationContext,
    userId?: string
  ): Promise<ConversationContext> {
    let cached = this.conversationCache.get(conversationId);
    
    if (!cached) {
      const context: ConversationContext = providedContext || {
        sessionId: conversationId,
        previousQueries: [],
        mentionedEntities: [],
        userId
      };

      cached = {
        context,
        messages: [],
        lastActivity: new Date()
      };

      this.conversationCache.set(conversationId, cached);
      
      logger.debug('Created new conversation context', { conversationId, userId });
    } else {
      // Update activity timestamp
      cached.lastActivity = new Date();
      
      // Update context with provided information
      if (providedContext) {
        cached.context = { ...cached.context, ...providedContext };
      }
    }

    return cached.context;
  }

  private async addMessageToConversation(
    conversationId: string,
    message: ConversationMessage
  ): Promise<void> {
    const cached = this.conversationCache.get(conversationId);
    if (cached) {
      cached.messages.push(message);
      
      // Trim messages if we exceed the limit
      if (cached.messages.length > this.config.maxMessagesInMemory!) {
        cached.messages = cached.messages.slice(-this.config.maxMessagesInMemory!);
      }
      
      cached.lastActivity = new Date();
    }

    // Persist message if enabled
    if (this.config.enablePersistence && this.database) {
      await this.database.saveMessage(message);
    }
  }

  private async processWithAgents(nlpResult: NLPResult, context: ConversationContext): Promise<any> {
    if (!this.agentRegistry) {
      throw new Error('Agent registry not available');
    }

    // Get orchestrator agent
    const orchestrator = this.agentRegistry.getAgent('orchestrator_agent');
    if (!orchestrator) {
      throw new Error('Orchestrator agent not found');
    }

    // Create orchestration request
    const request: OrchestrationRequest = {
      query: nlpResult.originalQuery,
      sessionId: context.sessionId,
      userId: context.userId
    };

    // Execute orchestration
    const result = await orchestrator.execute(request);
    
    logger.debug('Agent orchestration complete', { 
      success: result.success,
      stepsExecuted: result.steps?.length || 0
    });

    return {
      agentId: orchestrator.getId(),
      success: result.success,
      response: result.response,
      data: result.data,
      steps: result.steps
    };
  }

  private async getMessageCount(conversationId: string): Promise<number> {
    const cached = this.conversationCache.get(conversationId);
    return cached ? cached.messages.length : 0;
  }

  private async initializeDatabaseTables(): Promise<void> {
    if (!this.database) {
      return;
    }

    logger.info('Initializing conversation database tables...');
    await this.database.initializeConversationTables();
  }

  private async persistConversationUpdate(
    conversationId: string, 
    metadata: ConversationMetadata
  ): Promise<void> {
    if (!this.database) {
      return;
    }

    await this.database.updateConversationMetadata(conversationId, metadata);
  }

  private setupCleanupInterval(): void {
    if (this.config.conversationTtl! > 0) {
      // Run cleanup every hour
      this.cleanupInterval = setInterval(() => {
        this.cleanupExpiredConversations().catch(error => {
          logger.error('Cleanup interval failed', { 
            error: error instanceof Error ? error.message : 'Unknown error' 
          });
        });
      }, 60 * 60 * 1000);
      
      logger.info('Conversation cleanup interval started', {
        intervalMs: 60 * 60 * 1000,
        conversationTtlMs: this.config.conversationTtl
      });
    }
  }
}

export default ConversationService;