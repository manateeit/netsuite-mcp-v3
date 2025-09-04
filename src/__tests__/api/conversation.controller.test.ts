import { jest, describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import { ConversationController } from '../../api/controllers/conversation.controller.js';
import { ConversationService } from '../../services/conversation.service.js';
import { createConversationRoutes } from '../../api/routes/conversations.routes.js';
import { createMockConversation, createMockMessage } from '../setup.js';

// Mock the conversation service
jest.mock('../../services/conversation.service.js');

describe('ConversationController', () => {
  let app: express.Application;
  let conversationService: jest.Mocked<ConversationService>;
  let conversationController: ConversationController;

  beforeEach(() => {
    // Create mock service
    conversationService = {
      createConversation: jest.fn(),
      getConversation: jest.fn(),
      getConversationMessages: jest.fn(),
      processMessage: jest.fn(),
      processMessageWithStreaming: jest.fn(),
      updateConversationStatus: jest.fn(),
      deleteConversation: jest.fn(),
      getUserConversations: jest.fn(),
      getConversationSummary: jest.fn()
    } as any;

    // Create controller
    conversationController = new ConversationController(conversationService);

    // Setup Express app
    app = express();
    app.use(express.json());
    
    // Disable auth for tests
    app.use((req, res, next) => {
      (req as any).user = { id: 'test-user', permissions: ['read', 'write'] };
      next();
    });

    app.use('/api/v1/conversations', createConversationRoutes(conversationController));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/v1/conversations', () => {
    it('should create a new conversation successfully', async () => {
      const mockConversation = createMockConversation();
      conversationService.createConversation.mockResolvedValue(mockConversation);

      const response = await request(app)
        .post('/api/v1/conversations')
        .send({
          userId: 'user-123',
          initialMessage: 'Hello, I need help with NetSuite'
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.sessionId).toBe(mockConversation.sessionId);
      expect(conversationService.createConversation).toHaveBeenCalledWith(
        'user-123',
        'Hello, I need help with NetSuite',
        undefined
      );
    });

    it('should return 400 for missing userId', async () => {
      const response = await request(app)
        .post('/api/v1/conversations')
        .send({
          initialMessage: 'Hello'
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('userId is required');
    });

    it('should handle service errors', async () => {
      conversationService.createConversation.mockRejectedValue(
        new Error('Database connection failed')
      );

      const response = await request(app)
        .post('/api/v1/conversations')
        .send({
          userId: 'user-123',
          initialMessage: 'Hello'
        });

      expect(response.status).toBe(500);
      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Database connection failed');
    });
  });

  describe('GET /api/v1/conversations/:sessionId', () => {
    it('should get conversation details successfully', async () => {
      const mockConversation = createMockConversation();
      conversationService.getConversation.mockResolvedValue(mockConversation);

      const response = await request(app)
        .get('/api/v1/conversations/session-123');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toEqual(mockConversation);
      expect(conversationService.getConversation).toHaveBeenCalledWith('session-123');
    });

    it('should return 404 for non-existent conversation', async () => {
      conversationService.getConversation.mockResolvedValue(null);

      const response = await request(app)
        .get('/api/v1/conversations/non-existent');

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Conversation not found');
    });
  });

  describe('GET /api/v1/conversations/:sessionId/messages', () => {
    it('should get conversation messages successfully', async () => {
      const mockMessages = [createMockMessage(), createMockMessage()];
      conversationService.getConversationMessages.mockResolvedValue(mockMessages);

      const response = await request(app)
        .get('/api/v1/conversations/session-123/messages')
        .query({ limit: 10, offset: 0 });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toEqual(mockMessages);
      expect(response.body.pagination).toEqual({
        limit: 10,
        offset: 0,
        total: 2
      });
      expect(conversationService.getConversationMessages).toHaveBeenCalledWith(
        'session-123',
        10,
        0
      );
    });

    it('should use default pagination parameters', async () => {
      conversationService.getConversationMessages.mockResolvedValue([]);

      const response = await request(app)
        .get('/api/v1/conversations/session-123/messages');

      expect(response.status).toBe(200);
      expect(conversationService.getConversationMessages).toHaveBeenCalledWith(
        'session-123',
        50, // default limit
        0   // default offset
      );
    });
  });

  describe('POST /api/v1/conversations/:sessionId/messages', () => {
    it('should process message successfully', async () => {
      const mockResponse = {
        id: 'response-1',
        content: 'Here are your customers...',
        timestamp: Date.now()
      };
      conversationService.processMessage.mockResolvedValue(mockResponse);

      const response = await request(app)
        .post('/api/v1/conversations/session-123/messages')
        .send({
          message: 'Show all customers',
          messageType: 'query'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toEqual(mockResponse);
      expect(conversationService.processMessage).toHaveBeenCalledWith(
        'session-123',
        {
          message: 'Show all customers',
          messageType: 'query'
        }
      );
    });

    it('should handle streaming messages', async () => {
      conversationService.processMessageWithStreaming.mockImplementation(
        async (sessionId, messageRequest, onChunk) => {
          // Simulate streaming chunks
          onChunk('Chunk 1');
          onChunk('Chunk 2');
          onChunk('Final chunk');
        }
      );

      const response = await request(app)
        .post('/api/v1/conversations/session-123/messages')
        .send({
          message: 'Show large dataset',
          streaming: true
        });

      expect(response.status).toBe(200);
      expect(conversationService.processMessageWithStreaming).toHaveBeenCalled();
    });

    it('should return 400 for missing message', async () => {
      const response = await request(app)
        .post('/api/v1/conversations/session-123/messages')
        .send({
          messageType: 'query'
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('message is required');
    });
  });

  describe('PUT /api/v1/conversations/:sessionId/status', () => {
    it('should update conversation status successfully', async () => {
      conversationService.updateConversationStatus.mockResolvedValue(undefined);

      const response = await request(app)
        .put('/api/v1/conversations/session-123/status')
        .send({ status: 'completed' });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('updated to completed');
      expect(conversationService.updateConversationStatus).toHaveBeenCalledWith(
        'session-123',
        'completed'
      );
    });

    it('should return 400 for invalid status', async () => {
      const response = await request(app)
        .put('/api/v1/conversations/session-123/status')
        .send({ status: 'invalid-status' });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Valid status is required');
    });
  });

  describe('DELETE /api/v1/conversations/:sessionId', () => {
    it('should delete conversation successfully', async () => {
      conversationService.deleteConversation.mockResolvedValue(undefined);

      const response = await request(app)
        .delete('/api/v1/conversations/session-123');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('deleted successfully');
      expect(conversationService.deleteConversation).toHaveBeenCalledWith('session-123');
    });

    it('should handle deletion errors', async () => {
      conversationService.deleteConversation.mockRejectedValue(
        new Error('Conversation not found')
      );

      const response = await request(app)
        .delete('/api/v1/conversations/session-123');

      expect(response.status).toBe(500);
      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Conversation not found');
    });
  });

  describe('GET /api/v1/conversations/:sessionId/summary', () => {
    it('should get conversation summary successfully', async () => {
      const mockSummary = {
        sessionId: 'session-123',
        messageCount: 10,
        queryCount: 5,
        avgResponseTime: 1500,
        topIntents: ['query', 'search'],
        lastActivity: new Date()
      };
      conversationService.getConversationSummary.mockResolvedValue(mockSummary);

      const response = await request(app)
        .get('/api/v1/conversations/session-123/summary');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toEqual(mockSummary);
      expect(conversationService.getConversationSummary).toHaveBeenCalledWith('session-123');
    });

    it('should return 404 for non-existent conversation summary', async () => {
      conversationService.getConversationSummary.mockResolvedValue(null);

      const response = await request(app)
        .get('/api/v1/conversations/non-existent/summary');

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Conversation not found');
    });
  });

  describe('error handling', () => {
    it('should handle unexpected errors gracefully', async () => {
      conversationService.getConversation.mockRejectedValue(
        new Error('Unexpected database error')
      );

      const response = await request(app)
        .get('/api/v1/conversations/session-123');

      expect(response.status).toBe(500);
      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Unexpected database error');
    });

    it('should handle non-Error exceptions', async () => {
      conversationService.getConversation.mockRejectedValue('String error');

      const response = await request(app)
        .get('/api/v1/conversations/session-123');

      expect(response.status).toBe(500);
      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Internal server error');
    });
  });

  describe('validation', () => {
    it('should validate sessionId parameter', async () => {
      const response = await request(app)
        .get('/api/v1/conversations/');

      expect(response.status).toBe(404); // Route not found due to missing sessionId
    });

    it('should handle empty sessionId', async () => {
      const response = await request(app)
        .get('/api/v1/conversations/ '); // Space as sessionId

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });
  });
});