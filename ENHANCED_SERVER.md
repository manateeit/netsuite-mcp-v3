# Enhanced NetSuite MCP Server v3.0

A production-ready NetSuite MCP (Model Context Protocol) server with multi-transport support, intelligent agents, and natural language processing capabilities.

## 🚀 Features

### Multi-Transport Architecture
- **stdio**: Original MCP protocol over stdio (Claude Desktop compatible)
- **HTTP**: RESTful API with comprehensive endpoints
- **WebSocket**: Real-time bidirectional communication
- **Multi**: Run all transports simultaneously

### Intelligent Agent System
- **Query Agent**: Executes SuiteQL and REST API queries with optimization
- **Schema Agent**: Discovers and describes NetSuite record schemas
- **Validation Agent**: Validates queries and data before execution  
- **Orchestrator Agent**: Coordinates complex multi-step workflows

### Natural Language Processing
- **Intent Classification**: Understands user intent from natural language
- **Entity Extraction**: Identifies NetSuite records, fields, and values
- **Query Generation**: Converts natural language to SuiteQL
- **Response Formatting**: Provides human-readable responses

### Production Features
- **Database Persistence**: PostgreSQL support for conversations and metadata
- **Health Monitoring**: Comprehensive health checks and metrics
- **Rate Limiting**: Configurable rate limits per endpoint
- **Authentication**: JWT and API key authentication
- **Logging**: Structured logging with Winston
- **Error Handling**: Graceful error handling and recovery
- **Caching**: Intelligent caching for performance

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Enhanced MCP Server                      │
├─────────────────────────────────────────────────────────────┤
│  Transport Layer                                            │
│  ┌─────────────┬─────────────┬─────────────────────────────┐│
│  │    stdio    │    HTTP     │        WebSocket            ││
│  │    (MCP)    │   (REST)    │       (Real-time)          ││
│  └─────────────┴─────────────┴─────────────────────────────┘│
├─────────────────────────────────────────────────────────────┤
│  Service Layer                                              │
│  ┌─────────────────────────┬─────────────────────────────────┐│
│  │  ConversationService    │       Agent Registry           ││
│  │  - Message processing   │       - Query Agent            ││
│  │  - Context management   │       - Schema Agent           ││
│  │  │  - History & state   │       - Validation Agent       ││
│  └─────────────────────────┴─────────────────────────────────┘│
├─────────────────────────────────────────────────────────────┤
│  Intelligence Layer                                         │
│  ┌─────────────────────────┬─────────────────────────────────┐│
│  │     NLP Pipeline        │       Message Bus              ││
│  │  - Intent classification │       - Agent coordination     ││
│  │  - Entity extraction    │       - Event routing          ││
│  │  - Query generation     │       - State synchronization  ││
│  └─────────────────────────┴─────────────────────────────────┘│
├─────────────────────────────────────────────────────────────┤
│  Persistence Layer                                          │
│  ┌─────────────────────────┬─────────────────────────────────┐│
│  │      Database           │         Cache                  ││
│  │  - Conversations        │       - Query results          ││
│  │  - Messages             │       - Schema metadata        ││
│  │  - User context         │       - Session data           ││
│  └─────────────────────────┴─────────────────────────────────┘│
├─────────────────────────────────────────────────────────────┤
│  NetSuite Integration                                       │
│  ┌─────────────────────────┬─────────────────────────────────┐│
│  │    SuiteQL Client       │      REST API Client           ││
│  │  - Query execution      │       - Record operations      ││
│  │  - Schema discovery     │       - File operations        ││
│  │  - Performance tuning   │       - Authentication         ││
│  └─────────────────────────┴─────────────────────────────────┘│
└─────────────────────────────────────────────────────────────┘
```

## 🚀 Quick Start

### 1. Installation

```bash
# Clone and install
git clone <repository>
cd netsuite-mcp-v3
npm install
```

### 2. Configuration

```bash
# Copy environment template
cp .env.example .env

# Configure NetSuite credentials
NETSUITE_ACCOUNT_ID=your_account_id
NETSUITE_CONSUMER_KEY=your_consumer_key
NETSUITE_CONSUMER_SECRET=your_consumer_secret
NETSUITE_TOKEN_ID=your_token_id
NETSUITE_TOKEN_SECRET=your_token_secret

# Optional: Database for persistence
DATABASE_URL=postgresql://user:pass@host:5432/dbname

# Optional: Logging configuration
LOG_LEVEL=info
NODE_ENV=production
```

### 3. Build and Start

```bash
# Build TypeScript
npm run build

# Start with different transports
npm run start:stdio     # MCP stdio (Claude Desktop)
npm run start:http      # HTTP API on port 3000
npm run start:websocket # WebSocket on port 3001
npm run start:multi     # All transports simultaneously

