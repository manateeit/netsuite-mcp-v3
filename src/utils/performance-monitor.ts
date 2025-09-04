/**
 * Performance monitoring utilities for NetSuite chatbot
 * Tracks response times, memory usage, and system metrics
 */

interface PerformanceMetrics {
  responseTime: number;
  memoryUsage: NodeJS.MemoryUsage;
  timestamp: number;
  endpoint: string;
  success: boolean;
  error?: string;
}

interface SystemHealth {
  uptime: number;
  memory: NodeJS.MemoryUsage;
  responseTimeAverage: number;
  errorRate: number;
  requestsPerMinute: number;
  netsuiteConnectionStatus: boolean;
}

class PerformanceMonitor {
  private metrics: PerformanceMetrics[] = [];
  private requestCounts: Map<number, number> = new Map(); // minute -> count
  private maxMetricsHistory = 1000; // Keep last 1000 requests
  
  constructor() {
    // Clean up old metrics every 5 minutes
    setInterval(() => this.cleanupOldMetrics(), 5 * 60 * 1000);
  }

  /**
   * Start timing a request
   */
  startTimer(): { endpoint: string; startTime: number } {
    return {
      endpoint: '',
      startTime: performance.now()
    };
  }

  /**
   * Record request completion
   */
  recordRequest(
    startTime: number, 
    endpoint: string, 
    success: boolean, 
    error?: string
  ): void {
    const responseTime = performance.now() - startTime;
    const memoryUsage = process.memoryUsage();
    const timestamp = Date.now();

    // Store metrics
    this.metrics.push({
      responseTime,
      memoryUsage,
      timestamp,
      endpoint,
      success,
      error
    });

    // Update request count for current minute
    const currentMinute = Math.floor(timestamp / (60 * 1000));
    this.requestCounts.set(
      currentMinute, 
      (this.requestCounts.get(currentMinute) || 0) + 1
    );

    // Log slow requests
    if (responseTime > 2000) {
      console.warn(`🐌 Slow request detected: ${endpoint} took ${responseTime.toFixed(2)}ms`);
    }

    // Log memory warnings
    const heapUsedMB = memoryUsage.heapUsed / 1024 / 1024;
    if (heapUsedMB > 500) {
      console.warn(`🧠 High memory usage: ${heapUsedMB.toFixed(2)}MB heap used`);
    }
  }

  /**
   * Get current system health
   */
  getSystemHealth(): SystemHealth {
    const now = Date.now();
    const recentMetrics = this.metrics.filter(m => now - m.timestamp < 5 * 60 * 1000); // Last 5 minutes
    
    const responseTimeAverage = recentMetrics.length > 0 
      ? recentMetrics.reduce((sum, m) => sum + m.responseTime, 0) / recentMetrics.length
      : 0;

    const errorRate = recentMetrics.length > 0
      ? recentMetrics.filter(m => !m.success).length / recentMetrics.length * 100
      : 0;

    // Calculate requests per minute for last minute
    const currentMinute = Math.floor(now / (60 * 1000));
    const requestsPerMinute = this.requestCounts.get(currentMinute) || 0;

    return {
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      responseTimeAverage: Math.round(responseTimeAverage),
      errorRate: Math.round(errorRate * 100) / 100,
      requestsPerMinute,
      netsuiteConnectionStatus: true // Will be updated by health checks
    };
  }

