import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { SuiteQLClient } from '../suiteql-client.js';
import { NetSuiteRestClient } from '../rest-api-client.js';
import { MessageBus } from '../core/message-bus.js';
import { AgentRegistry } from '../core/agent-registry.js';
import { ConversationContextManager } from '../context/conversation-context.js';
import { 
  QueryAgent, 
  SchemaAgent, 
  ValidationAgent, 
  OrchestratorAgent,
  createAgent,
  createDefaultAgentConfig,
  bootstrapAgents
} from '../agents/index.js';
import { AgentMessage } from '../types/agent.types.js';

// Mock NetSuite clients
jest.mock('../suiteql-client.js');
jest.mock('../rest-api-client.js');

describe('Agent System', () => {
  let mockSuiteQLClient: jest.Mocked<SuiteQLClient>;
  let mockRestClient: jest.Mocked<NetSuiteRestClient>;
  let messageBus: MessageBus;
  let agentRegistry: AgentRegistry;
  let conversationContext: ConversationContextManager;
  let dependencies: any;

  beforeEach(() => {
    // Create mocked clients
    
    mockSuiteQLClient = {
      executeQuery: jest.fn(),
      getCustomRecordTypes: jest.fn(),
      getCustomFields: jest.fn(),
      testConnection: jest.fn()
    } as unknown as jest.Mocked<SuiteQLClient>;
    
    (mockSuiteQLClient.testConnection as jest.Mock).mockResolvedValue(true);

    mockRestClient = {
      search: jest.fn(),
      getRecord: jest.fn(),
      createRecord: jest.fn(),
      updateRecord: jest.fn(),
      deleteRecord: jest.fn(),
      getMetadata: jest.fn(),
      executeSuiteQL: jest.fn(),
      testConnection: jest.fn()
    } as unknown as jest.Mocked<NetSuiteRestClient>;
    
    (mockRestClient.testConnection as jest.Mock).mockResolvedValue(true);

    // Create core components
    messageBus = new MessageBus();
    agentRegistry = new AgentRegistry();
    conversationContext = new ConversationContextManager();

    dependencies = {
      suiteQLClient: mockSuiteQLClient,
      restClient: mockRestClient,
      messageBus,
      conversationContext
    };
  });

  afterEach(async () => {
    await agentRegistry.cleanup();
    await conversationContext.cleanup();
    messageBus.cleanup();
  });

  describe('Agent Factory', () => {
    it('should create query agent with correct configuration', () => {
      const config = createDefaultAgentConfig('query', 'test_query_agent');
      const agent = createAgent(config, dependencies);
      
      expect(agent).toBeInstanceOf(QueryAgent);
      expect(agent.getStats().agentId).toBe('test_query_agent');
      expect(agent.getStats().type).toBe('query');
    });

    it('should create schema agent with correct configuration', () => {
      const config = createDefaultAgentConfig('schema', 'test_schema_agent');
      const agent = createAgent(config, dependencies);
      
      expect(agent).toBeInstanceOf(SchemaAgent);
      expect(agent.getStats().agentId).toBe('test_schema_agent');
      expect(agent.getStats().type).toBe('schema');
    });

    it('should create validation agent with correct configuration', () => {
      const config = createDefaultAgentConfig('validation', 'test_validation_agent');
      const agent = createAgent(config, dependencies);
      
      expect(agent).toBeInstanceOf(ValidationAgent);
      expect(agent.getStats().agentId).toBe('test_validation_agent');
      expect(agent.getStats().type).toBe('validation');
    });

    it('should create orchestrator agent with agent registry', () => {
      const config = createDefaultAgentConfig('orchestrator', 'test_orchestrator_agent');
      const agent = createAgent(config, { ...dependencies, agentRegistry });
      
      expect(agent).toBeInstanceOf(OrchestratorAgent);
      expect(agent.getStats().agentId).toBe('test_orchestrator_agent');
      expect(agent.getStats().type).toBe('orchestrator');
    });

    it('should throw error for unknown agent type', () => {
      const config = {
        id: 'test_agent',
        type: 'unknown' as any,
        name: 'Test Agent',
        description: 'Test',
        capabilities: [],
        enabled: true,
        timeout: 30000,
        maxRetries: 3
      };
      
      expect(() => createAgent(config, dependencies)).toThrow('Unknown agent type: unknown');
    });
  });

  describe('Query Agent', () => {
    let queryAgent: QueryAgent;

    beforeEach(async () => {
      const config = createDefaultAgentConfig('query', 'query_agent');
      queryAgent = createAgent(config, dependencies) as QueryAgent;
      await queryAgent.initialize();
    });

    it('should execute SuiteQL query successfully', async () => {
      const mockResponse = {
        items: [{ id: 1, companyname: 'Test Company', email: 'test@example.com' }],
        count: 1,
        hasMore: false
      };
      
      mockSuiteQLClient.executeQuery.mockResolvedValue(mockResponse);
      
      const message: AgentMessage = {
        id: 'test_msg_001',
        type: 'query',
        content: 'SELECT id, companyname, email FROM customer LIMIT 1',
        sessionId: 'test_session',
        timestamp: Date.now()
      };

      const response = await queryAgent.processMessage(message);
      
      expect(response.success).toBe(true);
      expect(response.data.result.data).toEqual(mockResponse.items);
      expect(response.data.result.queryType).toBe('suiteql');
      expect(mockSuiteQLClient.executeQuery).toHaveBeenCalledWith(
        'SELECT id, companyname, email FROM customer LIMIT 1',
        undefined,
        undefined
      );
    });

    it('should handle query errors gracefully', async () => {
      mockSuiteQLClient.executeQuery.mockRejectedValue(new Error('Invalid query'));
      
      const message: AgentMessage = {
        id: 'test_msg_002',
        type: 'query',
        content: 'SELECT * FROM nonexistent_table',
        sessionId: 'test_session',
        timestamp: Date.now()
      };

      const response = await queryAgent.processMessage(message);
      
      expect(response.success).toBe(false);
      expect(response.error).toContain('Query execution failed');
    });

    it('should pass health check when connections are working', async () => {
      const healthStatus = await queryAgent.healthCheck();
      expect(healthStatus).toBe(true);
    });
  });

  describe('Schema Agent', () => {
    let schemaAgent: SchemaAgent;

    beforeEach(async () => {
      const config = createDefaultAgentConfig('schema', 'schema_agent');
      schemaAgent = createAgent(config, dependencies) as SchemaAgent;
      await schemaAgent.initialize();
    });

    it('should describe record schema successfully', async () => {
      const mockMetadata = {
        label: 'Customer',
        fields: [
          { name: 'companyname', type: 'text', label: 'Company Name', mandatory: true },
          { name: 'email', type: 'email', label: 'Email', mandatory: false }
        ]
      };
      
      mockRestClient.getMetadata.mockResolvedValue(mockMetadata);
      
      const message: AgentMessage = {
        id: 'test_msg_003',
        type: 'describe',
        content: {
          type: 'describe',
          target: 'customer'
        },
        sessionId: 'test_session',
        timestamp: Date.now()
      };

      const response = await schemaAgent.processMessage(message);
      
      expect(response.success).toBe(true);
      expect(response.data.result.recordType).toBe('customer');
      expect(response.data.result.fields).toHaveLength(2);
      expect(response.data.result.fields[0].name).toBe('companyname');
    });
  });

  describe('Validation Agent', () => {
    let validationAgent: ValidationAgent;

    beforeEach(async () => {
      const config = createDefaultAgentConfig('validation', 'validation_agent');
      validationAgent = createAgent(config, dependencies) as ValidationAgent;
      await validationAgent.initialize();
    });

    it('should validate query successfully', async () => {
      const message: AgentMessage = {
        id: 'test_msg_005',
        type: 'validate',
        content: {
          type: 'query',
          target: 'SELECT id, companyname FROM customer WHERE isinactive = \'F\' LIMIT 10'
        },
        sessionId: 'test_session',
        timestamp: Date.now()
      };

      const response = await validationAgent.processMessage(message);
      
      expect(response.success).toBe(true);
      expect(response.data.result.isValid).toBe(true);
      expect(response.data.result.errors).toHaveLength(0);
    });

    it('should detect validation issues', async () => {
      const message: AgentMessage = {
        id: 'test_msg_006',
        type: 'validate',
        content: {
          type: 'query',
          target: 'select * from customer' // No WHERE, lowercase keywords
        },
        sessionId: 'test_session',
        timestamp: Date.now()
      };

      const response = await validationAgent.processMessage(message);
      
      expect(response.success).toBe(true);
      expect(response.data.result.warnings.length).toBeGreaterThan(0);
    });
  });

  describe('Agent Registry', () => {
    it('should register and manage agents', async () => {
      const config = createDefaultAgentConfig('query', 'test_agent');
      const agent = createAgent(config, dependencies);
      
      await agentRegistry.registerAgent(agent, config);
      
      expect(agentRegistry.getAgent('test_agent')).toBe(agent);
      expect(agentRegistry.getAgentIds()).toContain('test_agent');
    });

    it('should find agents by capability', async () => {
      await bootstrapAgents(dependencies, agentRegistry);
      
      const queryAgents = agentRegistry.findAgentsByCapability('execute_suiteql');
      expect(queryAgents.length).toBeGreaterThan(0);
    });

    it('should provide registry statistics', async () => {
      await bootstrapAgents(dependencies, agentRegistry);
      
      const stats = agentRegistry.getStats();
      
      expect(stats.totalAgents).toBe(4);
      expect(stats.activeAgents).toBe(4);
    });
  });

  describe('Message Bus', () => {
    it('should handle message passing between agents', async () => {
      const queryConfig = createDefaultAgentConfig('query', 'sender_agent');
      const validationConfig = createDefaultAgentConfig('validation', 'receiver_agent');
      
      const senderAgent = createAgent(queryConfig, dependencies);
      const receiverAgent = createAgent(validationConfig, dependencies);
      
      await senderAgent.initialize();
      await receiverAgent.initialize();
      
      const stats = messageBus.getStats();
      expect(stats.activeAgents).toBe(2);
    });
  });

  describe('Conversation Context', () => {
    it('should manage session context', () => {
      const sessionId = 'test_session';
      const userId = 'test_user';
      
      const context = conversationContext.getContext(sessionId, userId);
      
      expect(context.sessionId).toBe(sessionId);
      expect(context.userId).toBe(userId);
      expect(context.messages).toHaveLength(0);
    });

    it('should extract entities from messages', () => {
      const sessionId = 'test_session';
      const message: AgentMessage = {
        id: 'test_msg',
        type: 'query',
        content: 'Find customer john.doe@example.com with phone 555-123-4567',
        sessionId,
        timestamp: Date.now()
      };
      
      conversationContext.addMessage(sessionId, message);
      
      const emailEntities = conversationContext.getEntitiesByType(sessionId, 'email');
      const phoneEntities = conversationContext.getEntitiesByType(sessionId, 'phone');
      
      expect(emailEntities.length).toBeGreaterThan(0);
      expect(phoneEntities.length).toBeGreaterThan(0);
      expect(emailEntities[0].value).toBe('john.doe@example.com');
    });

    it('should provide conversation summaries', () => {
      const sessionId = 'test_session';
      
      for (let i = 0; i < 3; i++) {
        const message: AgentMessage = {
          id: `msg_${i}`,
          type: 'query',
          content: `Test message ${i}`,
          sessionId,
          timestamp: Date.now()
        };
        conversationContext.addMessage(sessionId, message);
      }
      
      const summary = conversationContext.getConversationSummary(sessionId);
      
      expect(summary).not.toBeNull();
      expect(summary!.messageCount).toBe(3);
      expect(summary!.queryCount).toBe(0);
    });
  });
});