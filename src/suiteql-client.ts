import axios, { AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import OAuth from 'oauth-1.0a';
import crypto from 'crypto';

export interface SuiteQLClientConfig {
  accountId: string;
  consumerKey: string;
  consumerSecret: string;
  tokenId: string;
  tokenSecret: string;
}

export interface SuiteQLResponse {
  items: any[];
  count?: number;
  hasMore?: boolean;
  offset?: number;
  totalResults?: number;
  links?: any[];
}

export class SuiteQLClient {
  private client: AxiosInstance;
  private oauth: OAuth;
  private token: { key: string; secret: string };
  private accountId: string;
  private baseUrl: string;

  constructor(config: SuiteQLClientConfig) {
    this.accountId = config.accountId.toLowerCase().replace('_', '-');
    this.baseUrl = `https://${this.accountId}.suitetalk.api.netsuite.com`;
    
    // Initialize OAuth 1.0a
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

    // Set token credentials
    this.token = {
      key: config.tokenId,
      secret: config.tokenSecret,
    };

    // Create axios instance
    this.client = axios.create({
      baseURL: this.baseUrl,
      headers: {
        'Content-Type': 'application/json',
        'Prefer': 'transient',
      },
    });

    // Add request interceptor to sign requests
    this.client.interceptors.request.use((config) => {
      return this.signRequest(config);
    });
  }

  /**
   * Sign request with OAuth 1.0a
   */
  private signRequest(config: InternalAxiosRequestConfig): InternalAxiosRequestConfig {
    const requestData = {
      url: `${this.baseUrl}${config.url}`,
      method: config.method?.toUpperCase() || 'GET',
    };

    // Generate OAuth authorization header
    const authHeader = this.oauth.toHeader(
      this.oauth.authorize(requestData, this.token)
    );

    // Add realm to authorization header
    authHeader.Authorization = authHeader.Authorization.replace(
      'OAuth ',
      `OAuth realm="${this.accountId.toUpperCase()}", `
    );

    // Merge headers - need to set headers individually for TypeScript
    if (authHeader.Authorization) {
      config.headers.set('Authorization', authHeader.Authorization);
    }

    return config;
  }

  /**
   * Execute a SuiteQL query
   * @param query The SuiteQL query to execute
   * @param limit Optional limit for number of results
   * @param offset Optional offset for pagination
   */
  async executeQuery(query: string, limit?: number, offset?: number): Promise<SuiteQLResponse> {
    try {
      // Build the query with limit and offset if provided
      let finalQuery = query;
      
      // NetSuite SuiteQL doesn't support LIMIT/FETCH FIRST
      // We'll handle pagination through the API parameters instead
      // The API supports limit and offset as query parameters

      // Build URL with query parameters for pagination
      let url = '/services/rest/query/v1/suiteql';
      const params: string[] = [];
      
      if (limit !== undefined) {
        params.push(`limit=${limit}`);
      }
      if (offset !== undefined) {
        params.push(`offset=${offset}`);
      }
      
      if (params.length > 0) {
        url += '?' + params.join('&');
      }

      // Execute the query
      const response = await this.client.post(url, {
        q: finalQuery,
      });

      // Parse and return the response
      return {
        items: response.data.items || [],
        count: response.data.count,
        hasMore: response.data.hasMore,
        offset: response.data.offset,
        totalResults: response.data.totalResults,
        links: response.data.links,
      };
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const errorDetails = error.response?.data?.['o:errorDetails'];
        const errorMessage = 
          errorDetails?.[0]?.detail ||
          error.response?.data?.error?.message ||
          error.response?.data?.message ||
          error.message;
        
        const errorCode = error.response?.data?.['o:errorCode'] || error.response?.status;
        
        throw new Error(`SuiteQL query failed [${errorCode}]: ${errorMessage}`);
      }
      throw error;
    }
  }

  /**
   * Get all custom record types
   */
  async getCustomRecordTypes(limit?: number): Promise<any[]> {
    // Start with a simple query and add fields as needed
    // NetSuite's field availability varies by account configuration
    const query = `
      SELECT 
        *
      FROM customrecordtype
      WHERE isinactive = 'F'
      ORDER BY scriptid
    `;

    const response = await this.executeQuery(query, limit);
    return response.items;
  }

  /**
   * Get custom fields for a specific record type
   */
  async getCustomFields(scriptId: string, limit?: number): Promise<any[]> {
    // First, we need to get the internal ID of the custom record type
    const recordTypeQuery = `
      SELECT internalid
      FROM customrecordtype
      WHERE scriptid = '${scriptId.replace(/'/g, "''")}'
    `;

    const recordTypeResponse = await this.executeQuery(recordTypeQuery);
    
    if (!recordTypeResponse.items || recordTypeResponse.items.length === 0) {
      throw new Error(`Custom record type with scriptId '${scriptId}' not found`);
    }

    const internalId = recordTypeResponse.items[0].internalid;

    // Now get the custom fields for this record type
    // Using SELECT * to get all available fields
    // Note: Not all NetSuite accounts have isinactive on customfield table
    const query = `
      SELECT 
        *
      FROM customfield
      WHERE recordtype = '${internalId}'
      ORDER BY scriptid
    `;

    const response = await this.executeQuery(query, limit);
    return response.items;
  }

  /**
   * Test the connection by executing a simple query
   */
  async testConnection(): Promise<boolean> {
    try {
      const query = 'SELECT 1 as test FROM DUAL';
      const response = await this.executeQuery(query);
      return response.items?.length > 0;
    } catch (error) {
      console.error('Connection test failed:', error);
      return false;
    }
  }
}