  /**
   * Get performance statistics
   */
  getPerformanceStats(): {
    totalRequests: number;
    averageResponseTime: number;
    slowestRequests: PerformanceMetrics[];
    errorsByEndpoint: Record<string, number>;
    memoryTrend: { timestamp: number; heapUsed: number }[];
  } {
    const slowestRequests = [...this.metrics]
      .sort((a, b) => b.responseTime - a.responseTime)
      .slice(0, 10);

    const errorsByEndpoint: Record<string, number> = {};
    this.metrics.forEach(metric => {
      if (!metric.success) {
        errorsByEndpoint[metric.endpoint] = (errorsByEndpoint[metric.endpoint] || 0) + 1;
      }
    });

    const memoryTrend = this.metrics
      .filter((_, index) => index % 10 === 0) // Sample every 10th request
      .map(m => ({
        timestamp: m.timestamp,
        heapUsed: m.memoryUsage.heapUsed / 1024 / 1024 // Convert to MB
      }));

    const averageResponseTime = this.metrics.length > 0
      ? this.metrics.reduce((sum, m) => sum + m.responseTime, 0) / this.metrics.length
      : 0;

    return {
      totalRequests: this.metrics.length,
      averageResponseTime: Math.round(averageResponseTime),
      slowestRequests,
      errorsByEndpoint,
      memoryTrend
    };
  }

  /**
   * Check if system is healthy
   */
  isHealthy(): { healthy: boolean; issues: string[] } {
    const health = this.getSystemHealth();
    const issues: string[] = [];

    if (health.responseTimeAverage > 2000) {
      issues.push(`High average response time: ${health.responseTimeAverage}ms`);
    }

    if (health.errorRate > 5) {
      issues.push(`High error rate: ${health.errorRate}%`);
    }

    const heapUsedMB = health.memory.heapUsed / 1024 / 1024;
    if (heapUsedMB > 512) {
      issues.push(`High memory usage: ${heapUsedMB.toFixed(1)}MB`);
    }

    if (health.requestsPerMinute > 100) {
      issues.push(`High request rate: ${health.requestsPerMinute} req/min`);
    }

    return {
      healthy: issues.length === 0,
      issues
    };
  }

  /**
   * Clean up old metrics to prevent memory leaks
   */
  private cleanupOldMetrics(): void {
    const cutoff = Date.now() - 10 * 60 * 1000; // Keep last 10 minutes
    
    // Clean metrics
    this.metrics = this.metrics.filter(m => m.timestamp > cutoff);
    
    // Clean request counts
    const currentMinute = Math.floor(Date.now() / (60 * 1000));
    for (const minute of this.requestCounts.keys()) {
      if (minute < currentMinute - 10) { // Keep last 10 minutes
        this.requestCounts.delete(minute);
      }
    }

    console.log(`🧹 Cleaned up performance metrics. Keeping ${this.metrics.length} recent metrics.`);
  }

  /**
   * Get metrics for specific endpoint
   */
  getEndpointMetrics(endpoint: string): {
    requestCount: number;
    averageResponseTime: number;
    errorCount: number;
    successRate: number;
  } {
    const endpointMetrics = this.metrics.filter(m => m.endpoint === endpoint);
    
    if (endpointMetrics.length === 0) {
      return {
        requestCount: 0,
        averageResponseTime: 0,
        errorCount: 0,
        successRate: 100
      };
    }

    const errorCount = endpointMetrics.filter(m => !m.success).length;
    const averageResponseTime = endpointMetrics.reduce((sum, m) => sum + m.responseTime, 0) / endpointMetrics.length;
    const successRate = ((endpointMetrics.length - errorCount) / endpointMetrics.length) * 100;

    return {
      requestCount: endpointMetrics.length,
      averageResponseTime: Math.round(averageResponseTime),
      errorCount,
      successRate: Math.round(successRate * 100) / 100
    };
  }
}

// Singleton instance
export const performanceMonitor = new PerformanceMonitor();

/**
 * Middleware to automatically track request performance
 */
export function createPerformanceMiddleware() {
  return (req: any, res: any, next: any) => {
    const timer = performanceMonitor.startTimer();
    const originalSend = res.send;

    res.send = function(data: any) {
      const success = res.statusCode < 400;
      const error = success ? undefined : `HTTP ${res.statusCode}`;
      
      performanceMonitor.recordRequest(
        timer.startTime,
        req.path || req.url,
        success,
        error
      );

      originalSend.call(res, data);
    };

    next();
  };
}