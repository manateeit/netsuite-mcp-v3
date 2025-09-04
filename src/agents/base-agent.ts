import { EventEmitter } from 'events';
import { SuiteQLClient } from '../suiteql-client.js';
import { NetSuiteRestClient } from '../rest-api-client.js';
import { MessageBus } from '../core/message-bus.js';
import { ConversationContextManager } from '../context/conversation-context.js';
import { NLPPipeline } from '../nlp/nlp-pipeline.js';
import { Database } from '../persistence/database.js';
import { ConversationService } from '../services/conversation.service.js';
import {
  AgentMessage,
  AgentResponse,
  AgentConfig,
  AgentCapability,
  TaskExecution
} from '../types/agent.types.js';

export interface BaseAgentDependencies {
  logger: any;
  messageBus: MessageBus;
  nlpPipeline: NLPPipeline;
  database?: Database;
  conversationService?: ConversationService;
  // Legacy dependencies - optional for backward compatibility
  suiteQLClient?: SuiteQLClient;
  restClient?: NetSuiteRestClient;
  conversationContext?: ConversationContextManager;
}

export abstract class BaseAgent extends EventEmitter {
  protected readonly config: AgentConfig;
  protected readonly logger: any;
  protected readonly messageBus: MessageBus;
  protected readonly nlpPipeline: NLPPipeline;
  protected readonly database?: Database;
  protected readonly conversationService?: ConversationService;
  // Legacy dependencies - optional for backward compatibility
  protected readonly suiteQLClient?: SuiteQLClient;
  protected readonly restClient?: NetSuiteRestClient;
  protected readonly conversationContext?: ConversationContextManager;
  protected readonly activeExecutions: Map<string, TaskExecution> = new Map();
  protected isInitialized = false;
  protected lastHealthCheck = 0;
  protected executionStats = {
    totalRequests: 0,
    successfulRequests: 0,
    failedRequests: 0,
    averageResponseTime: 0,
    totalResponseTime: 0
  };

  constructor(
    config: AgentConfig,
    dependencies: BaseAgentDependencies
  ) {
    super();
    this.config = config;
    this.logger = dependencies.logger;
    this.messageBus = dependencies.messageBus;
    this.nlpPipeline = dependencies.nlpPipeline;
    this.database = dependencies.database;
    this.conversationService = dependencies.conversationService;
    // Legacy dependencies for backward compatibility
    this.suiteQLClient = dependencies.suiteQLClient;
    this.restClient = dependencies.restClient;
    this.conversationContext = dependencies.conversationContext;

    this.setupEventListeners();
    this.setupTimeouts();
  }

  /**
   * Initialize the agent
   */
  async initialize(): Promise<void> {
    try {
      console.log(`Initializing agent: ${this.config.name}`);
      
      // Subscribe to message bus for this agent
      this.messageBus.subscribeToAgent(
        this.config.id,
        this.handleMessage.bind(this)
      );

      // Perform agent-specific initialization
      await this.doInitialize();
      
      this.isInitialized = true;
      this.emit('initialized', { agentId: this.config.id });
      
      console.log(`Agent '${this.config.name}' initialized successfully`);
    } catch (error) {
      console.error(`Failed to initialize agent '${this.config.name}':`, error);
      this.emit('initializationError', { agentId: this.config.id, error });
      throw error;
    }
  }

