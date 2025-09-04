import { EventEmitter } from 'events';
import { 
  ConversationContext,
  ExtractedEntity,
  QueryExecution,
  UserPreferences
} from '../types/agent.types.js';
import { AgentMessage } from '../types/agent.types.js';

export interface ConversationContextConfig {
  maxContextSize: number;
  contextTTL: number; // Time to live in milliseconds
  maxQueryHistory: number;
  enableEntityExtraction: boolean;
  enableIntentDetection: boolean;
}

interface ContextSession {
  context: ConversationContext;
  lastAccessed: number;
  createdAt: number;
}

interface IntentPattern {
  pattern: RegExp;
  intent: string;
  confidence: number;
}

interface EntityPattern {
  pattern: RegExp;
  type: string;
  confidence: number;
}

export class ConversationContextManager extends EventEmitter {
  private sessions: Map<string, ContextSession> = new Map();
  private readonly config: ConversationContextConfig;
  private cleanupInterval: NodeJS.Timeout;
  
  // Built-in patterns for intent and entity detection
  private readonly intentPatterns: IntentPattern[] = [
    {
      pattern: /(?:show|display|list|get|find|search)\s+(?:all\s+)?(?:customers?|clients?)/i,
      intent: 'list_customers',
      confidence: 0.8
    },
    {
      pattern: /(?:find|search|look\s+for)\s+customer\s+(?:with|having|named|called)\s+([\w\s]+)/i,
      intent: 'find_customer',
      confidence: 0.9
    },
    {
      pattern: /(?:show|get|display)\s+(?:sales|revenue|orders?)\s+(?:for\s+)?(?:today|yesterday|this\s+week|this\s+month|this\s+year)/i,
      intent: 'sales_report',
      confidence: 0.85
    },
    {
      pattern: /(?:create|add|new)\s+(?:customer|client|record)/i,
      intent: 'create_customer',
      confidence: 0.8
    },
    {
      pattern: /(?:update|modify|change|edit)\s+(?:customer|record)\s+([\w\s]+)/i,
      intent: 'update_customer',
      confidence: 0.8
    },
    {
      pattern: /(?:delete|remove)\s+(?:customer|record)\s+([\w\s]+)/i,
      intent: 'delete_customer',
      confidence: 0.8
    },
    {
      pattern: /(?:show|get|list)\s+(?:items?|products?|inventory)/i,
      intent: 'list_items',
      confidence: 0.8
    },
    {
      pattern: /(?:what|which|show)\s+(?:are\s+)?(?:custom\s+)?(?:fields?|columns?)\s+(?:for\s+|in\s+|on\s+)?([\w\s]+)/i,
      intent: 'schema_inquiry',
      confidence: 0.7
    },
    {
      pattern: /(?:run|execute)\s+(?:query|sql|suiteql)/i,
      intent: 'execute_query',
      confidence: 0.9
    },
    {
      pattern: /(?:help|what\s+can|how\s+do|explain)/i,
      intent: 'help_request',
      confidence: 0.6
    }
  ];

