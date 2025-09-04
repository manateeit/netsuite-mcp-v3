/**
 * Response caching utility for NetSuite API calls
 * Caches frequently requested data to improve response times
 */

interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttl: number;
  accessCount: number;
  lastAccessed: number;
}

interface CacheStats {
  totalRequests: number;
  cacheHits: number;
  cacheMisses: number;
  hitRate: number;
  entries: number;
  memoryUsage: number;
}

class ResponseCache {
  private cache: Map<string, CacheEntry<any>> = new Map();
  private stats = {
    totalRequests: 0,
    cacheHits: 0,
    cacheMisses: 0
  };

  private defaultTTL = 5 * 60 * 1000; // 5 minutes
  private maxCacheSize = 500; // Maximum number of cached entries

  constructor() {
    // Clean up expired entries every 2 minutes
    setInterval(() => this.cleanup(), 2 * 60 * 1000);
  }

  /**
   * Generate cache key from query parameters
   */
  private generateKey(type: 'suiteql' | 'rest', query: string, params?: any): string {
    const paramsStr = params ? JSON.stringify(params) : '';
    return `${type}:${query}:${paramsStr}`;
  }

  /**
   * Get cached response if available and not expired
   */
  get<T>(type: 'suiteql' | 'rest', query: string, params?: any): T | null {
    this.stats.totalRequests++;
    
    const key = this.generateKey(type, query, params);
    const entry = this.cache.get(key);
    
    if (!entry) {
      this.stats.cacheMisses++;
      return null;
    }

    const now = Date.now();
    if (now - entry.timestamp > entry.ttl) {
      // Entry expired
      this.cache.delete(key);
      this.stats.cacheMisses++;
      return null;
    }

    // Update access statistics
    entry.accessCount++;
    entry.lastAccessed = now;
    
    this.stats.cacheHits++;
    console.log(`💾 Cache hit for ${type} query: ${query.substring(0, 50)}...`);
    
    return entry.data;
  }

  /**
   * Store response in cache
   */
  set<T>(type: 'suiteql' | 'rest', query: string, data: T, params?: any, customTTL?: number): void {
    const key = this.generateKey(type, query, params);
    const ttl = customTTL || this.getTTLForQuery(query);
    
    // Don't cache error responses or empty results
    if (!data || (Array.isArray(data) && data.length === 0)) {
      return;
    }

    const entry: CacheEntry<T> = {
      data: JSON.parse(JSON.stringify(data)), // Deep clone to prevent mutations
      timestamp: Date.now(),
      ttl,
      accessCount: 0,
      lastAccessed: Date.now()
    };

    this.cache.set(key, entry);
    
    // Enforce cache size limit
    if (this.cache.size > this.maxCacheSize) {
      this.evictLeastRecentlyUsed();
    }

    console.log(`💾 Cached ${type} response for: ${query.substring(0, 50)}... (TTL: ${ttl/1000}s)`);
  }

  /**
   * Determine TTL based on query type
   */
  private getTTLForQuery(query: string): number {
    const lowerQuery = query.toLowerCase();
    
    // Longer cache for relatively static data
    if (lowerQuery.includes('customrecordtype') || lowerQuery.includes('metadata')) {
      return 30 * 60 * 1000; // 30 minutes
    }
    
    // Shorter cache for dynamic data
    if (lowerQuery.includes('transaction') || lowerQuery.includes('order')) {
      return 2 * 60 * 1000; // 2 minutes
    }
    
    // Medium cache for customer data
    if (lowerQuery.includes('customer')) {
      return 10 * 60 * 1000; // 10 minutes
    }
    
    // Default TTL
    return this.defaultTTL;
  }

