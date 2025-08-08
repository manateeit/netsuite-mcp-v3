# NetSuite SuiteQL MCP Server

A local MCP (Model Context Protocol) server for executing SuiteQL queries against NetSuite using OAuth 1.0a authentication.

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

- **test_connection** - Test the connection to NetSuite
- **discover_schema** - Discover available tables and custom record types
- **execute_suiteql_query** - Execute a SuiteQL query with pagination support
- **get_custom_record_types** - List all custom record types
- **get_custom_fields** - Get fields for a specific custom record type
- **build_query** - Helper to build SuiteQL queries with proper syntax

## Testing

Run the test script to verify your setup:
```bash
./test-netsuite-local.sh
```

## Example Queries

```sql
-- Get all customers
SELECT * FROM customer

-- Get specific customer fields with filtering
SELECT id, companyname, email 
FROM customer 
WHERE companyname LIKE '%Inc%'

-- Get sales orders
SELECT tranid, trandate, total 
FROM transaction 
WHERE type = 'SalesOrd'
```

## Project Structure

```
├── src/
│   ├── netsuite-local-server.ts  # Main MCP server
│   └── suiteql-client.ts         # NetSuite OAuth & API client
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