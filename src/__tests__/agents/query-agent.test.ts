import { jest, describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { QueryAgent } from '../../agents/query-agent.js';
import { SuiteQLClient } from '../../suiteql-client.js';
import { NetSuiteRestClient } from '../../rest-api-client.js';
import { MessageBus } from '../../core/message-bus.js';
import { ConversationContextManager } from '../../context/conversation-context.js';
import { createMockAgent, mockNetSuiteResponse } from '../setup.js';

// Mock dependencies
jest.mock('../../suiteql-client.js');
jest.mock('../../rest-api-client.js');

describe('QueryAgent', () => {
  let queryAgent: QueryAgent;
  let mockSuiteQLClient: jest.Mocked<SuiteQLClient>;
  let mockRestClient: jest.Mocked<NetSuiteRestClient>;
  let mockMessageBus: jest.Mocked<MessageBus>;
  let mockContextManager: jest.Mocked<ConversationContextManager>;

  beforeEach(async () => {
    // Create mock clients
    mockSuiteQLClient = {
      executeQuery: jest.fn(),
      testConnection: jest.fn(),
      getCustomRecordTypes: jest.fn(),
      getCustomFields: jest.fn()
    } as any;

    mockRestClient = {
      search: jest.fn(),
      getRecord: jest.fn(),
      getMetadata: jest.fn(),
      executeSuiteQL: jest.fn()
    } as any;

    mockMessageBus = {
      sendToAgent: jest.fn(),
      sendResponse: jest.fn(),
      subscribeToAgent: jest.fn(),
      on: jest.fn(),
      off: jest.fn(),
      emit: jest.fn()
    } as any;

    mockContextManager = {
      getContext: jest.fn(),
      updateContext: jest.fn(),
      addMessage: jest.fn()
    } as any;

    // Create query agent
    queryAgent = new QueryAgent(
      mockSuiteQLClient,
      mockRestClient,
      mockMessageBus,
      mockContextManager
    );

    await queryAgent.initialize();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('initialization', () => {
    it('should initialize successfully', async () => {
      expect(queryAgent.id).toBe('query-agent');
      expect(queryAgent.type).toBe('query');
    });

    it('should have correct capabilities', () => {
      const capabilities = queryAgent.getCapabilities();
      expect(capabilities).toContainEqual(
        expect.objectContaining({
          name: 'execute_query',
          inputTypes: ['query_request']
        })
      );
    });
  });

  describe('processMessage', () => {
    it('should execute SuiteQL query successfully', async () => {
      const mockResponse = mockNetSuiteResponse([
        { id: '1', companyname: 'Test Company' }
      ]);

      mockSuiteQLClient.executeQuery.mockResolvedValue(mockResponse);

      const message = {
        id: 'msg-1',
        type: 'execute_query',
        content: {
          query: 'SELECT * FROM customer',
          queryType: 'suiteql'
        },
        sessionId: 'session-1',
        timestamp: Date.now()
      };

      const response = await queryAgent.processMessage(message);

      expect(response.success).toBe(true);
      expect(response.data).toEqual(mockResponse);
      expect(mockSuiteQLClient.executeQuery).toHaveBeenCalledWith(
        'SELECT * FROM customer',
        undefined,
        undefined
      );
    });

    it('should execute REST API query successfully', async () => {
      const mockResponse = {
        items: [{ id: '123', companyname: 'Test Company' }],
        totalResults: 1
      };

      mockRestClient.search.mockResolvedValue(mockResponse);

      const message = {
        id: 'msg-2',
        type: 'execute_query',
        content: {
          query: 'companyname LIKE "%Test%"',
          queryType: 'rest',
          recordType: 'customer'
        },
        sessionId: 'session-1',
        timestamp: Date.now()
      };

      const response = await queryAgent.processMessage(message);

      expect(response.success).toBe(true);
      expect(response.data).toEqual(mockResponse);
      expect(mockRestClient.search).toHaveBeenCalledWith('customer', {
        q: 'companyname LIKE "%Test%"'
      });
    });

    it('should handle natural language queries', async () => {
      const mockResponse = mockNetSuiteResponse([
        { id: '1', companyname: 'Customer A' },
        { id: '2', companyname: 'Customer B' }
      ]);

      mockSuiteQLClient.executeQuery.mockResolvedValue(mockResponse);

      const message = {
        id: 'msg-3',
        type: 'natural_language_query',
        content: {
          message: 'Show all customers',
          queryType: 'natural'
        },
        sessionId: 'session-1',
        timestamp: Date.now()
      };

      const response = await queryAgent.processMessage(message);

      expect(response.success).toBe(true);
      expect(response.data).toBeDefined();
      expect(mockSuiteQLClient.executeQuery).toHaveBeenCalled();
    });

    it('should handle query errors gracefully', async () => {
      const error = new Error('NetSuite connection failed');
      mockSuiteQLClient.executeQuery.mockRejectedValue(error);

      const message = {
        id: 'msg-4',
        type: 'execute_query',
        content: {
          query: 'INVALID SQL',
          queryType: 'suiteql'
        },
        sessionId: 'session-1',
        timestamp: Date.now()
      };

      const response = await queryAgent.processMessage(message);

      expect(response.success).toBe(false);
      expect(response.error).toContain('NetSuite connection failed');
    });

    it('should validate queries before execution', async () => {
      const message = {
        id: 'msg-5',
        type: 'execute_query',
        content: {
          query: 'SELECT * FROM customer; DROP TABLE customer;',
          queryType: 'suiteql'
        },
        sessionId: 'session-1',
        timestamp: Date.now()
      };

      const response = await queryAgent.processMessage(message);

      expect(response.success).toBe(false);
      expect(response.error).toContain('potentially dangerous');
      expect(mockSuiteQLClient.executeQuery).not.toHaveBeenCalled();
    });
  });

  describe('query caching', () => {
    it('should cache query results', async () => {
      const mockResponse = mockNetSuiteResponse([
        { id: '1', companyname: 'Test Company' }
      ]);

      mockSuiteQLClient.executeQuery.mockResolvedValue(mockResponse);

      const query = 'SELECT * FROM customer LIMIT 10';
      const message = {
        id: 'msg-6',
        type: 'execute_query',
        content: { query, queryType: 'suiteql' },
        sessionId: 'session-1',
        timestamp: Date.now()
      };

      // First execution
      const response1 = await queryAgent.processMessage(message);
      expect(response1.success).toBe(true);
      expect(mockSuiteQLClient.executeQuery).toHaveBeenCalledTimes(1);

      // Second execution should use cache
      const response2 = await queryAgent.processMessage({
        ...message,
        id: 'msg-7'
      });
      expect(response2.success).toBe(true);
      expect(mockSuiteQLClient.executeQuery).toHaveBeenCalledTimes(1); // Still 1, not 2
    });

    it('should respect cache TTL', async () => {
      // Mock Date.now to simulate time passage
      const originalNow = Date.now;
      let mockTime = 1000;
      Date.now = jest.fn(() => mockTime);

      const mockResponse = mockNetSuiteResponse([
        { id: '1', companyname: 'Test Company' }
      ]);

      mockSuiteQLClient.executeQuery.mockResolvedValue(mockResponse);

      const query = 'SELECT * FROM customer';
      const message = {
        id: 'msg-8',
        type: 'execute_query',
        content: { query, queryType: 'suiteql' },
        sessionId: 'session-1',
        timestamp: mockTime
      };

      // First execution
      await queryAgent.processMessage(message);
      expect(mockSuiteQLClient.executeQuery).toHaveBeenCalledTimes(1);

      // Move time forward beyond TTL (5 minutes = 300000ms)
      mockTime += 400000;
      
      // Second execution should not use expired cache
      await queryAgent.processMessage({
        ...message,
        id: 'msg-9',
        timestamp: mockTime
      });
      expect(mockSuiteQLClient.executeQuery).toHaveBeenCalledTimes(2);

      // Restore Date.now
      Date.now = originalNow;
    });
  });

  describe('performance monitoring', () => {
    it('should track query execution time', async () => {
      const mockResponse = mockNetSuiteResponse([
        { id: '1', companyname: 'Test Company' }
      ]);

      mockSuiteQLClient.executeQuery.mockResolvedValue(mockResponse);

      const message = {
        id: 'msg-10',
        type: 'execute_query',
        content: {
          query: 'SELECT * FROM customer',
          queryType: 'suiteql'
        },
        sessionId: 'session-1',
        timestamp: Date.now()
      };

      const response = await queryAgent.processMessage(message);

      expect(response.success).toBe(true);
      expect(response.processingTimeMs).toBeDefined();
      expect(response.processingTimeMs).toBeGreaterThanOrEqual(0);
    });

    it('should provide performance statistics', () => {
      const stats = queryAgent.getStats();
      
      expect(stats).toHaveProperty('totalQueries');
      expect(stats).toHaveProperty('avgExecutionTime');
      expect(stats).toHaveProperty('cacheHitRate');
      expect(stats).toHaveProperty('errorRate');
    });
  });

  describe('health check', () => {
    it('should pass health check when services are available', async () => {
      mockSuiteQLClient.testConnection.mockResolvedValue(true);
      
      const isHealthy = await queryAgent.healthCheck();
      
      expect(isHealthy).toBe(true);
      expect(mockSuiteQLClient.testConnection).toHaveBeenCalled();
    });

    it('should fail health check when services are unavailable', async () => {
      mockSuiteQLClient.testConnection.mockResolvedValue(false);
      
      const isHealthy = await queryAgent.healthCheck();
      
      expect(isHealthy).toBe(false);
    });
  });

  describe('cleanup', () => {
    it('should cleanup resources properly', async () => {
      await queryAgent.cleanup();
      
      // Verify cleanup was called
      expect(queryAgent.getStats().totalQueries).toBe(0);
    });
  });
});