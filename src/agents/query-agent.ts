import { BaseAgent, BaseAgentDependencies } from './base-agent.js';
import {
  AgentMessage,
  AgentResponse,
  AgentConfig,
  QueryExecution
} from '../types/agent.types.js';

export interface QueryRequest {
  query: string;
  type: 'suiteql' | 'rest' | 'auto';
  limit?: number;
  offset?: number;
  cacheKey?: string;
  parameters?: Record<string, any>;
}

export interface QueryResult {
  data: any[];
  totalCount?: number;
  hasMore?: boolean;
  executionTime: number;
  queryType: 'suiteql' | 'rest' | 'hybrid';
  cacheHit?: boolean;
  metadata?: Record<string, any>;
}

interface CachedQuery {
  result: QueryResult;
  timestamp: number;
  ttl: number;
}

export class QueryAgent extends BaseAgent {
  private readonly queryCache: Map<string, CachedQuery> = new Map();
  private readonly cacheTTL = 5 * 60 * 1000; // 5 minutes
  private readonly maxCacheSize = 100;
  private cleanupInterval?: NodeJS.Timeout;

  constructor(
    config: AgentConfig,
    dependencies: BaseAgentDependencies
  ) {
    super(config, dependencies);
  }

  protected async doInitialize(): Promise<void> {
    console.log('Initializing QueryAgent...');
    
    // Test connections if available
    const promises = [];
    if (this.suiteQLClient) {
      promises.push(this.suiteQLClient.testConnection());
    }
    if (this.restClient) {
      promises.push(this.restClient.testConnection());
    }
    
    const [suiteQLTest, restTest] = await Promise.allSettled(promises);

    if (suiteQLTest.status === 'rejected' && restTest.status === 'rejected') {
      throw new Error('Both SuiteQL and REST API connections failed');
    }

    // Setup cache cleanup
    this.cleanupInterval = setInterval(() => {
      this.cleanupCache();
    }, 60 * 1000); // Every minute

    console.log('QueryAgent initialized successfully');
  }

  protected async doProcessMessage(message: AgentMessage): Promise<AgentResponse> {
    try {
      const request = this.parseQueryRequest(message);
      const result = await this.executeQuery(request);
      
      // Add to query history
      const execution: QueryExecution = {
        id: `query_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        query: request.query,
        type: result.queryType,
        executionTime: result.executionTime,
        resultCount: result.data.length,
        success: true,
        timestamp: Date.now(),
        cacheKey: request.cacheKey
      };

      this.conversationContext?.addQueryExecution(message.sessionId, execution);
      
      return this.createResponse('query_result', {
        executionId: execution.id,
        result,
        cacheHit: result.cacheHit
      }, true, 0.9);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      
      // Add failed execution to history
      const execution: QueryExecution = {
        id: `query_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        query: message.content?.query || 'Unknown query',
        type: 'suiteql',
        executionTime: 0,
        resultCount: 0,
        success: false,
        timestamp: Date.now()
      };

      this.conversationContext?.addQueryExecution(message.sessionId, execution);
      
      return this.createResponse('query_error', {
        executionId: execution.id,
        error: errorMessage
      }, false);
    }
  }

  protected async doHealthCheck(): Promise<boolean> {
    try {
      // Quick test queries
      const testQuery = 'SELECT 1 as test FROM DUAL';
      await this.suiteQLClient?.executeQuery(testQuery, 1);
      return true;
    } catch (error) {
      console.error('QueryAgent health check failed:', error);
      return false;
    }
  }

