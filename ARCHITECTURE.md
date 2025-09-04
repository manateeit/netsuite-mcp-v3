# NetSuite MCP v3 Architecture

## Overview

NetSuite MCP v3 is a comprehensive Model Context Protocol (MCP) server that enables natural language querying of NetSuite data. The system combines traditional SuiteQL/REST API access with advanced natural language processing capabilities.

## Core Architecture

### 1. NLP Pipeline Components

```
User Query → Intent Classifier → Entity Extractor → Query Generator → Response Formatter
                     ↓                ↓               ↓               ↓
               Intent Type     NetSuite Entities  SuiteQL Query  Natural Language
               (query/count)   (customers, etc.)  (SELECT ...)   Response
```

#### Intent Classifier (`src/nlp/intent-classifier.ts`)
- **Purpose**: Recognizes user intents from natural language
- **Capabilities**: 
  - Pattern-based classification
  - Confidence scoring
  - Intent types: QUERY, COUNT, SEARCH, CREATE, UPDATE, DELETE, HELP, SCHEMA, GREETING
  - Training data integration

#### Entity Extractor (`src/nlp/entity-extractor.ts`) 
- **Purpose**: Extracts NetSuite-specific entities from text
- **Capabilities**:
  - Record type recognition (customer, invoice, item, etc.)
  - Field name mapping and normalization
  - Date/time extraction and parsing
  - Numeric value extraction
  - Operator recognition (equals, greater than, like, etc.)
  - Context-aware resolution

#### Query Generator (`src/nlp/query-generator.ts`)
- **Purpose**: Converts natural language to SuiteQL queries
- **Capabilities**:
  - Template-based query generation
  - Dynamic field and table mapping
  - Complex condition building
  - Aggregation query support
  - Query validation and optimization warnings

#### Response Formatter (`src/nlp/response-formatter.ts`)
- **Purpose**: Formats query results into natural language
- **Capabilities**:
  - Intent-specific response templates
  - Tabular data formatting
  - Error message formatting
  - Help and suggestion generation
  - Markdown-formatted responses

### 2. NetSuite Integration Layer

#### SuiteQL Client (`src/suiteql-client.ts`)
- Direct SuiteQL query execution
- Schema discovery capabilities
- Custom record type support
- Token-Based Authentication (TBA)

#### REST API Client (`src/rest-api-client.ts`)
- Standard NetSuite record operations
- Search functionality with complex filtering
- Metadata retrieval
- Record CRUD operations

### 3. Agent System (`src/agents/`)

#### Multi-Agent Architecture
```
Orchestrator Agent
├── Query Agent (Data retrieval operations)
├── Schema Agent (Schema discovery and field mapping)
├── Validation Agent (Query safety and optimization)
└── Message Bus (Inter-agent communication)
```

#### Base Agent (`src/agents/base-agent.ts`)
- Common agent functionality
- Message handling interface
- State management
- Error handling patterns

#### Specialized Agents
- **Query Agent**: Handles all data retrieval operations
- **Schema Agent**: Manages schema discovery and field mapping
- **Validation Agent**: Ensures query safety and provides optimization suggestions
- **Orchestrator Agent**: Coordinates multi-agent workflows

### 4. Supporting Infrastructure

#### Text Preprocessor (`src/utils/text-preprocessor.ts`)
- Text normalization and cleaning
- Tokenization and keyword extraction
- Synonym expansion for NetSuite terms
- Date/number extraction and normalization
- Similarity calculation utilities

#### Conversation Context (`src/context/conversation-context.ts`)
- Session management
- Entity reference resolution
- Query history tracking
- Pronoun and context resolution

#### Training Data (`src/nlp/training/`)
- Comprehensive training examples
- Performance benchmarks
- Query patterns and templates
- Error scenarios for testing

## Data Flow

### 1. Natural Language Query Processing
```
1. User submits natural language query
2. Text preprocessing (normalization, cleaning)
3. Intent classification with confidence scoring
4. Entity extraction and normalization
5. Context resolution (if applicable)
6. Query generation using templates
7. Query validation and optimization
8. Execution via SuiteQL or REST API
9. Result formatting to natural language
10. Response delivery with suggestions
```

### 2. Direct SuiteQL/REST Access
```
1. User submits direct SuiteQL query or REST parameters
2. Query validation and sanitization
3. Authentication and authorization
4. NetSuite API execution
5. Result processing and formatting
6. Response delivery with metadata
```