  private readonly entityPatterns: EntityPattern[] = [
    {
      pattern: /\b([A-Z][\w\s]{2,30})\s+(?:company|corp|inc|ltd|llc)/i,
      type: 'company_name',
      confidence: 0.8
    },
    {
      pattern: /\b([A-Z][a-z]+\s+[A-Z][a-z]+)\b/g,
      type: 'person_name',
      confidence: 0.7
    },
    {
      pattern: /\b[\w.-]+@[\w.-]+\.\w+\b/g,
      type: 'email',
      confidence: 0.95
    },
    {
      pattern: /\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/g,
      type: 'phone',
      confidence: 0.85
    },
    {
      pattern: /\$\d{1,3}(?:,\d{3})*(?:\.\d{2})?/g,
      type: 'currency',
      confidence: 0.9
    },
    {
      pattern: /\b\d{1,2}\/\d{1,2}\/\d{4}\b|\b\d{4}-\d{2}-\d{2}\b/g,
      type: 'date',
      confidence: 0.8
    },
    {
      pattern: /\b(?:customer|client)\s+(?:id|#)\s*(\d+)\b/i,
      type: 'customer_id',
      confidence: 0.9
    },
    {
      pattern: /\b(?:order|invoice|transaction)\s+(?:id|#|number)\s*([A-Z0-9-]+)\b/i,
      type: 'transaction_id',
      confidence: 0.85
    }
  ];

  constructor(config: Partial<ConversationContextConfig> = {}) {
    super();
    
    this.config = {
      maxContextSize: 100, // Max messages per session
      contextTTL: 24 * 60 * 60 * 1000, // 24 hours
      maxQueryHistory: 50,
      enableEntityExtraction: true,
      enableIntentDetection: true,
      ...config
    };

    // Setup cleanup interval
    this.cleanupInterval = setInterval(() => {
      this.cleanupExpiredSessions();
    }, 60 * 60 * 1000); // Run every hour

    console.log('ConversationContextManager initialized with config:', this.config);
  }

  /**
   * Get or create conversation context for a session
   */
  getContext(sessionId: string, userId: string = 'unknown'): ConversationContext {
    let session = this.sessions.get(sessionId);
    
    if (!session) {
      session = this.createNewSession(sessionId, userId);
      this.sessions.set(sessionId, session);
      
      this.emit('contextCreated', { sessionId, userId });
    }
    
    session.lastAccessed = Date.now();
    return session.context;
  }

  /**
   * Update context with new information
   */
  updateContext(sessionId: string, key: string, value: any): void {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session '${sessionId}' not found`);
    }

    // Update context metadata
    if (!session.context.userPreferences) {
      session.context.userPreferences = this.getDefaultUserPreferences();
    }

    // Store custom data in metadata
    if (!session.context.userPreferences) {
      (session.context as any)[key] = value;
    }
    
    session.lastAccessed = Date.now();
    session.context.lastUpdate = Date.now();
    
    this.emit('contextUpdated', { sessionId, key, value });
  }

  /**
   * Add a message to the conversation context
   */
  addMessage(sessionId: string, message: AgentMessage): void {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session '${sessionId}' not found`);
    }

    const context = session.context;
    
    // Add message to history
    context.messages.push(message);
    
    // Limit context size
    if (context.messages.length > this.config.maxContextSize) {
      context.messages = context.messages.slice(-this.config.maxContextSize);
    }

    // Extract entities if enabled
    if (this.config.enableEntityExtraction && typeof message.content === 'string') {
      const entities = this.extractEntities(message.content);
      entities.forEach(entity => {
        const key = `${entity.type}_${Date.now()}`;
        context.entities.set(key, entity);
      });
    }

    // Detect intent if enabled
    if (this.config.enableIntentDetection && typeof message.content === 'string') {
      const intent = this.detectIntent(message.content);
      if (intent) {
        context.currentIntent = intent;
      }
    }
    
    session.lastAccessed = Date.now();
    context.lastUpdate = Date.now();
    
    this.emit('messageAdded', { sessionId, messageId: message.id });
  }