  protected async doCleanup(): Promise<void> {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }
    this.queryCache.clear();
    console.log('QueryAgent cleaned up');
  }

  /**
   * Execute a query with automatic type detection
   */
  private async executeQuery(request: QueryRequest): Promise<QueryResult> {
    const startTime = Date.now();
    
    // Check cache first
    if (request.cacheKey) {
      const cached = this.getFromCache(request.cacheKey);
      if (cached) {
        return {
          ...cached,
          cacheHit: true
        };
      }
    }

    let result: QueryResult;
    
    try {
      if (request.type === 'auto') {
        result = await this.executeAutoQuery(request);
      } else if (request.type === 'suiteql') {
        result = await this.executeSuiteQLQuery(request);
      } else if (request.type === 'rest') {
        result = await this.executeRestQuery(request);
      } else {
        throw new Error(`Unknown query type: ${request.type}`);
      }
      
      result.executionTime = Date.now() - startTime;
      
      // Cache the result if requested
      if (request.cacheKey) {
        this.addToCache(request.cacheKey, result);
      }
      
      return result;
    } catch (error) {
      throw new Error(`Query execution failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Execute query with automatic type detection
   */
  private async executeAutoQuery(request: QueryRequest): Promise<QueryResult> {
    const query = request.query.trim();
    
    // Detect if it's a SuiteQL query
    if (this.isSuiteQLQuery(query)) {
      return await this.executeSuiteQLQuery(request);
    }
    
    // Try to parse as REST API request
    const restRequest = this.parseRestRequest(query);
    if (restRequest) {
      return await this.executeRestApiRequest(restRequest, request);
    }
    
    // Default to natural language interpretation
    return await this.executeNaturalLanguageQuery(request);
  }

  /**
   * Execute a SuiteQL query
   */
  private async executeSuiteQLQuery(request: QueryRequest): Promise<QueryResult> {
    if (!this.suiteQLClient) {
      throw new Error('SuiteQL client not available');
    }
    const response = await this.suiteQLClient.executeQuery(
      request.query,
      request.limit,
      request.offset
    );
    
    return {
      data: response.items || [],
      totalCount: response.totalResults,
      hasMore: response.hasMore,
      executionTime: 0, // Will be set by caller
      queryType: 'suiteql',
      metadata: {
        count: response.count,
        offset: response.offset,
        links: response.links
      }
    };
  }

  /**
   * Execute a REST API query
   */
  private async executeRestQuery(request: QueryRequest): Promise<QueryResult> {
    // This is a simplified implementation - you might need more sophisticated parsing
    const parts = request.query.split(' ');
    const recordType = parts[0]; // Assume first part is record type
    
    if (!this.restClient) {
      throw new Error('REST client not available');
    }
    const response = await this.restClient.search(recordType, {
      limit: request.limit,
      offset: request.offset,
      ...request.parameters
    });
    
    return {
      data: response.items || [],
      totalCount: response.totalResults,
      hasMore: response.hasMore,
      executionTime: 0, // Will be set by caller
      queryType: 'rest',
      metadata: {
        limit: response.limit,
        offset: response.offset,
        links: response.links
      }
    };
  }

  /**
   * Execute a natural language query by converting to SuiteQL
   */
  private async executeNaturalLanguageQuery(request: QueryRequest): Promise<QueryResult> {
    const convertedQuery = this.convertNaturalLanguageToSuiteQL(request.query);
    
    return await this.executeSuiteQLQuery({
      ...request,
      query: convertedQuery,
      type: 'suiteql'
    });
  }

  /**
   * Execute REST API request based on parsed request
   */
  private async executeRestApiRequest(
    restRequest: { recordType: string, action: string, params?: any },
    request: QueryRequest
  ): Promise<QueryResult> {
    let data: any[];
    
    switch (restRequest.action) {
      case 'search':
        if (!this.restClient) {
          throw new Error('REST client not available');
        }
        const searchResponse = await this.restClient.search(restRequest.recordType, {
          limit: request.limit,
          offset: request.offset,
          ...restRequest.params
        });
        data = searchResponse.items || [];
        break;
        
      case 'get':
        if (restRequest.params?.id) {
          if (!this.restClient) {
            throw new Error('REST client not available');
          }
          const record = await this.restClient.getRecord(restRequest.recordType, restRequest.params.id);
          data = [record];
        } else {
          throw new Error('ID required for get operation');
        }
        break;
        
      default:
        throw new Error(`Unsupported REST action: ${restRequest.action}`);
    }
    
    return {
      data,
      totalCount: data.length,
      hasMore: false,
      executionTime: 0,
      queryType: 'rest'
    };
  }

  /**
   * Parse query request from agent message
   */
  private parseQueryRequest(message: AgentMessage): QueryRequest {
    const content = message.content;
    
    if (typeof content === 'string') {
      return {
        query: content,
        type: 'auto'
      };
    }
    
    if (typeof content === 'object' && content !== null) {
      return {
        query: content.query || '',
        type: content.type || 'auto',
        limit: content.limit,
        offset: content.offset,
        cacheKey: content.cacheKey,
        parameters: content.parameters
      };
    }
    
    throw new Error('Invalid query request format');
  }

  /**
   * Check if query is a SuiteQL query
   */
  private isSuiteQLQuery(query: string): boolean {
    const sqlKeywords = ['SELECT', 'FROM', 'WHERE', 'JOIN', 'GROUP BY', 'ORDER BY', 'HAVING'];
    const upperQuery = query.toUpperCase();
    
    return sqlKeywords.some(keyword => upperQuery.includes(keyword));
  }

  /**
   * Parse REST request from query string
   */
  private parseRestRequest(query: string): { recordType: string, action: string, params?: any } | null {
    // Simple patterns for REST API requests
    const patterns = [
      {
        pattern: /^GET\s+(\w+)(?:\s+(.+))?$/i,
        action: 'search',
        recordTypeIndex: 1,
        paramsIndex: 2
      },
      {
        pattern: /^GET\s+(\w+)\/(\w+)$/i,
        action: 'get',
        recordTypeIndex: 1,
        idIndex: 2
      }
    ];
    
    for (const pattern of patterns) {
      const match = query.match(pattern.pattern);
      if (match) {
        const result: any = {
          recordType: match[pattern.recordTypeIndex],
          action: pattern.action
        };
        
        if (pattern.paramsIndex && match[pattern.paramsIndex]) {
          result.params = this.parseQueryParams(match[pattern.paramsIndex]);
        }
        
        if ((pattern as any).idIndex) {
          result.params = { id: match[(pattern as any).idIndex] };
        }
        
        return result;
      }
    }
    
    return null;
  }

  /**
   * Parse query parameters from string
   */
  private parseQueryParams(paramString: string): Record<string, any> {
    const params: Record<string, any> = {};
    
    // Simple key=value parsing
    const pairs = paramString.split(/[&,]/);
    for (const pair of pairs) {
      const [key, value] = pair.split('=');
      if (key && value) {
        params[key.trim()] = value.trim();
      }
    }
    
    return params;
  }

  /**
   * Convert natural language to SuiteQL (simplified)
   */
  private convertNaturalLanguageToSuiteQL(query: string): string {
    const lowerQuery = query.toLowerCase();
    
    // Simple pattern matching for common queries
    if (lowerQuery.includes('customers') || lowerQuery.includes('customer')) {
      if (lowerQuery.includes('all') || lowerQuery.includes('list')) {
        return 'SELECT id, companyname, email FROM customer WHERE isinactive = \'F\' ORDER BY companyname';
      }
      if (lowerQuery.includes('active')) {
        return 'SELECT id, companyname, email FROM customer WHERE isinactive = \'F\' ORDER BY companyname';
      }
    }
    
    if (lowerQuery.includes('items') || lowerQuery.includes('products')) {
      return 'SELECT id, itemid, displayname, salesdescription FROM item WHERE isinactive = \'F\' ORDER BY itemid';
    }
    
    if (lowerQuery.includes('sales') || lowerQuery.includes('orders')) {
      return 'SELECT id, tranid, entity, amount, trandate FROM transaction WHERE type = \'SalesOrd\' ORDER BY trandate DESC';
    }
    
    // Default fallback - try to extract table name
    const words = query.split(' ');
    const possibleTable = words.find(word => 
      ['customer', 'item', 'vendor', 'employee', 'transaction'].includes(word.toLowerCase())
    );
    
    if (possibleTable) {
      return `SELECT * FROM ${possibleTable.toLowerCase()} WHERE isinactive = 'F' LIMIT 20`;
    }
    
    // If we can't parse it, return the original query and hope it's valid SuiteQL
    return query;
  }

  /**
   * Add result to cache
   */
  private addToCache(key: string, result: QueryResult): void {
    // Remove oldest entries if cache is full
    if (this.queryCache.size >= this.maxCacheSize) {
      const oldestKey = this.queryCache.keys().next().value;
      if (oldestKey) {
        this.queryCache.delete(oldestKey);
      }
    }
    
    this.queryCache.set(key, {
      result: { ...result, cacheHit: false }, // Don't cache the cacheHit flag
      timestamp: Date.now(),
      ttl: this.cacheTTL
    });
  }

  /**
   * Get result from cache
   */
  private getFromCache(key: string): QueryResult | null {
    const cached = this.queryCache.get(key);
    
    if (!cached) {
      return null;
    }
    
    // Check if expired
    if (Date.now() - cached.timestamp > cached.ttl) {
      this.queryCache.delete(key);
      return null;
    }
    
    return cached.result;
  }

  /**
   * Clean up expired cache entries
   */
  private cleanupCache(): void {
    const now = Date.now();
    const expiredKeys: string[] = [];
    
    for (const [key, cached] of this.queryCache) {
      if (now - cached.timestamp > cached.ttl) {
        expiredKeys.push(key);
      }
    }
    
    expiredKeys.forEach(key => this.queryCache.delete(key));
    
    if (expiredKeys.length > 0) {
      console.log(`Cleaned up ${expiredKeys.length} expired query cache entries`);
    }
  }
}
