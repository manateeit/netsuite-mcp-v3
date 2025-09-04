/**
 * Rate limiting utility for NetSuite chatbot
 * Prevents abuse while allowing normal usage
 */

interface RateLimitConfig {
  windowMs: number; // Time window in milliseconds
  maxRequests: number; // Maximum requests per window
  skipSuccessfulRequests?: boolean; // Only count failed requests
  skipFailedRequests?: boolean; // Only count successful requests
  keyGenerator?: (req: any) => string; // Custom key generation
  message?: string; // Custom error message
}

interface RateLimitEntry {
  count: number;
  resetTime: number;
  firstRequest: number;
}

class RateLimiter {
  private store: Map<string, RateLimitEntry> = new Map();
  private config: Required<RateLimitConfig>;

  constructor(config: RateLimitConfig) {
    this.config = {
      skipSuccessfulRequests: false,
      skipFailedRequests: false,
      keyGenerator: (req: any) => req.ip || req.connection?.remoteAddress || 'unknown',
      message: 'Too many requests, please try again later.',
      ...config
    };

    // Clean up expired entries every 5 minutes
    setInterval(() => this.cleanup(), 5 * 60 * 1000);
  }

  /**
   * Check if request should be rate limited
   */
  check(req: any, isSuccess?: boolean): { 
    allowed: boolean; 
    remaining: number; 
    resetTime: number; 
    totalHits: number;
  } {
    const key = this.config.keyGenerator(req);
    const now = Date.now();
    
    let entry = this.store.get(key);
    
    // Create new entry if doesn't exist or window expired
    if (!entry || now > entry.resetTime) {
      entry = {
        count: 0,
        resetTime: now + this.config.windowMs,
        firstRequest: now
      };
      this.store.set(key, entry);
    }

    // Check if we should count this request
    const shouldCount = (
      (isSuccess === undefined) || // Count all requests if success not specified
      (!this.config.skipSuccessfulRequests || !isSuccess) ||
      (!this.config.skipFailedRequests || isSuccess)
    );

    if (shouldCount) {
      entry.count++;
    }

    const allowed = entry.count <= this.config.maxRequests;
    const remaining = Math.max(0, this.config.maxRequests - entry.count);

    return {
      allowed,
      remaining,
      resetTime: entry.resetTime,
      totalHits: entry.count
    };
  }

  /**
   * Express middleware factory
   */
  middleware() {
    return (req: any, res: any, next: any) => {
      const result = this.check(req);
      
      // Add rate limit headers
      res.set({
        'X-RateLimit-Limit': this.config.maxRequests.toString(),
        'X-RateLimit-Remaining': result.remaining.toString(),
        'X-RateLimit-Reset': new Date(result.resetTime).toISOString(),
        'X-RateLimit-Window': Math.round(this.config.windowMs / 1000).toString()
      });

      if (!result.allowed) {
        console.warn(`🚫 Rate limit exceeded for ${this.config.keyGenerator(req)}: ${result.totalHits}/${this.config.maxRequests}`);
        
        return res.status(429).json({
          error: 'Rate limit exceeded',
          message: this.config.message,
          retryAfter: Math.ceil((result.resetTime - Date.now()) / 1000)
        });
      }

      next();
    };
  }

  /**
   * WebSocket rate limiting
   */
  checkWebSocket(socket: any): { allowed: boolean; remaining: number } {
    const key = socket.handshake?.address || socket.id;
    const result = this.check({ ip: key });
    
    if (!result.allowed) {
      console.warn(`🚫 WebSocket rate limit exceeded for ${key}`);
    }
    
    return {
      allowed: result.allowed,
      remaining: result.remaining
    };
  }

  /**
   * Clean up expired entries
   */
  private cleanup(): void {
    const now = Date.now();
    let removedCount = 0;

    for (const [key, entry] of this.store.entries()) {
      if (now > entry.resetTime) {
        this.store.delete(key);
        removedCount++;
      }
    }

    if (removedCount > 0) {
      console.log(`🧹 Cleaned up ${removedCount} expired rate limit entries`);
    }
  }

  /**
   * Get current rate limit statistics
   */
  getStats(): {
    activeKeys: number;
    totalMemoryUsage: number;
    topConsumers: Array<{
      key: string;
      count: number;
      resetTime: number;
      windowProgress: number;
    }>;
  } {
    const now = Date.now();
    const activeEntries = Array.from(this.store.entries())
      .filter(([, entry]) => now <= entry.resetTime)
      .map(([key, entry]) => ({
        key: key.substring(0, 20), // Truncate for privacy
        count: entry.count,
        resetTime: entry.resetTime,
        windowProgress: Math.round(((now - (entry.resetTime - this.config.windowMs)) / this.config.windowMs) * 100)
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10); // Top 10

    return {
      activeKeys: this.store.size,
      totalMemoryUsage: this.estimateMemoryUsage(),
      topConsumers: activeEntries
    };
  }

  /**
   * Estimate memory usage
   */
  private estimateMemoryUsage(): number {
    // Rough estimation: each entry is ~100 bytes
    return this.store.size * 100;
  }

  /**
   * Reset rate limit for specific key
   */
  reset(key: string): boolean {
    return this.store.delete(key);
  }

  /**
   * Clear all rate limit data
   */
  clear(): void {
    const size = this.store.size;
    this.store.clear();
    console.log(`🗑️ Cleared ${size} rate limit entries`);
  }
}

// Pre-configured rate limiters for different use cases
export const rateLimiters = {
  // General API rate limiting - 100 requests per 15 minutes
  general: new RateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 100,
    message: 'Too many requests from this IP, please try again later.'
  }),

  // Chat messages - 50 messages per 5 minutes to prevent spam
  chat: new RateLimiter({
    windowMs: 5 * 60 * 1000,
    maxRequests: 50,
    message: 'Too many chat messages, please slow down.'
  }),

  // NetSuite API calls - 30 per minute to respect API limits
  netsuite: new RateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 30,
    message: 'NetSuite API rate limit exceeded, please wait.'
  }),

  // Health checks - More lenient, 200 per minute
  health: new RateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 200,
    message: 'Health check rate limit exceeded.'
  })
};

export { RateLimiter };