  /**
   * Process a message
   */
  async processMessage(
    message: AgentMessage,
    timeout?: number
  ): Promise<AgentResponse> {
    const startTime = Date.now();
    const executionTimeout = timeout || this.config.timeout;
    
    // Create task execution record
    const execution: TaskExecution = {
      id: `exec_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      agentId: this.config.id,
      sessionId: message.sessionId,
      startTime,
      status: 'running',
      input: message
    };

    this.activeExecutions.set(execution.id, execution);
    this.executionStats.totalRequests++;

    try {
      // Set execution timeout
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => {
          reject(new Error(`Agent processing timeout after ${executionTimeout}ms`));
        }, executionTimeout);
      });

      // Process message with timeout
      const responsePromise = this.doProcessMessage(message);
      const response = await Promise.race([responsePromise, timeoutPromise]);

      // Update execution record
      const endTime = Date.now();
      const processingTime = endTime - startTime;
      
      execution.endTime = endTime;
      execution.status = 'completed';
      execution.output = {
        ...response,
        processingTimeMs: processingTime
      };

      // Update stats
      this.executionStats.successfulRequests++;
      this.executionStats.totalResponseTime += processingTime;
      this.executionStats.averageResponseTime = 
        this.executionStats.totalResponseTime / this.executionStats.totalRequests;

      this.emit('taskCompleted', {
        agentId: this.config.id,
        executionId: execution.id,
        processingTime
      });

      return execution.output;
    } catch (error) {
      // Update execution record with error
      const endTime = Date.now();
      const processingTime = endTime - startTime;
      
      execution.endTime = endTime;
      execution.status = 'failed';
      execution.error = error instanceof Error ? error.message : String(error);

      this.executionStats.failedRequests++;
      this.executionStats.totalResponseTime += processingTime;
      this.executionStats.averageResponseTime = 
        this.executionStats.totalResponseTime / this.executionStats.totalRequests;

      this.emit('taskFailed', {
        agentId: this.config.id,
        executionId: execution.id,
        error: execution.error,
        processingTime
      });

      // Create error response
      const errorResponse: AgentResponse = {
        id: `response_${execution.id}`,
        type: 'error',
        data: null,
        success: false,
        error: execution.error,
        timestamp: endTime,
        processingTimeMs: processingTime
      };

      return errorResponse;
    } finally {
      // Clean up execution record
      setTimeout(() => {
        this.activeExecutions.delete(execution.id);
      }, 60000); // Keep records for 1 minute
    }
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<boolean> {
    try {
      const now = Date.now();
      
      // Throttle health checks to avoid excessive calls
      if (now - this.lastHealthCheck < 5000) {
        return this.isInitialized;
      }
      
      this.lastHealthCheck = now;
      
      // Basic checks
      if (!this.isInitialized) return false;
      if (!this.config.enabled) return false;
      
      // Test NetSuite connections if available
      let suiteQLOk = true;
      let restOk = true;
      
      if (this.suiteQLClient) {
        const suiteQLHealth = await Promise.allSettled([this.suiteQLClient.testConnection()]);
        suiteQLOk = suiteQLHealth[0].status === 'fulfilled' && (suiteQLHealth[0] as PromiseFulfilledResult<boolean>).value;
      }
      
      if (this.restClient) {
        const restHealth = await Promise.allSettled([this.restClient.testConnection()]);
        restOk = restHealth[0].status === 'fulfilled' && (restHealth[0] as PromiseFulfilledResult<boolean>).value;
      }
      
      // Agent-specific health check
      const agentHealth = await this.doHealthCheck();
      
      const isHealthy = suiteQLOk && restOk && agentHealth;
      
      this.emit('healthCheck', {
        agentId: this.config.id,
        healthy: isHealthy,
        details: {
          suiteQL: suiteQLOk,
          rest: restOk,
          agent: agentHealth
        }
      });
      
      return isHealthy;
    } catch (error) {
      console.error(`Health check failed for agent '${this.config.id}':`, error);
      return false;
    }
  }

  /**
   * Get agent statistics
   */
  getStats() {
    return {
      agentId: this.config.id,
      type: this.config.type,
      name: this.config.name,
      isInitialized: this.isInitialized,
      enabled: this.config.enabled,
      activeExecutions: this.activeExecutions.size,
      executionStats: { ...this.executionStats },
      capabilities: this.config.capabilities.map(cap => cap.name),
      lastHealthCheck: this.lastHealthCheck
    };
  }

  /**
   * Get active executions
   */
  getActiveExecutions(): TaskExecution[] {
    return Array.from(this.activeExecutions.values());
  }

  /**
   * Get agent ID
   */
  getId(): string {
    return this.config.id;
  }

  /**
   * Get agent name
   */
  getName(): string {
    return this.config.name;
  }

  /**
   * Get agent type
   */
  getType(): string {
    return this.config.type;
  }

  /**
   * Get agent description
   */
  getDescription(): string {
    return this.config.description;
  }

  /**
   * Get agent status (alias for getStats)
   */
  getStatus(): any {
    return this.getStats();
  }

  /**
   * Get agent capabilities
   */
  getCapabilities(): AgentCapability[] {
    return this.config.capabilities;
  }

  /**
   * Check if agent is active
   */
  isActive(): boolean {
    return this.isInitialized && this.config.enabled;
  }

  /**
   * Get detailed statistics (alias for getStats)
   */
  getStatistics(): any {
    return this.getStats();
  }

  /**
   * Execute a task
   */
  async execute(request: any): Promise<any> {
    // Convert request to AgentMessage format
    const message: AgentMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      type: request.type || 'generic',
      content: request,
      sessionId: request.sessionId || 'default',
      userId: request.userId,
      timestamp: Date.now()
    };
    
    return await this.processMessage(message);
  }

  /**
   * Cancel a specific execution
   */
  cancelExecution(executionId: string): boolean {
    const execution = this.activeExecutions.get(executionId);
    if (!execution || execution.status !== 'running') {
      return false;
    }

    execution.status = 'failed';
    execution.error = 'Cancelled by user';
    execution.endTime = Date.now();
    
    this.emit('taskCancelled', {
      agentId: this.config.id,
      executionId
    });
    
    return true;
  }

  /**
   * Cleanup agent resources
   */
  async cleanup(): Promise<void> {
    try {
      console.log(`Cleaning up agent: ${this.config.name}`);
      
      // Cancel active executions
      for (const executionId of this.activeExecutions.keys()) {
        this.cancelExecution(executionId);
      }
      
      // Unsubscribe from message bus
      this.messageBus.unsubscribeFromAgent(this.config.id);
      
      // Agent-specific cleanup
      await this.doCleanup();
      
      // Remove all listeners
      this.removeAllListeners();
      
      this.isInitialized = false;
      
      console.log(`Agent '${this.config.name}' cleaned up successfully`);
    } catch (error) {
      console.error(`Failed to cleanup agent '${this.config.name}':`, error);
      throw error;
    }
  }

  // Abstract methods that must be implemented by concrete agents
  protected abstract doInitialize(): Promise<void>;
  protected abstract doProcessMessage(message: AgentMessage): Promise<AgentResponse>;
  protected abstract doHealthCheck(): Promise<boolean>;
  protected abstract doCleanup(): Promise<void>;

  // Helper methods for subclasses
  protected async executeWithRetry<T>(
    operation: () => Promise<T>,
    maxRetries: number = this.config.maxRetries,
    delay: number = 1000
  ): Promise<T> {
    let lastError: Error;
    
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await operation();
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        
        if (attempt === maxRetries) {
          break;
        }
        
        // Exponential backoff
        const waitTime = delay * Math.pow(2, attempt);
        await new Promise(resolve => setTimeout(resolve, waitTime));
        
        console.warn(
          `Agent '${this.config.id}' retry ${attempt + 1}/${maxRetries} after ${waitTime}ms:`,
          lastError.message
        );
      }
    }
    
    throw lastError!;
  }

  protected createResponse(
    type: string,
    data: any,
    success: boolean = true,
    confidence?: number
  ): AgentResponse {
    return {
      id: `response_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      type,
      data,
      success,
      confidence,
      timestamp: Date.now()
    };
  }

