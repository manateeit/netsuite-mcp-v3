import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { ConversationService } from '../../services/conversation.service.js';
import { ConversationRequest, MessageRequest } from '../../types/conversation.types.js';

interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email?: string;
    permissions?: string[];
  };
}

export class ConversationController {
  private conversationService: ConversationService;

  constructor(conversationService: ConversationService) {
    this.conversationService = conversationService;
  }

  /**
   * Start a new conversation
   */
  async createConversation(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const conversationRequest: ConversationRequest = req.body;
      
      // Validate request
      if (!conversationRequest.userId) {
        res.status(400).json({
          success: false,
          error: 'userId is required'
        });
        return;
      }

      // Create new conversation
      const conversationId = await this.conversationService.createConversation(
        conversationRequest.userId
      );
      
      // Process initial message if provided
      let initialResponse;
      if (conversationRequest.initialMessage) {
        initialResponse = await this.conversationService.processMessage({
          conversationId,
          message: conversationRequest.initialMessage,
          context: conversationRequest.context ? {
            sessionId: conversationId,
            previousQueries: [],
            mentionedEntities: [],
            ...conversationRequest.context
          } : undefined,
          userId: conversationRequest.userId
        });
      }

      res.status(201).json({
        success: true,
        data: {
          sessionId: conversationId,
          conversationId: conversationId,
          status: 'active',
          createdAt: new Date(),
          initialResponse: initialResponse?.response
        },
        message: 'Conversation started successfully'
      });
    } catch (error) {
      console.error('Error creating conversation:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }

  /**
   * Get conversation details
   */
  async getConversation(req: Request, res: Response): Promise<void> {
    try {
      const { sessionId } = req.params;
      
      if (!sessionId) {
        res.status(400).json({
          success: false,
          error: 'sessionId is required'
        });
        return;
      }

      const conversation = await this.conversationService.getConversation(sessionId);
      
      if (!conversation) {
        res.status(404).json({
          success: false,
          error: 'Conversation not found'
        });
        return;
      }

      res.json({
        success: true,
        data: conversation
      });
    } catch (error) {
      console.error('Error getting conversation:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }

  /**
   * Get conversation messages
   */
  async getConversationMessages(req: Request, res: Response): Promise<void> {
    try {
      const { sessionId } = req.params;
      const { limit = 50, offset = 0 } = req.query;

      if (!sessionId) {
        res.status(400).json({
          success: false,
          error: 'sessionId is required'
        });
        return;
      }

      const messages = await this.conversationService.getConversationMessages(
        sessionId,
        Number(limit),
        Number(offset)
      );

      res.json({
        success: true,
        data: messages,
        pagination: {
          limit: Number(limit),
          offset: Number(offset),
          total: messages.length
        }
      });
    } catch (error) {
      console.error('Error getting conversation messages:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }

  /**
   * Send message to conversation
   */
  async sendMessage(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const { sessionId } = req.params;
      const messageRequest: MessageRequest = req.body;

      if (!sessionId) {
        res.status(400).json({
          success: false,
          error: 'sessionId is required'
        });
        return;
      }

      if (!messageRequest.message) {
        res.status(400).json({
          success: false,
          error: 'message is required'
        });
        return;
      }

      // Check if streaming is requested
      if (messageRequest.streaming) {
        // Set headers for streaming response
        res.writeHead(200, {
          'Content-Type': 'text/plain',
          'Transfer-Encoding': 'chunked',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive'
        });

        // Process message with streaming
        await this.conversationService.processMessageWithStreaming(
          {
            conversationId: sessionId,
            message: messageRequest.message,
            userId: req.user?.id
          },
          (chunk: string) => {
            res.write(chunk + '\n');
          }
        );

        res.end();
      } else {
        // Process message normally
        const response = await this.conversationService.processMessage({
          conversationId: sessionId,
          message: messageRequest.message,
          userId: req.user?.id
        });

        res.json({
          success: true,
          data: response
        });
      }
    } catch (error) {
      console.error('Error processing message:', error);
      
      if (!res.headersSent) {
        res.status(500).json({
          success: false,
          error: error instanceof Error ? error.message : 'Internal server error'
        });
      } else {
        res.write(`\nERROR: ${error instanceof Error ? error.message : 'Internal server error'}\n`);
        res.end();
      }
    }
  }

  /**
   * Update conversation status
   */
  async updateConversationStatus(req: Request, res: Response): Promise<void> {
    try {
      const { sessionId } = req.params;
      const { status } = req.body;

      if (!sessionId) {
        res.status(400).json({
          success: false,
          error: 'sessionId is required'
        });
        return;
      }

      if (!status || !['active', 'completed', 'archived'].includes(status)) {
        res.status(400).json({
          success: false,
          error: 'Valid status is required (active, completed, archived)'
        });
        return;
      }

      await this.conversationService.updateConversationStatus(sessionId, status);

      res.json({
        success: true,
        message: `Conversation status updated to ${status}`
      });
    } catch (error) {
      console.error('Error updating conversation status:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }

  /**
   * Delete conversation
   */
  async deleteConversation(req: Request, res: Response): Promise<void> {
    try {
      const { sessionId } = req.params;

      if (!sessionId) {
        res.status(400).json({
          success: false,
          error: 'sessionId is required'
        });
        return;
      }

      await this.conversationService.deleteConversation(sessionId);

      res.json({
        success: true,
        message: 'Conversation deleted successfully'
      });
    } catch (error) {
      console.error('Error deleting conversation:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }

  /**
   * Get user conversations
   */
  async getUserConversations(req: Request, res: Response): Promise<void> {
    try {
      const { userId } = req.params;
      const { status, limit = 20, offset = 0 } = req.query;

      if (!userId) {
        res.status(400).json({
          success: false,
          error: 'userId is required'
        });
        return;
      }

      const conversations = await this.conversationService.getUserConversations(
        userId,
        Number(limit),
        Number(offset)
      );

      res.json({
        success: true,
        data: conversations,
        pagination: {
          limit: Number(limit),
          offset: Number(offset),
          total: conversations.length
        }
      });
    } catch (error) {
      console.error('Error getting user conversations:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }

  /**
   * Get conversation summary
   */
  async getConversationSummary(req: Request, res: Response): Promise<void> {
    try {
      const { sessionId } = req.params;

      if (!sessionId) {
        res.status(400).json({
          success: false,
          error: 'sessionId is required'
        });
        return;
      }

      const summary = await this.conversationService.getConversationSummary(sessionId);

      if (!summary) {
        res.status(404).json({
          success: false,
          error: 'Conversation not found'
        });
        return;
      }

      res.json({
        success: true,
        data: summary
      });
    } catch (error) {
      console.error('Error getting conversation summary:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }
}