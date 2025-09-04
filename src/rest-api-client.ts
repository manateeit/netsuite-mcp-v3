import axios, { AxiosInstance } from 'axios';
import OAuth from 'oauth-1.0a';
import crypto from 'crypto';

export interface RestApiClientConfig {
  accountId: string;
  consumerKey: string;
  consumerSecret: string;
  tokenId: string;
  tokenSecret: string;
}

export interface SearchQuery {
  q?: string;           // Query string for search
  limit?: number;       // Maximum number of results
  offset?: number;      // Pagination offset
  fields?: string[];    // Specific fields to return
  expand?: string[];    // Related records to expand
  orderBy?: string;     // Sort order
}

export interface RestApiResponse<T = any> {
  items?: T[];
  totalResults?: number;
  offset?: number;
  limit?: number;
  hasMore?: boolean;
  links?: any[];
}

export class NetSuiteRestClient {
  private client: AxiosInstance;
  private oauth: OAuth;
  private token: { key: string; secret: string };
  private accountId: string;
  private baseUrl: string;

  constructor(config: RestApiClientConfig) {
    this.accountId = config.accountId.toLowerCase().replace('_', '-');
    this.baseUrl = `https://${this.accountId}.suitetalk.api.netsuite.com`;
    
    // Initialize OAuth 1.0a (NetSuite REST API uses OAuth 1.0a, not 2.0)
    this.oauth = new OAuth({
      consumer: {
        key: config.consumerKey,
        secret: config.consumerSecret,
      },
      signature_method: 'HMAC-SHA256',
      hash_function(base_string, key) {
        return crypto
          .createHmac('sha256', key)
          .update(base_string)
          .digest('base64');
      },
      realm: this.accountId.toUpperCase(),
    });

    this.token = {
      key: config.tokenId,
      secret: config.tokenSecret,
    };

    // Create axios instance
    this.client = axios.create({
      baseURL: this.baseUrl,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Prefer': 'transient',
      },
    });

    // Add OAuth to requests
    this.client.interceptors.request.use((config) => {
      const fullUrl = `${config.baseURL || this.baseUrl}${config.url || ''}`;
      const oauthData = this.oauth.authorize(
        {
          url: fullUrl,
          method: config.method?.toUpperCase() || 'GET',
        },
        this.token
      );

      const authHeader = this.oauth.toHeader(oauthData);
      
      // Add realm to authorization header (like SuiteQL client)
      authHeader.Authorization = authHeader.Authorization.replace(
        'OAuth ',
        `OAuth realm="${this.accountId.toUpperCase()}", `
      );
      
      Object.keys(authHeader).forEach(key => {
        config.headers.set(key, (authHeader as any)[key]);
      });

      return config;
    });
  }

  /**
   * Search for records using REST API
   */
  async search<T = any>(recordType: string, query: SearchQuery = {}): Promise<RestApiResponse<T>> {
    try {
      const params = new URLSearchParams();
      
      if (query.q) params.append('q', query.q);
      if (query.limit) params.append('limit', query.limit.toString());
      if (query.offset) params.append('offset', query.offset.toString());
      if (query.fields?.length) params.append('fields', query.fields.join(','));
      if (query.expand?.length) params.append('expand', query.expand.join(','));
      if (query.orderBy) params.append('orderBy', query.orderBy);

      const response = await this.client.get(`/services/rest/record/v1/${recordType}`, {
        params,
      });

      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        console.error('REST API search error:', error.response?.data || error.message);
        throw new Error(`REST API search failed: ${error.response?.data?.title || error.message}`);
      }
      throw error;
    }
  }

  /**
   * Get a specific record by ID
   */
  async getRecord<T = any>(recordType: string, id: string, options: { fields?: string[], expand?: string[] } = {}): Promise<T> {
    try {
      const params = new URLSearchParams();
      
      if (options.fields?.length) params.append('fields', options.fields.join(','));
      if (options.expand?.length) params.append('expand', options.expand.join(','));

      const response = await this.client.get(`/services/rest/record/v1/${recordType}/${id}`, {
        params,
      });

      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        console.error('REST API get error:', error.response?.data || error.message);
        throw new Error(`REST API get failed: ${error.response?.data?.title || error.message}`);
      }
      throw error;
    }
  }

  /**
   * Create a new record
   */
  async createRecord<T = any>(recordType: string, data: any): Promise<T> {
    try {
      const response = await this.client.post(`/services/rest/record/v1/${recordType}`, data);
      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        console.error('REST API create error:', error.response?.data || error.message);
        throw new Error(`REST API create failed: ${error.response?.data?.title || error.message}`);
      }
      throw error;
    }
  }

  /**
   * Update an existing record
   */
  async updateRecord<T = any>(recordType: string, id: string, data: any): Promise<T> {
    try {
      const response = await this.client.patch(`/services/rest/record/v1/${recordType}/${id}`, data);
      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        console.error('REST API update error:', error.response?.data || error.message);
        throw new Error(`REST API update failed: ${error.response?.data?.title || error.message}`);
      }
      throw error;
    }
  }

  /**
   * Delete a record
   */
  async deleteRecord(recordType: string, id: string): Promise<void> {
    try {
      await this.client.delete(`/services/rest/record/v1/${recordType}/${id}`);
    } catch (error) {
      if (axios.isAxiosError(error)) {
        console.error('REST API delete error:', error.response?.data || error.message);
        throw new Error(`REST API delete failed: ${error.response?.data?.title || error.message}`);
      }
      throw error;
    }
  }

  /**
   * Get metadata for a record type
   */
  async getMetadata(recordType: string): Promise<any> {
    try {
      const response = await this.client.get(`/services/rest/record/v1/metadata-catalog/${recordType}`);
      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        console.error('REST API metadata error:', error.response?.data || error.message);
        throw new Error(`REST API metadata failed: ${error.response?.data?.title || error.message}`);
      }
      throw error;
    }
  }

  /**
   * Execute a SuiteQL query via REST API
   * This is an alternative way to execute SuiteQL queries
   */
  async executeSuiteQL(query: string, limit: number = 100, offset: number = 0): Promise<any> {
    try {
      const response = await this.client.post('/services/rest/query/v1/suiteql', {
        q: query,
      }, {
        params: {
          limit: limit.toString(),
          offset: offset.toString(),
        },
      });

      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        console.error('SuiteQL via REST error:', error.response?.data || error.message);
        throw new Error(`SuiteQL query failed: ${error.response?.data?.title || error.message}`);
      }
      throw error;
    }
  }

  /**
   * Test the REST API connection
   */
  async testConnection(): Promise<boolean> {
    try {
      // Try to get metadata for customer record type
      await this.getMetadata('customer');
      return true;
    } catch (error) {
      console.error('Connection test failed:', error);
      return false;
    }
  }
}