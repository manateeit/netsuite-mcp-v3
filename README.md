# NetSuite MCP Server - SuiteQL + REST API

A comprehensive MCP (Model Context Protocol) server for NetSuite that supports both SuiteQL queries and REST API access to standard records using OAuth 1.0a authentication.

## Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Create a `.env` file with your NetSuite credentials:
```env
NETSUITE_ACCOUNT_ID=your_account_id
NETSUITE_CONSUMER_KEY=your_consumer_key
NETSUITE_CONSUMER_SECRET=your_consumer_secret
NETSUITE_TOKEN_ID=your_token_id
NETSUITE_TOKEN_SECRET=your_token_secret
```

### 3. Build the Server
```bash
npm run build
```

### 4. Configure Your MCP Client

#### For Claude Desktop
Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "netsuite-suiteql": {
      "command": "node",
      "args": [
        "/Users/chrismckenna/development/AmericanSigncrafters/netsuite-mcp-v3/dist/netsuite-local-server.js"
      ],
      "env": {
        "NETSUITE_ACCOUNT_ID": "your_account_id",
        "NETSUITE_CONSUMER_KEY": "your_consumer_key",
        "NETSUITE_CONSUMER_SECRET": "your_consumer_secret",
        "NETSUITE_TOKEN_ID": "your_token_id",
        "NETSUITE_TOKEN_SECRET": "your_token_secret"
      }
    }
  }
}
```

#### For Warp.dev or Other MCP Clients
Use the same configuration format as above, adjusting for your client's config file location.

## Available Tools

### SuiteQL Tools
- **test_connection** - Test the connection to NetSuite
- **discover_schema** - Discover available tables and custom record types
- **execute_suiteql_query** - Execute a SuiteQL query with pagination support
- **execute_suiteql_rest** - Execute SuiteQL via REST API (alternative method)
- **get_custom_record_types** - List all custom record types
- **get_custom_fields** - Get fields for a specific custom record type
- **build_query** - Helper to build SuiteQL queries with proper syntax

### REST API Tools (for Standard Records)
- **search_records** - Search standard NetSuite records (invoice, customer, salesorder, etc.)
- **get_record** - Get a specific record by ID with full details
- **get_record_metadata** - Get metadata (fields, relationships) for a record type

## Testing

Run the test script to verify your setup:
```bash
./test-netsuite-local.sh
```

## Example Usage

### SuiteQL Queries
```sql
-- Get all customers
SELECT * FROM customer

-- Get specific customer fields with filtering
SELECT id, companyname, email 
FROM customer 
WHERE companyname LIKE '%Inc%'

-- Get sales orders (custom records)
SELECT tranid, trandate, total 
FROM transaction 
WHERE type = 'SalesOrd'
```

### REST API Searches
```javascript
// Search for invoices in August 2025
search_records({
  recordType: "invoice",
  query: "trandate >= 2025-08-01 AND trandate <= 2025-08-31",
  fields: ["tranid", "trandate", "total", "entity"],
  orderBy: "trandate DESC"
})

// Get a specific invoice by ID
get_record({
  recordType: "invoice",
  id: "12345",
  expand: ["entity", "items"]
})

// Search for customers
search_records({
  recordType: "customer",
  query: "companyname LIKE '%Inc%'",
  fields: ["companyname", "email", "phone"]
})
```

## Project Structure

```
├── src/
│   ├── netsuite-local-server.ts  # Main MCP server
│   ├── suiteql-client.ts         # NetSuite SuiteQL client
│   └── rest-api-client.ts        # NetSuite REST API client
├── dist/                          # Compiled JavaScript
├── netsuite-claude-config.json   # Example config for MCP clients
├── test-netsuite-local.sh        # Test script
└── .env                           # Your NetSuite credentials
```

## Development

- `npm run build` - Compile TypeScript
- `npm run dev` - Development mode with watch
- `npm run lint` - Run ESLint
- `npm run typecheck` - Type checking