import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';

// Validation schemas
const conversationRequestSchema = z.object({
  userId: z.string().min(1, 'userId is required'),
  initialMessage: z.string().optional(),
  context: z.record(z.any()).optional()
});

const messageRequestSchema = z.object({
  message: z.string().min(1, 'message is required'),
  messageType: z.enum(['query', 'followup', 'clarification']).optional(),
  streaming: z.boolean().optional()
});

const conversationStatusSchema = z.object({
  status: z.enum(['active', 'completed', 'archived'], {
    errorMap: () => ({ message: 'Status must be one of: active, completed, archived' })
  })
});

// Validation middleware functions
export const validateConversationRequest = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  try {
    conversationRequestSchema.parse(req.body);
    next();
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        error: 'Validation failed',
        details: error.errors.map(err => ({
          field: err.path.join('.'),
          message: err.message
        }))
      });
    } else {
      res.status(500).json({
        success: false,
        error: 'Internal validation error'
      });
    }
  }
};

export const validateMessageRequest = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  try {
    messageRequestSchema.parse(req.body);
    next();
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        error: 'Validation failed',
        details: error.errors.map(err => ({
          field: err.path.join('.'),
          message: err.message
        }))
      });
    } else {
      res.status(500).json({
        success: false,
        error: 'Internal validation error'
      });
    }
  }
};

export const validateConversationStatus = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  try {
    conversationStatusSchema.parse(req.body);
    next();
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        error: 'Validation failed',
        details: error.errors.map(err => ({
          field: err.path.join('.'),
          message: err.message
        }))
      });
    } else {
      res.status(500).json({
        success: false,
        error: 'Internal validation error'
      });
    }
  }
};

// Additional validation helpers
export const validateSessionId = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const { sessionId } = req.params;
  
  if (!sessionId || sessionId.trim().length === 0) {
    res.status(400).json({
      success: false,
      error: 'sessionId parameter is required'
    });
    return;
  }
  
  // Basic UUID format validation
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(sessionId)) {
    res.status(400).json({
      success: false,
      error: 'Invalid sessionId format'
    });
    return;
  }
  
  next();
};

export const validateUserId = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const { userId } = req.params;
  
  if (!userId || userId.trim().length === 0) {
    res.status(400).json({
      success: false,
      error: 'userId parameter is required'
    });
    return;
  }
  
  // Basic validation - adjust based on your user ID format
  if (userId.length < 3 || userId.length > 100) {
    res.status(400).json({
      success: false,
      error: 'userId must be between 3 and 100 characters'
    });
    return;
  }
  
  next();
};

export const validatePaginationParams = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const { limit, offset } = req.query;
  
  // Validate limit
  if (limit !== undefined) {
    const limitNum = Number(limit);
    if (isNaN(limitNum) || limitNum < 1 || limitNum > 1000) {
      res.status(400).json({
        success: false,
        error: 'limit must be a number between 1 and 1000'
      });
      return;
    }
  }
  
  // Validate offset
  if (offset !== undefined) {
    const offsetNum = Number(offset);
    if (isNaN(offsetNum) || offsetNum < 0) {
      res.status(400).json({
        success: false,
        error: 'offset must be a non-negative number'
      });
      return;
    }
  }
  
  next();
};

// Content validation
export const validateMessageContent = (content: string): { valid: boolean; error?: string } => {
  // Check for empty content
  if (!content || content.trim().length === 0) {
    return { valid: false, error: 'Message content cannot be empty' };
  }
  
  // Check content length (adjust based on your requirements)
  if (content.length > 10000) {
    return { valid: false, error: 'Message content is too long (max 10000 characters)' };
  }
  
  // Check for suspicious patterns (basic security)
  const suspiciousPatterns = [
    /<script/i,
    /javascript:/i,
    /on\w+\s*=/i,
    /data:text\/html/i
  ];
  
  for (const pattern of suspiciousPatterns) {
    if (pattern.test(content)) {
      return { valid: false, error: 'Message contains potentially unsafe content' };
    }
  }
  
  return { valid: true };
};

// Query validation for NetSuite-specific content
export const validateNetSuiteQuery = (query: string): { valid: boolean; error?: string } => {
  // Basic SQL injection protection
  const dangerousPatterns = [
    /;\s*drop\s+/i,
    /;\s*delete\s+/i,
    /;\s*insert\s+/i,
    /;\s*update\s+/i,
    /;\s*alter\s+/i,
    /;\s*create\s+/i,
    /union\s+select/i,
    /--/,
    /\/\*/
  ];
  
  for (const pattern of dangerousPatterns) {
    if (pattern.test(query)) {
      return { valid: false, error: 'Query contains potentially dangerous SQL patterns' };
    }
  }
  
  // Check query length
  if (query.length > 5000) {
    return { valid: false, error: 'Query is too long (max 5000 characters)' };
  }
  
  return { valid: true };
};