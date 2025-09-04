import { Router } from 'express';
import { ConversationController } from '../controllers/conversation.controller.js';
import { validateConversationRequest, validateMessageRequest } from '../validators/conversation.validator.js';
import { authMiddleware } from '../../server/middleware/auth.middleware.js';
import { rateLimitMiddleware } from '../../server/middleware/rate-limit.middleware.js';

export const createConversationRoutes = (conversationController: ConversationController): Router => {
  const router = Router();

  // Apply authentication middleware to all routes
  router.use(authMiddleware);

  // Apply rate limiting
  router.use(rateLimitMiddleware);

  /**
   * @route POST /api/v1/conversations
   * @desc Start a new conversation
   * @access Private
   */
  router.post(
    '/',
    validateConversationRequest,
    (req, res) => conversationController.createConversation(req, res)
  );

  /**
   * @route GET /api/v1/conversations/:sessionId
   * @desc Get conversation details
   * @access Private
   */
  router.get(
    '/:sessionId',
    (req, res) => conversationController.getConversation(req, res)
  );

  /**
   * @route GET /api/v1/conversations/:sessionId/messages
   * @desc Get conversation messages
   * @access Private
   */
  router.get(
    '/:sessionId/messages',
    (req, res) => conversationController.getConversationMessages(req, res)
  );

  /**
   * @route POST /api/v1/conversations/:sessionId/messages
   * @desc Send message to conversation
   * @access Private
   */
  router.post(
    '/:sessionId/messages',
    validateMessageRequest,
    (req, res) => conversationController.sendMessage(req, res)
  );

  /**
   * @route PUT /api/v1/conversations/:sessionId/status
   * @desc Update conversation status
   * @access Private
   */
  router.put(
    '/:sessionId/status',
    (req, res) => conversationController.updateConversationStatus(req, res)
  );

  /**
   * @route DELETE /api/v1/conversations/:sessionId
   * @desc Delete conversation
   * @access Private
   */
  router.delete(
    '/:sessionId',
    (req, res) => conversationController.deleteConversation(req, res)
  );

  /**
   * @route GET /api/v1/conversations/:sessionId/summary
   * @desc Get conversation summary
   * @access Private
   */
  router.get(
    '/:sessionId/summary',
    (req, res) => conversationController.getConversationSummary(req, res)
  );

  return router;
};

export const createUserConversationRoutes = (conversationController: ConversationController): Router => {
  const router = Router();

  // Apply authentication middleware
  router.use(authMiddleware);
  router.use(rateLimitMiddleware);

  /**
   * @route GET /api/v1/users/:userId/conversations
   * @desc Get user conversations
   * @access Private
   */
  router.get(
    '/:userId/conversations',
    (req, res) => conversationController.getUserConversations(req, res)
  );

  return router;
};