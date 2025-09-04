import { SuiteQLClient } from '../suiteql-client.js';
import { NetSuiteRestClient } from '../rest-api-client.js';
import { MessageBus } from '../core/message-bus.js';
import { AgentRegistry } from '../core/agent-registry.js';
import { ConversationContextManager } from '../context/conversation-context.js';
import { NLPPipeline } from '../nlp/nlp-pipeline.js';
import { bootstrapAgents } from '../agents/index.js';
import { AgentMessage } from '../types/agent.types.js';

/**
 * Example demonstrating the NetSuite Agent System
 */
export class AgentSystemExample {
  private suiteQLClient: SuiteQLClient;
  private restClient: NetSuiteRestClient;
  private messageBus: MessageBus;
  private agentRegistry: AgentRegistry;
  private conversationContext: ConversationContextManager;
  private nlpPipeline: NLPPipeline;

  constructor(netsuiteConfig: {
    accountId: string;
    consumerKey: string;
    consumerSecret: string;
    tokenId: string;
    tokenSecret: string;
  }) {
    // Initialize NetSuite clients
    this.suiteQLClient = new SuiteQLClient(netsuiteConfig);
    this.restClient = new NetSuiteRestClient(netsuiteConfig);

    // Initialize core systems
    this.messageBus = new MessageBus();
    this.agentRegistry = new AgentRegistry();
    this.conversationContext = new ConversationContextManager();
    this.nlpPipeline = new NLPPipeline({
      intentThreshold: 0.7,
      entityThreshold: 0.7,
      maxQueryLength: 1000,
      enableContextAwareness: true,
      debugMode: false
    });
  }

  /**
   * Initialize the agent system
   */
  async initialize(): Promise<void> {
    console.log('Initializing NetSuite Agent System...');

    const dependencies = {
      logger: console,
      suiteQLClient: this.suiteQLClient,
      restClient: this.restClient,
      messageBus: this.messageBus,
      nlpPipeline: this.nlpPipeline,
      conversationContext: this.conversationContext
    };

    // Bootstrap all agents
    await bootstrapAgents(dependencies, this.agentRegistry);

    console.log('Agent system initialized successfully');
    console.log(`Registered agents: ${this.agentRegistry.getAgentIds().join(', ')}`);
  }

  /**
   * Example 1: Simple query execution
   */
  async exampleSimpleQuery(): Promise<void> {
    console.log('\n=== Example 1: Simple Query Execution ===');

    const queryAgent = this.agentRegistry.getAgent('query_agent');
    if (!queryAgent) {
      throw new Error('Query agent not found');
    }

    const message: AgentMessage = {
      id: 'msg_001',
      type: 'query',
      content: 'SELECT id, companyname, email FROM customer WHERE isinactive = \'F\' LIMIT 5',
      sessionId: 'example_session_1',
      userId: 'example_user',
      timestamp: Date.now()
    };

    const response = await queryAgent.processMessage(message);
    console.log('Query Response:', JSON.stringify(response, null, 2));
  }

  /**
   * Example 2: Schema discovery
   */
  async exampleSchemaDiscovery(): Promise<void> {
    console.log('\n=== Example 2: Schema Discovery ===');

    const schemaAgent = this.agentRegistry.getAgent('schema_agent');
    if (!schemaAgent) {
      throw new Error('Schema agent not found');
    }

    const message: AgentMessage = {
      id: 'msg_002',
      type: 'describe',
      content: {
        type: 'describe',
        target: 'customer',
        includeCustomFields: true
      },
      sessionId: 'example_session_2',
      userId: 'example_user',
      timestamp: Date.now()
    };

    const response = await schemaAgent.processMessage(message);
    console.log('Schema Response:', JSON.stringify(response, null, 2));
  }

  /**
   * Run all examples
   */
  async runAllExamples(): Promise<void> {
    try {
      await this.initialize();
      
      await this.exampleSimpleQuery();
      await this.exampleSchemaDiscovery();
      
      console.log('\n=== All Examples Completed ===');
    } catch (error) {
      console.error('Example execution failed:', error);
    }
  }

  /**
   * Health check for all agents
   */
  async healthCheck(): Promise<Record<string, boolean>> {
    return await this.agentRegistry.healthCheck();
  }

  /**
   * Cleanup resources
   */
  async cleanup(): Promise<void> {
    await this.agentRegistry.cleanup();
    await this.conversationContext.cleanup();
    this.messageBus.cleanup();
    console.log('Agent system cleaned up');
  }
}

/**
 * Example usage
 */
export async function runAgentSystemExample(): Promise<void> {
  // Note: Replace with actual NetSuite credentials
  const netsuiteConfig = {
    accountId: process.env.NETSUITE_ACCOUNT_ID || 'your_account_id',
    consumerKey: process.env.NETSUITE_CONSUMER_KEY || 'your_consumer_key',
    consumerSecret: process.env.NETSUITE_CONSUMER_SECRET || 'your_consumer_secret',
    tokenId: process.env.NETSUITE_TOKEN_ID || 'your_token_id',
    tokenSecret: process.env.NETSUITE_TOKEN_SECRET || 'your_token_secret'
  };

  const example = new AgentSystemExample(netsuiteConfig);
  
  try {
    await example.runAllExamples();
  } finally {
    await example.cleanup();
  }
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  runAgentSystemExample().catch(console.error);
}