## Key Features

### Natural Language Processing
- **Intent Recognition**: 11+ intent types with confidence scoring
- **Entity Extraction**: 15+ entity types with NetSuite-specific knowledge
- **Context Awareness**: Conversation context with pronoun resolution
- **Ambiguity Handling**: Comprehensive error handling for unclear queries
- **Query Optimization**: Automatic suggestions for better performance

### NetSuite Integration
- **Schema Discovery**: Automatic discovery of tables, fields, and custom records
- **Authentication**: Secure TBA implementation
- **API Coverage**: Both SuiteQL and REST API support
- **Record Types**: Support for all standard and custom NetSuite records
- **Pagination**: Built-in pagination for large result sets

### Security & Safety
- **Input Validation**: SQL injection prevention
- **Query Sanitization**: All inputs are sanitized
- **Authentication**: Token-based secure authentication
- **Rate Limiting**: Respects NetSuite API limits
- **Error Handling**: No sensitive information in error messages

### Performance & Scalability
- **Caching**: Schema and metadata caching
- **Parallel Processing**: Concurrent entity extraction and classification
- **Query Optimization**: Automatic performance suggestions
- **Resource Management**: Efficient memory and connection handling

## Configuration

### Environment Variables
```bash
NETSUITE_ACCOUNT_ID=your_account_id
NETSUITE_CONSUMER_KEY=your_consumer_key
NETSUITE_CONSUMER_SECRET=your_consumer_secret
NETSUITE_TOKEN_ID=your_token_id
NETSUITE_TOKEN_SECRET=your_token_secret
LOG_LEVEL=info
NODE_ENV=development
```

### NLP Pipeline Configuration
```typescript
{
  intentThreshold: 0.6,      // Minimum confidence for intent classification
  entityThreshold: 0.5,      // Minimum confidence for entity extraction
  enableContextAwareness: true,  // Enable conversation context
  debugMode: false,          // Enable debug logging
  maxQueryLength: 500        // Maximum query length
}
```

## Usage Examples

### Natural Language Queries
```
"Show all active customers"
"Count invoices from last month" 
"Find items with low stock"
"List top 10 sales orders by amount"
"Show customers with outstanding balances over $1000"
```

### Direct SuiteQL
```sql
SELECT * FROM customer WHERE status = 'CUSTOMER-Active'
SELECT COUNT(*) FROM invoice WHERE trandate >= CURRENT_DATE - 30
SELECT itemid, quantityavailable FROM item WHERE quantityavailable < 10
```

## Testing Strategy

### Unit Tests
- Individual component testing
- Mock NetSuite API responses
- Pattern matching validation
- Error scenario coverage

### Integration Tests
- End-to-end NLP pipeline testing
- NetSuite API integration testing
- Multi-agent workflow testing
- Performance benchmarking

### Test Coverage
- Intent classification accuracy
- Entity extraction precision
- Query generation correctness
- Error handling robustness

## Deployment

### Development
```bash
npm run dev:nlp          # Start NLP-enabled server
npm run dev              # Start basic SuiteQL server
```

### Production
```bash
npm run build            # Compile TypeScript
npm run start:nlp        # Start production NLP server
```

### MCP Client Configuration
```json
{
  "mcpServers": {
    "netsuite-nlp": {
      "command": "npx",
      "args": ["tsx", "src/nlp-server.ts"],
      "cwd": "/path/to/netsuite-mcp-v3"
    }
  }
}
```

## Performance Metrics

- **Query Processing**: < 200ms for simple queries
- **Intent Classification**: > 85% accuracy on training data
- **Entity Extraction**: > 80% precision on NetSuite entities
- **Query Generation**: > 90% syntactically correct SuiteQL
- **Memory Usage**: < 100MB baseline, scales with query complexity

## Future Enhancements

1. **Machine Learning**: Replace pattern-based NLP with trained models
2. **Query Caching**: Intelligent query result caching
3. **Real-time Updates**: WebSocket support for real-time data
4. **Advanced Analytics**: Built-in dashboard and reporting capabilities
5. **Multi-language**: Support for non-English queries
6. **Voice Interface**: Voice-to-query capabilities
7. **Visual Query Builder**: GUI for complex query construction