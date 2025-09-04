import { Request, Response, NextFunction } from 'express';
import { RateLimiterMemory, RateLimiterRedis } from 'rate-limiter-flexible';
import Redis, { type Redis as RedisType } from 'ioredis';
import { getConfig, getRedisUrl } from '../../utils/config.js';
import { AuthenticatedRequest } from './auth.middleware.js';

interface RateLimitOptions {
  keyGenerator?: (req: Request) => string;
  skip?: (req: Request) => boolean;
  onLimitReached?: (req: Request, res: Response) => void;
  windowMs: number;
  maxRequests: number;
}

class RateLimitService {
  private memoryLimiter: RateLimiterMemory;
  private redisLimiter?: RateLimiterRedis;
  private redis?: RedisType;

  constructor() {
    const config = getConfig();
    
    // Initialize memory-based rate limiter as fallback
    this.memoryLimiter = new RateLimiterMemory({
      points: config.security.rateLimiting.maxRequests,
      duration: Math.floor(config.security.rateLimiting.windowMs / 1000)
    });

    // Try to initialize Redis-based rate limiter
    this.initializeRedisLimiter();
  }

  private async initializeRedisLimiter(): Promise<void> {
    try {
      const config = getConfig();
      this.redis = new (Redis as any)(getRedisUrl());
      
      this.redisLimiter = new RateLimiterRedis({
        storeClient: this.redis,
        points: config.security.rateLimiting.maxRequests,
        duration: Math.floor(config.security.rateLimiting.windowMs / 1000),
        blockDuration: 60, // Block for 1 minute after limit exceeded
        execEvenly: true
      });

      console.log('Redis rate limiter initialized');
    } catch (error) {
      console.warn('Redis rate limiter initialization failed, using memory limiter:', error);
    }
  }

  private getClientIdentifier(req: Request): string {
    // Try to get authenticated user ID first
    const authReq = req as AuthenticatedRequest;
    if (authReq.user?.id) {
      return `user:${authReq.user.id}`;
    }

    // Fall back to IP address
    const forwarded = req.headers['x-forwarded-for'];
    const ip = forwarded ? (forwarded as string).split(',')[0].trim() : req.socket.remoteAddress;
    return `ip:${ip}`;
  }

  async checkRateLimit(req: Request): Promise<{ allowed: boolean; remainingPoints?: number; totalHits?: number; resetTime?: Date }> {
    const limiter = this.redisLimiter || this.memoryLimiter;
    
    try {
      const result = await limiter.consume(this.getClientIdentifier(req));
      
      return {
        allowed: true,
        remainingPoints: result.remainingPoints,
        totalHits: (result as any).totalHits || 0,
        resetTime: new Date(Date.now() + result.msBeforeNext)
      };
    } catch (rejRes: any) {
      return {
        allowed: false,
        remainingPoints: rejRes.remainingPoints,
        totalHits: rejRes.totalHits,
        resetTime: new Date(Date.now() + rejRes.msBeforeNext)
      };
    }
  }

  async getRemainingPoints(req: Request): Promise<number> {
    const limiter = this.redisLimiter || this.memoryLimiter;
    
    try {
      const result = await limiter.get(this.getClientIdentifier(req));
      return result?.remainingPoints || 0;
    } catch (error) {
      return 0;
    }
  }

  cleanup(): void {
    if (this.redis) {
      this.redis.disconnect();
    }
  }
}

// Singleton instance
let rateLimitService: RateLimitService;

export const getRateLimitService = (): RateLimitService => {
  if (!rateLimitService) {
    rateLimitService = new RateLimitService();
  }
  return rateLimitService;
};

// Standard rate limiting middleware
export const rateLimitMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const config = getConfig();
  
  if (!config.security.rateLimiting.enabled) {
    next();
    return;
  }

  try {
    const service = getRateLimitService();
    const result = await service.checkRateLimit(req);

    // Add rate limit headers
    res.setHeader('X-RateLimit-Limit', config.security.rateLimiting.maxRequests);
    res.setHeader('X-RateLimit-Remaining', result.remainingPoints || 0);
    
    if (result.resetTime) {
      res.setHeader('X-RateLimit-Reset', Math.floor(result.resetTime.getTime() / 1000));
    }

    if (!result.allowed) {
      res.status(429).json({
        success: false,
        error: 'Too many requests',
        retryAfter: result.resetTime ? Math.floor((result.resetTime.getTime() - Date.now()) / 1000) : 60,
        limit: config.security.rateLimiting.maxRequests,
        remaining: result.remainingPoints || 0
      });
      return;
    }

    next();
  } catch (error) {
    console.error('Rate limiting error:', error);
    // Allow request to continue if rate limiter fails
    next();
  }
};

