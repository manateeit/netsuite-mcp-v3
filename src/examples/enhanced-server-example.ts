/**
 * Enhanced NetSuite MCP Server Example
 * 
 * Demonstrates the enhanced server's capabilities including:
 * - Multi-transport initialization
 * - Agent system usage
 * - NLP processing
 * - Conversation management
 */

import { EnhancedMCPServer } from '../server/enhanced-mcp-server.js';
import { ConversationService } from '../services/conversation.service.js';
import { logger } from '../utils/logger.js';

async function demonstrateEnhancedServer(): Promise<void> {
  console.log('🚀 Enhanced NetSuite MCP Server Demonstration\n');

  try {
    // 1. Create server with multi-transport configuration
    console.log('1️⃣ Creating Enhanced MCP Server with multi-transport support...');
    const server = new EnhancedMCPServer({
      transport: { type: 'http', port: 3000, host: 'localhost' },
      additionalTransports: [
        { type: 'websocket', port: 3001, host: 'localhost' }
      ],
      nlp: {
        intentThreshold: 0.6,
        entityThreshold: 0.5,
        enableContextAwareness: true,
        debugMode: true
      },
      agents: {
        enabled: true,
        maxConcurrentTasks: 5
      },
      enableLogging: true,
      enableCors: true,
      enableCompression: true
    });

    // 2. Initialize server components
    console.log('2️⃣ Initializing server components...');
    await server.initialize();
    console.log('✅ Server initialized successfully');

    // 3. Start server
    console.log('3️⃣ Starting server...');
    await server.start();
    console.log('✅ Server started successfully');

    // 4. Demonstrate server capabilities
    await demonstrateCapabilities(server);

    // 5. Health check
    console.log('5️⃣ Running health check...');
    const health = await server.getHealthStatus();
    console.log('Health Status:', JSON.stringify(health, null, 2));

    // 6. Get server statistics
    console.log('6️⃣ Getting server statistics...');
    const stats = server.getStatistics();
    console.log('Statistics:', JSON.stringify(stats, null, 2));

    // 7. Graceful shutdown after demonstration
    console.log('\n7️⃣ Shutting down server...');
    setTimeout(async () => {
      await server.stop();
      console.log('✅ Server stopped gracefully');
      process.exit(0);
    }, 30000); // Run for 30 seconds

    console.log('\n🎉 Server is running! Try these endpoints:');
    console.log('   HTTP API: http://localhost:3000/health');
    console.log('   WebSocket: ws://localhost:3001');
    console.log('   Health: http://localhost:3000/health');
    console.log('   Status: http://localhost:3000/status');
    console.log('   Agents: http://localhost:3000/api/agents');
    console.log('\n   Will automatically shutdown in 30 seconds...\n');

  } catch (error) {
    logger.error('Demo failed', { error: error instanceof Error ? error.message : 'Unknown error' });
    console.error('❌ Demo failed:', error);
    process.exit(1);
  }
}

async function demonstrateCapabilities(server: EnhancedMCPServer): Promise<void> {
  console.log('\n4️⃣ Demonstrating server capabilities...');

  try {
    // Simulate conversation service usage
    console.log('   💬 Testing conversation capabilities...');
    
    // Note: In a real implementation, we would access the conversation service
    // through the server's internal components. For this demo, we're showing
    // the conceptual usage.
    
    console.log('   📝 Example natural language queries that the server can handle:');
    console.log('      - "Show me all customers created this month"');
    console.log('      - "Find sales orders with amount greater than $10,000"');
    console.log('      - "What fields are available for the item record?"');
    console.log('      - "Count how many active employees we have"');
    
    console.log('   🤖 Agent system capabilities:');
    console.log('      - Query Agent: Executes optimized SuiteQL queries');
    console.log('      - Schema Agent: Discovers NetSuite record schemas');
    console.log('      - Validation Agent: Validates queries before execution');
    console.log('      - Orchestrator Agent: Coordinates complex workflows');
    
    console.log('   🧠 NLP pipeline features:');
    console.log('      - Intent classification (QUERY, COUNT, SEARCH, HELP, etc.)');
    console.log('      - Entity extraction (records, fields, values, dates)');
    console.log('      - Query generation from natural language');
    console.log('      - Context-aware conversation management');
    
    console.log('   ✅ All capabilities demonstrated');
    
  } catch (error) {
    logger.warn('Capability demonstration failed', { error: error instanceof Error ? error.message : 'Unknown error' });
    console.log('   ⚠️  Some capabilities could not be demonstrated (this is normal in a demo environment)');
  }
}

async function demonstrateHTTPEndpoints(): Promise<void> {
  console.log('\n📡 You can test these HTTP endpoints:');
  
  const endpoints = [
    {
      method: 'GET',
      path: '/health',
      description: 'System health check',
      example: 'curl http://localhost:3000/health'
    },
    {
      method: 'GET', 
      path: '/status',
      description: 'Service status information',
      example: 'curl http://localhost:3000/status'
    },
    {
      method: 'GET',
      path: '/metrics',
      description: 'Performance metrics',
      example: 'curl http://localhost:3000/metrics'
    },
    {
      method: 'GET',
      path: '/api/agents',
      description: 'List all available agents',
      example: 'curl http://localhost:3000/api/agents'
    },
    {
      method: 'POST',
      path: '/api/conversations/process',
      description: 'Process natural language message',
      example: `curl -X POST http://localhost:3000/api/conversations/process \\
  -H "Content-Type: application/json" \\
  -d '{"message": "Show me all customers"}'`
    }
  ];

  endpoints.forEach(endpoint => {
    console.log(`   ${endpoint.method} ${endpoint.path}`);
    console.log(`   ${endpoint.description}`);
    console.log(`   Example: ${endpoint.example}\n`);
  });
}

async function demonstrateWebSocket(): Promise<void> {
  console.log('🔌 WebSocket Connection Example:');
  console.log(`
// JavaScript client example
const socket = io('http://localhost:3001');

// Send a natural language query
socket.emit('message', {
  conversationId: 'demo-conversation',
  message: 'Show me all customers created this month'
});

// Listen for responses
socket.on('response', (data) => {
  console.log('Server Response:', data);
});

socket.on('processing', (status) => {
  console.log('Processing Status:', status);
});
`);
}

// Run the demonstration
if (import.meta.url === `file://${process.argv[1]}`) {
  demonstrateEnhancedServer();
}

export { demonstrateEnhancedServer };