  protected validateMessage(message: AgentMessage): void {
    if (!message.id || !message.type || !message.sessionId) {
      throw new Error('Invalid message format: missing required fields');
    }
    
    if (typeof message.content === 'undefined') {
      throw new Error('Invalid message format: content is required');
    }
  }

  protected updateConversationContext(
    sessionId: string,
    key: string,
    value: any
  ): void {
    this.conversationContext?.updateContext(sessionId, key, value);
  }

  protected getConversationContext(sessionId: string): any {
    return this.conversationContext?.getContext(sessionId);
  }

  private async handleMessage(message: AgentMessage): Promise<void> {
    try {
      this.validateMessage(message);
      
      const response = await this.processMessage(message);
      
      // Send response back via message bus
      this.messageBus.sendResponse(message.id, response);
    } catch (error) {
      const errorResponse: AgentResponse = {
        id: `response_${message.id}`,
        type: 'error',
        data: null,
        success: false,
        error: error instanceof Error ? error.message : String(error),
        timestamp: Date.now()
      };
      
      this.messageBus.sendResponse(message.id, errorResponse);
    }
  }

  private setupEventListeners(): void {
    // Log agent events
    this.on('taskCompleted', (data) => {
      console.log(`Agent '${this.config.id}' completed task in ${data.processingTime}ms`);
    });
    
    this.on('taskFailed', (data) => {
      console.error(`Agent '${this.config.id}' task failed:`, data.error);
    });
  }

  private setupTimeouts(): void {
    // Clean up old execution records periodically
    setInterval(() => {
      const now = Date.now();
      for (const [id, execution] of this.activeExecutions) {
        if (execution.endTime && (now - execution.endTime > 300000)) { // 5 minutes
          this.activeExecutions.delete(id);
        }
      }
    }, 60000); // Run every minute
  }
}
