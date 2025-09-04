import { ConversationService } from '../services/conversation.service.js';
import { MessageRequest } from '../types/conversation.types.js';

export interface StreamingCallbacks {
  onChunk: (chunk: any) => void;
  onError: (error: Error) => void;
  onComplete: (totalResults: number) => void;
}

export class MessageRouter {
  private conversationService: ConversationService;

  constructor(conversationService: ConversationService) {
    this.conversationService = conversationService;
  }

  /**
   * Initialize the message router
   */
  async initialize(): Promise<void> {
    console.log('MessageRouter initialized');
  }

  /**
   * Process message with streaming support
   */
  async processMessageWithStreaming(
    sessionId: string,
    messageRequest: MessageRequest,
    onChunk: (chunk: any) => void,
    onError?: (error: Error) => void,
    onComplete?: (totalResults: number) => void
  ): Promise<void> {
    try {
      // Process message through conversation service with streaming
      await this.conversationService.processMessageWithStreaming({
        conversationId: sessionId,
        message: messageRequest.message,
        userId: undefined, // MessageRequest doesn't have userId
        metadata: { messageType: messageRequest.messageType }
      }, onChunk);

      // Call completion callback if provided
      if (onComplete) {
        onComplete(0); // TODO: Get actual result count
      }

    } catch (error) {
      console.error('Message routing error:', error);
      if (onError) {
        onError(error instanceof Error ? error : new Error('Unknown error'));
      } else {
        throw error;
      }
    }
  }

  /**
   * Route message based on type and content
   */
  private async routeMessage(
    sessionId: string,
    message: string,
    messageType?: string
  ): Promise<{ route: string; priority: number }> {
    // Determine routing based on message characteristics
    const lowercaseMessage = message.toLowerCase();
    
    // High priority routes for critical operations
    if (lowercaseMessage.includes('error') || lowercaseMessage.includes('help')) {
      return { route: 'support', priority: 1 };
    }

    // Medium priority for queries
    if (messageType === 'query' || this.isQueryMessage(lowercaseMessage)) {
      return { route: 'query', priority: 2 };
    }

    // Low priority for general conversation
    return { route: 'general', priority: 3 };
  }

  private isQueryMessage(message: string): boolean {
    const queryKeywords = [
      'show', 'list', 'find', 'get', 'search', 'count',
      'select', 'where', 'from', 'customer', 'invoice',
      'order', 'item', 'vendor', 'employee'
    ];

    return queryKeywords.some(keyword => message.includes(keyword));
  }

  /**
   * Validate message before processing
   */
  private validateMessage(message: string): { valid: boolean; error?: string } {
    if (!message || message.trim().length === 0) {
      return { valid: false, error: 'Message cannot be empty' };
    }

    if (message.length > 10000) {
      return { valid: false, error: 'Message is too long (max 10000 characters)' };
    }

    // Check for potentially dangerous content
    const dangerousPatterns = [
      /<script/i,
      /javascript:/i,
      /on\w+\s*=/i,
      /data:text\/html/i
    ];

    for (const pattern of dangerousPatterns) {
      if (pattern.test(message)) {
        return { valid: false, error: 'Message contains potentially unsafe content' };
      }
    }

    return { valid: true };
  }

  /**
   * Get message processing statistics
   */
  getStats(): {
    totalProcessed: number;
    averageProcessingTime: number;
    errorRate: number;
  } {
    // TODO: Implement actual statistics tracking
    return {
      totalProcessed: 0,
      averageProcessingTime: 0,
      errorRate: 0
    };
  }
}