# Development mode (with hot reload)
npm run dev             # Default stdio
npm run dev:http        # HTTP development
npm run dev:multi       # Multi-transport development
```

## 📡 Transport Usage

### stdio Transport (MCP)

For Claude Desktop integration:

```json
{
  "mcpServers": {
    "netsuite": {
      "command": "node",
      "args": ["/path/to/dist/main.js", "--transport", "stdio"],
      "env": {
        "NETSUITE_ACCOUNT_ID": "your_account",
        "NETSUITE_CONSUMER_KEY": "your_key",
        "NETSUITE_CONSUMER_SECRET": "your_secret",
        "NETSUITE_TOKEN_ID": "your_token_id",
        "NETSUITE_TOKEN_SECRET": "your_token_secret"
      }
    }
  }
}
```

### HTTP Transport (REST API)

```bash
# Start HTTP server
npm run start:http

# Query natural language endpoint
curl -X POST http://localhost:3000/api/conversations/process \
  -H "Content-Type: application/json" \
  -d '{
    "message": "Show me all customers created this month",
    "conversationId": "optional-uuid"
  }'

# Health check
curl http://localhost:3000/health

# Get agent information
curl http://localhost:3000/api/agents
```

### WebSocket Transport

```javascript
// Connect to WebSocket server
const socket = io('http://localhost:3001');

// Send natural language query
socket.emit('message', {
  conversationId: 'uuid-here',
  message: 'Find all open sales orders'
});

// Listen for responses
socket.on('response', (data) => {
  console.log('Agent Response:', data);
});

// Listen for processing status
socket.on('processing', (status) => {
  console.log('Status:', status);
});
```

### Multi Transport

Start all transports simultaneously:

```bash
npm run start:multi
```

This starts:
- stdio on standard input/output
- HTTP API on port 3000  
- WebSocket on port 3001

## 🔧 API Reference

### REST API Endpoints

#### Conversations
- `POST /api/conversations/process` - Process natural language message
- `GET /api/conversations/:id/history` - Get conversation history
- `GET /api/conversations/user/:userId` - Get user conversations
- `DELETE /api/conversations/:id` - Delete conversation

#### Agents  
- `GET /api/agents` - List all agents
- `GET /api/agents/:id` - Get agent details
- `POST /api/agents/:id/execute` - Execute agent directly

#### NLP
- `POST /api/nlp/process` - Process text through NLP pipeline
- `GET /api/nlp/statistics` - Get NLP pipeline statistics

#### Schema Discovery
- `GET /api/schema/discover` - Discover available record types
- `GET /api/schema/describe/:recordType` - Get record schema

#### System
- `GET /health` - System health check
- `GET /status` - Service status
- `GET /metrics` - Performance metrics

### WebSocket Events

#### Client → Server
- `message` - Send natural language message
- `join_conversation` - Join specific conversation  
- `leave_conversation` - Leave conversation
- `get_history` - Request conversation history

#### Server → Client
- `response` - Agent response to message
- `processing` - Processing status updates
- `error` - Error notifications
- `conversation_updated` - Conversation state changes

## 🤖 Agent System

### Query Agent
Executes SuiteQL and REST API queries with intelligent optimization.

```typescript
// Direct agent execution
const queryAgent = agentRegistry.getAgent('query_agent');
const result = await queryAgent.execute({
  query: "SELECT id, entityid, companyname FROM customer WHERE datecreated >= '2024-01-01'",
  options: { limit: 100, cache: true }
});
```

### Schema Agent  
Discovers and describes NetSuite record schemas.

```typescript
// Schema discovery
const schemaAgent = agentRegistry.getAgent('schema_agent');
const schema = await schemaAgent.execute({
  operation: 'describe',
  recordType: 'customer',
  includeCustomFields: true
});
```

### Validation Agent
Validates queries and data before execution.

```typescript  
// Query validation
const validationAgent = agentRegistry.getAgent('validation_agent');
const validation = await validationAgent.execute({
  query: "SELECT * FROM customer",
  checkSyntax: true,
  checkPermissions: true,
  checkPerformance: true
});
```

### Orchestrator Agent
Coordinates complex multi-step workflows.

```typescript
// Complex workflow orchestration
const orchestrator = agentRegistry.getAgent('orchestrator_agent');
const result = await orchestrator.execute({
  query: "Show me sales performance for Q4 with customer details and territory breakdown",
  workflow: 'sales_analysis'
});
```

## 🧠 Natural Language Processing

### Intent Classification
Automatically classifies user intent:
- `QUERY` - Data retrieval requests
- `COUNT` - Counting/aggregation requests  
- `SEARCH` - Text-based search requests
- `SCHEMA` - Schema information requests
- `HELP` - Help and assistance requests

### Entity Extraction
Identifies NetSuite entities from text:
- **Record Types**: customer, item, salesorder, etc.
- **Field Names**: entityid, companyname, email, etc.
- **Field Values**: specific values and conditions
- **Date Ranges**: this month, last quarter, 2024, etc.
- **Numbers**: quantities, amounts, IDs

### Query Generation
Converts natural language to SuiteQL:

```
Input: "Show me all customers created this month"
Output: SELECT id, entityid, companyname FROM customer 
        WHERE datecreated >= '2024-11-01'