// Stricter rate limiting for expensive operations
export const strictRateLimitMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const config = getConfig();
  
  if (!config.security.rateLimiting.enabled) {
    next();
    return;
  }

  try {
    const limiter = new RateLimiterMemory({
      points: Math.floor(config.security.rateLimiting.maxRequests / 5), // 1/5 of normal limit
      duration: Math.floor(config.security.rateLimiting.windowMs / 1000)
    });

    const authReq = req as AuthenticatedRequest;
    const key = authReq.user?.id ? `strict:user:${authReq.user.id}` : `strict:ip:${req.socket.remoteAddress}`;
    await limiter.consume(key);
    next();
  } catch (rejRes: any) {
    res.status(429).json({
      success: false,
      error: 'Too many expensive requests',
      retryAfter: Math.floor(rejRes.msBeforeNext / 1000),
      message: 'This endpoint has stricter rate limits due to computational cost'
    });
  }
};

// Per-user rate limiting
export const perUserRateLimitMiddleware = (maxRequests: number, windowMs: number) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    
    if (!authReq.user?.id) {
      res.status(401).json({
        success: false,
        error: 'Authentication required for per-user rate limiting'
      });
      return;
    }

    try {
      const limiter = new RateLimiterMemory({
        points: maxRequests,
        duration: Math.floor(windowMs / 1000)
      });

      const key = `peruser:${authReq.user.id}`;
      const result = await limiter.consume(key);
      
      res.setHeader('X-RateLimit-User-Limit', maxRequests);
      res.setHeader('X-RateLimit-User-Remaining', result.remainingPoints);
      res.setHeader('X-RateLimit-User-Reset', Math.floor(Date.now() / 1000) + Math.floor(windowMs / 1000));

      next();
    } catch (rejRes: any) {
      res.status(429).json({
        success: false,
        error: 'Per-user rate limit exceeded',
        retryAfter: Math.floor(rejRes.msBeforeNext / 1000),
        limit: maxRequests,
        remaining: rejRes.remainingPoints
      });
    }
  };
};

// Skip rate limiting for certain conditions
export const skipRateLimit = (condition: (req: Request) => boolean) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (condition(req)) {
      next();
    } else {
      rateLimitMiddleware(req, res, next);
    }
  };
};

// Rate limiting for WebSocket connections
export class WebSocketRateLimiter {
  private limiter: RateLimiterMemory;

  constructor(maxConnections: number = 10, windowMs: number = 60000) {
    this.limiter = new RateLimiterMemory({
      points: maxConnections,
      duration: Math.floor(windowMs / 1000)
    });
  }

  async checkConnection(identifier: string): Promise<boolean> {
    try {
      const key = `ws:${identifier}`;
      await this.limiter.consume(key);
      return true;
    } catch (error) {
      return false;
    }
  }

  async getRemainingConnections(identifier: string): Promise<number> {
    try {
      const key = `ws:${identifier}`;
      const result = await this.limiter.get(key);
      return result?.remainingPoints || 0;
    } catch (error) {
      return 0;
    }
  }
}

// Helper functions
export const getRateLimitStatus = async (req: Request): Promise<{
  limit: number;
  remaining: number;
  reset: Date;
}> => {
  const config = getConfig();
  const service = getRateLimitService();
  const remaining = await service.getRemainingPoints(req);

  return {
    limit: config.security.rateLimiting.maxRequests,
    remaining,
    reset: new Date(Date.now() + config.security.rateLimiting.windowMs)
  };
};

// Cleanup function
export const cleanupRateLimiting = (): void => {
  if (rateLimitService) {
    rateLimitService.cleanup();
  }
};