  /**
   * Add a query execution to history
   */
  addQueryExecution(sessionId: string, execution: QueryExecution): void {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session '${sessionId}' not found`);
    }

    const context = session.context;
    context.queryHistory.push(execution);
    
    // Limit query history size
    if (context.queryHistory.length > this.config.maxQueryHistory) {
      context.queryHistory = context.queryHistory.slice(-this.config.maxQueryHistory);
    }
    
    session.lastAccessed = Date.now();
    context.lastUpdate = Date.now();
    
    this.emit('queryExecuted', { sessionId, queryId: execution.id });
  }

  /**
   * Get conversation summary
   */
  getConversationSummary(sessionId: string): {
    messageCount: number;
    queryCount: number;
    entityCount: number;
    currentIntent?: string;
    recentQueries: QueryExecution[];
    sessionAge: number;
  } | null {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return null;
    }

    const context = session.context;
    const now = Date.now();
    
    return {
      messageCount: context.messages.length,
      queryCount: context.queryHistory.length,
      entityCount: context.entities.size,
      currentIntent: context.currentIntent,
      recentQueries: context.queryHistory.slice(-5),
      sessionAge: now - session.createdAt
    };
  }

  /**
   * Search for similar past queries
   */
  findSimilarQueries(
    sessionId: string,
    query: string,
    limit: number = 5
  ): QueryExecution[] {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return [];
    }

    const queryLower = query.toLowerCase();
    const context = session.context;
    
    return context.queryHistory
      .filter(exec => exec.query.toLowerCase().includes(queryLower))
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, limit);
  }

  /**
   * Get entities of a specific type
   */
  getEntitiesByType(sessionId: string, entityType: string): ExtractedEntity[] {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return [];
    }

    return Array.from(session.context.entities.values())
      .filter(entity => entity.type === entityType)
      .sort((a, b) => b.confidence - a.confidence);
  }

  /**
   * Clear conversation context
   */
  clearContext(sessionId: string): boolean {
    const deleted = this.sessions.delete(sessionId);
    
    if (deleted) {
      this.emit('contextCleared', { sessionId });
    }
    
    return deleted;
  }

  /**
   * Get all active session IDs
   */
  getActiveSessions(): string[] {
    return Array.from(this.sessions.keys());
  }

  /**
   * Get context manager statistics
   */
  getStats() {
    const now = Date.now();
    let totalMessages = 0;
    let totalQueries = 0;
    let totalEntities = 0;
    
    for (const session of this.sessions.values()) {
      totalMessages += session.context.messages.length;
      totalQueries += session.context.queryHistory.length;
      totalEntities += session.context.entities.size;
    }
    
    return {
      activeSessions: this.sessions.size,
      totalMessages,
      totalQueries,
      totalEntities,
      configuredTTL: this.config.contextTTL,
      enabledFeatures: {
        entityExtraction: this.config.enableEntityExtraction,
        intentDetection: this.config.enableIntentDetection
      }
    };
  }

  /**
   * Cleanup and destroy the context manager
   */
  async cleanup(): Promise<void> {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }
    
    this.sessions.clear();
    this.removeAllListeners();
    
    console.log('ConversationContextManager cleaned up');
  }

  /**
   * Extract entities from text using patterns
   */
  private extractEntities(text: string): ExtractedEntity[] {
    const entities: ExtractedEntity[] = [];
    
    if (!this.config.enableEntityExtraction) {
      return entities;
    }

    for (const pattern of this.entityPatterns) {
      let match;
      pattern.pattern.lastIndex = 0; // Reset regex state
      
      while ((match = pattern.pattern.exec(text)) !== null) {
        entities.push({
          type: pattern.type,
          value: match[1] || match[0],
          confidence: pattern.confidence,
          position: {
            start: match.index,
            end: match.index + match[0].length
          }
        });
        
        // Break if not global pattern
        if (!pattern.pattern.global) break;
      }
    }

    return entities;
  }

  /**
   * Detect intent from text using patterns
   */
  private detectIntent(text: string): string | undefined {
    if (!this.config.enableIntentDetection) {
      return undefined;
    }

    let bestIntent: string | undefined;
    let bestConfidence = 0;

    for (const pattern of this.intentPatterns) {
      if (pattern.pattern.test(text) && pattern.confidence > bestConfidence) {
        bestIntent = pattern.intent;
        bestConfidence = pattern.confidence;
      }
    }

    return bestIntent;
  }

  /**
   * Create a new session
   */
  private createNewSession(sessionId: string, userId: string): ContextSession {
    const now = Date.now();
    
    return {
      context: {
        sessionId,
        userId,
        messages: [],
        entities: new Map(),
        queryHistory: [],
        userPreferences: this.getDefaultUserPreferences(),
        lastUpdate: now
      },
      lastAccessed: now,
      createdAt: now
    };
  }

  /**
   * Get default user preferences
   */
  private getDefaultUserPreferences(): UserPreferences {
    return {
      defaultLimit: 20,
      dateFormat: 'MM/DD/YYYY',
      timezone: 'UTC',
      language: 'en',
      favoriteQueries: [],
      notificationSettings: {
        queryComplete: true,
        errorNotifications: true,
        dailyDigest: false
      }
    };
  }

  /**
   * Clean up expired sessions
   */
  private cleanupExpiredSessions(): void {
    const now = Date.now();
    const expiredSessions: string[] = [];
    
    for (const [sessionId, session] of this.sessions) {
      if (now - session.lastAccessed > this.config.contextTTL) {
        expiredSessions.push(sessionId);
      }
    }
    
    expiredSessions.forEach(sessionId => {
      this.sessions.delete(sessionId);
      this.emit('contextExpired', { sessionId });
    });
    
    if (expiredSessions.length > 0) {
      console.log(`Cleaned up ${expiredSessions.length} expired conversation contexts`);
    }
  }
}