```

## 🏥 Health Monitoring

### Health Check Endpoint
```bash
curl http://localhost:3000/health
```

Response:
```json
{
  "status": "healthy",
  "components": {
    "database": {
      "status": "healthy",
      "connectionCount": 5,
      "lastQuery": "2024-11-24T10:30:00Z"
    },
    "agents": {
      "registered": 4,
      "active": 4
    },
    "nlp": {
      "status": "healthy",
      "statistics": {...}
    },
    "websocket": {
      "activeConnections": 12,
      "status": "healthy"
    }
  },
  "timestamp": "2024-11-24T10:30:15Z"
}
```

### Metrics Endpoint
```bash
curl http://localhost:3000/metrics
```

Provides detailed performance metrics for monitoring and alerting.

## 🔒 Security

### Authentication
- JWT token authentication for HTTP endpoints
- API key authentication for programmatic access
- User-based conversation isolation

### Rate Limiting
- Configurable rate limits per endpoint
- User-based and IP-based limiting
- Burst protection with token bucket algorithm

### Input Validation
- SQL injection protection
- Query complexity analysis
- Payload size limits
- Schema validation with Zod

### Error Handling
- No sensitive information in error responses
- Detailed logging for debugging
- Graceful degradation on failures

## 📊 Performance

### Caching Strategy
- Query result caching with TTL
- Schema metadata caching
- Session state caching
- Configurable cache backends (Redis, in-memory)

### Connection Pooling
- Database connection pooling
- NetSuite API connection reuse
- WebSocket connection management
- Resource cleanup on shutdown

### Optimization Features
- Query performance analysis
- Automatic query optimization
- Parallel processing for complex requests
- Background processing for long-running tasks

## 🔧 Development

### Project Structure
```
src/
├── server/              # Server implementations
│   ├── enhanced-mcp-server.ts  # Main multi-transport server
│   ├── http-server.ts          # HTTP/Express server
│   └── middleware/             # Custom middleware
├── services/            # Business logic services  
│   └── conversation.service.ts # Conversation management
├── agents/              # Intelligent agents
│   ├── base-agent.ts           # Base agent class
│   ├── query-agent.ts          # Query execution
│   ├── schema-agent.ts         # Schema discovery
│   ├── validation-agent.ts     # Query validation
│   └── orchestrator-agent.ts   # Workflow coordination
├── nlp/                 # Natural language processing
│   ├── nlp-pipeline.ts         # Main NLP orchestrator
│   ├── intent-classifier.ts    # Intent classification
│   ├── entity-extractor.ts     # Entity extraction
│   └── query-generator.ts      # Query generation
├── persistence/         # Database layer
│   └── database.ts             # PostgreSQL integration
├── websocket/          # WebSocket handling
│   ├── websocket-handler.ts   # WebSocket server
│   ├── connection-manager.ts  # Connection management
│   └── message-router.ts      # Message routing
├── api/                # REST API
│   ├── routes/               # Express routes
│   ├── controllers/          # Request handlers
│   └── validators/           # Input validation
└── main.ts             # Application entry point
```

### Development Scripts
```bash
# Development with hot reload
npm run dev              # stdio transport
npm run dev:http         # HTTP transport  
npm run dev:websocket    # WebSocket transport
npm run dev:multi        # All transports

# Testing
npm run test             # Full test suite
npm run test:unit        # Unit tests only
npm run test:nlp         # NLP tests only
npm run test:agents      # Agent tests only
npm run test:integration # Integration tests
npm run test:health      # Health check test

# Code quality
npm run lint             # ESLint
npm run typecheck        # TypeScript checking
npm run clean            # Clean build artifacts
npm run reset            # Clean and rebuild
```

### Configuration Files
- `tsconfig.json` - TypeScript configuration
- `jest.config.js` - Testing configuration  
- `.env.example` - Environment variables template
- `config/default.json` - Default configuration
- `docker/` - Docker configuration files

## 🚀 Deployment

### Docker Deployment
```bash
# Build Docker image
docker build -t netsuite-mcp-server .

# Run with environment variables
docker run -d \
  --name netsuite-mcp \
  -p 3000:3000 \
  -p 3001:3001 \
  -e NETSUITE_ACCOUNT_ID=your_account \
  -e NETSUITE_CONSUMER_KEY=your_key \
  -e NETSUITE_CONSUMER_SECRET=your_secret \
  -e NETSUITE_TOKEN_ID=your_token_id \
  -e NETSUITE_TOKEN_SECRET=your_token_secret \
  -e DATABASE_URL=postgresql://... \
  netsuite-mcp-server --transport multi
```

### Production Environment
```bash
# Set production environment
export NODE_ENV=production

# Start with all transports and database
npm run start:enhanced
```

### Monitoring Setup
- Health check endpoint: `/health`
- Metrics endpoint: `/metrics`  
- Structured logs with correlation IDs
- Error tracking and alerting integration

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes with tests
4. Run the test suite
5. Submit a pull request

## 📝 License

MIT License - see LICENSE file for details.

## 🆘 Support

- Create issues for bugs and feature requests
- Check the documentation for common questions
- Review the health check endpoint for system status
- Enable debug logging for troubleshooting

---

**Enhanced NetSuite MCP Server v3.0** - Production-ready NetSuite integration with intelligent agents and natural language processing.