  /**
   * Evict least recently used entries when cache is full
   */
  private evictLeastRecentlyUsed(): void {
    let oldestKey = '';
    let oldestTime = Date.now();

    for (const [key, entry] of this.cache.entries()) {
      if (entry.lastAccessed < oldestTime) {
        oldestTime = entry.lastAccessed;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      this.cache.delete(oldestKey);
      console.log(`🗑️ Evicted LRU cache entry: ${oldestKey.substring(0, 50)}...`);
    }
  }

  /**
   * Remove expired entries
   */
  private cleanup(): void {
    const now = Date.now();
    let removedCount = 0;

    for (const [key, entry] of this.cache.entries()) {
      if (now - entry.timestamp > entry.ttl) {
        this.cache.delete(key);
        removedCount++;
      }
    }

    if (removedCount > 0) {
      console.log(`🧹 Removed ${removedCount} expired cache entries`);
    }
  }

  /**
   * Clear all cached entries
   */
  clear(): void {
    const size = this.cache.size;
    this.cache.clear();
    console.log(`🗑️ Cleared ${size} cache entries`);
  }

  /**
   * Invalidate cache entries matching pattern
   */
  invalidate(pattern: string): void {
    let removedCount = 0;
    
    for (const key of this.cache.keys()) {
      if (key.includes(pattern)) {
        this.cache.delete(key);
        removedCount++;
      }
    }

    if (removedCount > 0) {
      console.log(`🗑️ Invalidated ${removedCount} cache entries matching: ${pattern}`);
    }
  }

  /**
   * Get cache statistics
   */
  getStats(): CacheStats {
    const memoryUsage = this.estimateMemoryUsage();
    const hitRate = this.stats.totalRequests > 0 
      ? (this.stats.cacheHits / this.stats.totalRequests) * 100 
      : 0;

    return {
      totalRequests: this.stats.totalRequests,
      cacheHits: this.stats.cacheHits,
      cacheMisses: this.stats.cacheMisses,
      hitRate: Math.round(hitRate * 100) / 100,
      entries: this.cache.size,
      memoryUsage
    };
  }

  /**
   * Estimate memory usage of cache
   */
  private estimateMemoryUsage(): number {
    let totalSize = 0;
    
    for (const entry of this.cache.values()) {
      // Rough estimation - JSON stringify to get approximate size
      totalSize += JSON.stringify(entry.data).length * 2; // Rough UTF-16 estimation
    }
    
    return Math.round(totalSize / 1024); // Return in KB
  }

  /**
   * Get detailed cache information
   */
  getCacheInfo(): {
    entries: Array<{
      key: string;
      size: number;
      age: number;
      ttl: number;
      accessCount: number;
      lastAccessed: number;
    }>;
    stats: CacheStats;
  } {
    const now = Date.now();
    const entries = Array.from(this.cache.entries()).map(([key, entry]) => ({
      key: key.substring(0, 100), // Truncate for display
      size: JSON.stringify(entry.data).length,
      age: now - entry.timestamp,
      ttl: entry.ttl,
      accessCount: entry.accessCount,
      lastAccessed: entry.lastAccessed
    }));

    return {
      entries: entries.sort((a, b) => b.accessCount - a.accessCount), // Sort by most accessed
      stats: this.getStats()
    };
  }

  /**
   * Warm up cache with common queries
   */
  async warmUp(suiteQLClient: any, restClient: any): Promise<void> {
    console.log('🔥 Warming up cache with common queries...');
    
    try {
      // Common queries that are likely to be requested
      const commonQueries = [
        'SELECT * FROM customrecordtype WHERE isinactive = \'F\'',
        'SELECT id, name FROM customrecord417 WHERE isinactive = \'F\' LIMIT 5'
      ];

      for (const query of commonQueries) {
        try {
          const result = await suiteQLClient.executeQuery(query, 5);
          this.set('suiteql', query, result);
        } catch (error) {
          console.warn(`⚠️ Failed to warm cache for query: ${query}`);
        }
      }

      // Warm REST metadata cache
      try {
        const metadata = await restClient.getMetadata('customer');
        this.set('rest', 'metadata:customer', metadata, null, 30 * 60 * 1000); // 30 min TTL
      } catch (error) {
        console.warn('⚠️ Failed to warm REST metadata cache');
      }

      console.log('✅ Cache warm-up completed');
    } catch (error) {
      console.error('❌ Cache warm-up failed:', error);
    }
  }
}

// Singleton instance
export const responseCache = new ResponseCache();