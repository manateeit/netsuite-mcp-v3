import { EventEmitter } from 'events';
import { AgentMessage, AgentResponse } from '../types/agent.types.js';

export interface MessageBusConfig {
  maxListeners: number;
  timeout: number;
  retryAttempts: number;
  retryDelay: number;
}

export class MessageBus extends EventEmitter {
  private readonly config: MessageBusConfig;
  private readonly messageQueue: Map<string, AgentMessage[]> = new Map();
  private readonly responsePromises: Map<string, {
    resolve: (response: AgentResponse) => void;
    reject: (error: Error) => void;
    timeout: NodeJS.Timeout;
  }> = new Map();

  constructor(config: Partial<MessageBusConfig> = {}) {
    super();
    
    this.config = {
      maxListeners: 100,
      timeout: 30000,
      retryAttempts: 3,
      retryDelay: 1000,
      ...config
    };

    this.setMaxListeners(this.config.maxListeners);
    this.setupErrorHandling();
  }

  /**
   * Send a message to a specific agent
   */
  async sendToAgent(
    targetAgentId: string, 
    message: AgentMessage,
    waitForResponse: boolean = true
  ): Promise<AgentResponse | void> {
    try {
      // Add message to queue for the target agent
      if (!this.messageQueue.has(targetAgentId)) {
        this.messageQueue.set(targetAgentId, []);
      }
      this.messageQueue.get(targetAgentId)!.push(message);

      // Emit message event
      this.emit(`message:${targetAgentId}`, message);
      this.emit('message:sent', { targetAgentId, message });

      // If waiting for response, set up promise
      if (waitForResponse) {
        return new Promise<AgentResponse>((resolve, reject) => {
          const timeoutId = setTimeout(() => {
            this.responsePromises.delete(message.id);
            reject(new Error(`Message timeout after ${this.config.timeout}ms`));
          }, this.config.timeout);

          this.responsePromises.set(message.id, {
            resolve,
            reject,
            timeout: timeoutId
          });
        });
      }
    } catch (error) {
      this.emit('error', {
        type: 'send_message_error',
        targetAgentId,
        messageId: message.id,
        error
      });
      throw error;
    }
  }

  /**
   * Send a broadcast message to all agents
   */
  async broadcast(message: AgentMessage): Promise<void> {
    try {
      this.emit('broadcast', message);
      
      // Add to all agent queues
      for (const [agentId] of this.messageQueue) {
        this.messageQueue.get(agentId)!.push(message);
        this.emit(`message:${agentId}`, message);
      }
    } catch (error) {
      this.emit('error', {
        type: 'broadcast_error',
        messageId: message.id,
        error
      });
      throw error;
    }
  }

  /**
   * Send response back to original sender
   */
  sendResponse(messageId: string, response: AgentResponse): void {
    try {
      const responseHandler = this.responsePromises.get(messageId);
      
      if (responseHandler) {
        clearTimeout(responseHandler.timeout);
        this.responsePromises.delete(messageId);
        
        if (response.success) {
          responseHandler.resolve(response);
        } else {
          responseHandler.reject(new Error(response.error || 'Agent processing failed'));
        }
      }

      this.emit('response:sent', { messageId, response });
    } catch (error) {
      this.emit('error', {
        type: 'send_response_error',
        messageId,
        error
      });
    }
  }

  /**
   * Subscribe to messages for a specific agent
   */
  subscribeToAgent(agentId: string, handler: (message: AgentMessage) => void): void {
    // Initialize queue for new agents
    if (!this.messageQueue.has(agentId)) {
      this.messageQueue.set(agentId, []);
    }

    this.on(`message:${agentId}`, handler);
    
    // Process any queued messages
    const queuedMessages = this.messageQueue.get(agentId)!;
    while (queuedMessages.length > 0) {
      const message = queuedMessages.shift()!;
      setImmediate(() => handler(message));
    }
  }

  /**
   * Unsubscribe from agent messages
   */
  unsubscribeFromAgent(agentId: string, handler?: (message: AgentMessage) => void): void {
    if (handler) {
      this.off(`message:${agentId}`, handler);
    } else {
      this.removeAllListeners(`message:${agentId}`);
    }
  }

  /**
   * Get pending messages for an agent
   */
  getPendingMessages(agentId: string): AgentMessage[] {
    return this.messageQueue.get(agentId) || [];
  }

  /**
   * Clear pending messages for an agent
   */
  clearPendingMessages(agentId: string): void {
    this.messageQueue.set(agentId, []);
  }

  /**
   * Get message bus statistics
   */
  getStats(): {
    activeAgents: number;
    pendingMessages: number;
    pendingResponses: number;
    totalListeners: number;
  } {
    const pendingMessages = Array.from(this.messageQueue.values())
      .reduce((total, queue) => total + queue.length, 0);

    return {
      activeAgents: this.messageQueue.size,
      pendingMessages,
      pendingResponses: this.responsePromises.size,
      totalListeners: this.listenerCount('message:sent')
    };
  }

  /**
   * Clean up resources
   */
  cleanup(): void {
    // Clear all pending response promises
    for (const [messageId, handler] of this.responsePromises) {
      clearTimeout(handler.timeout);
      handler.reject(new Error('Message bus shutting down'));
    }
    this.responsePromises.clear();

    // Clear message queues
    this.messageQueue.clear();

    // Remove all listeners
    this.removeAllListeners();
  }

  private setupErrorHandling(): void {
    this.on('error', (error) => {
      console.error('MessageBus Error:', error);
    });

    // Handle uncaught promise rejections
    process.on('unhandledRejection', (reason, promise) => {
      console.error('Unhandled Promise Rejection in MessageBus:', reason);
    });
  }
}