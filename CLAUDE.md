# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

NetSuite MCP Server v3 - A comprehensive MCP (Model Context Protocol) server that provides both SuiteQL queries and REST API access to NetSuite using OAuth 1.0a authentication.

## Architecture

### Core Components

**src/netsuite-local-server.ts** - Main MCP server using FastMCP framework
- Registers 10 MCP tools for NetSuite interaction
- Handles environment validation and client initialization
- Provides stdio transport for MCP client connections

**src/suiteql-client.ts** - SuiteQL client class
- OAuth 1.0a authentication with request signing
- SuiteQL query execution with pagination support
- Custom record type and field discovery
- Connection testing functionality

**src/rest-api-client.ts** - REST API client class
- Full CRUD operations for standard NetSuite records
- Advanced search functionality with filtering and expansion
- Metadata discovery for record types
- Alternative SuiteQL execution via REST endpoint

### Available MCP Tools

#### SuiteQL Tools
- `test_connection` - Test NetSuite connectivity
- `discover_schema` - Discover available tables and custom record types
- `execute_suiteql_query` - Execute SuiteQL queries with pagination
- `execute_suiteql_rest` - Execute SuiteQL via REST API (alternative method)
- `get_custom_record_types` - List all custom record types
- `get_custom_fields` - Get fields for specific custom record types
- `build_query` - Helper to construct SuiteQL queries with proper syntax

#### REST API Tools
- `search_records` - Search standard records (invoice, customer, salesorder, etc.)
- `get_record` - Get specific record by ID with full details
- `get_record_metadata` - Get metadata (fields, relationships) for record types

### Authentication & Configuration

Uses OAuth 1.0a with Token-Based Authentication (TBA):
- Account ID, Consumer Key/Secret, and Token ID/Secret required
- Automatic request signing with HMAC-SHA256
- Realm-based authorization for NetSuite accounts

## Common Commands

### Development
```bash
npm run build       # Compile TypeScript to dist/
npm run dev         # Development with tsx watch
npm run lint        # Run ESLint on src/
npm run typecheck   # TypeScript type checking without compilation
```

### Testing & Production
```bash
npm test           # Build and run health check
npm run test:unit  # Run Jest unit tests (if any)
npm start          # Run compiled server from dist/
./test-netsuite-local.sh  # Integration test script
```

### MCP Client Setup

The server runs on stdio transport. Configure your MCP client with:
- Command: `node`
- Args: `["/path/to/dist/netsuite-local-server.js"]`
- Environment variables: All 5 NetSuite credentials (see .env.example)

## Development Patterns

### Error Handling
- All tools return consistent JSON responses with `success` boolean
- Axios errors are parsed for NetSuite-specific error messages
- Environment validation on startup prevents runtime auth failures
- Comprehensive logging for debugging API interactions

### Data Access Patterns
- **SuiteQL Client**: Best for complex queries, custom records, and schema discovery
- **REST Client**: Optimal for standard record CRUD operations and metadata
- Both clients share OAuth configuration and request signing logic
- Pagination handled through API parameters, not SQL LIMIT clauses

### Testing Strategy
- Unit tests configured with Jest and ts-jest
- Integration testing via shell script that exercises real API calls
- Health check validates both SuiteQL and REST endpoints

## Key Implementation Details

### OAuth 1.0a Implementation
- Custom request signing with crypto HMAC-SHA256
- Realm parameter required for NetSuite API access
- Base64 encoding for signature generation
- Authorization header format specific to NetSuite requirements

### Type Safety
- Zod schemas for MCP tool parameter validation
- TypeScript interfaces for all API responses
- Generic typing for REST API operations
- Strict TypeScript configuration with all safety options enabled

### NetSuite API Specifics
- Account ID normalization (lowercase, underscore to hyphen)
- SuiteQL pagination via API parameters, not SQL syntax
- Different error response formats between SuiteQL and REST APIs
- Standard vs custom record access patterns

## Environment Variables

Required for all operations:
- `NETSUITE_ACCOUNT_ID` - Your NetSuite account identifier
- `NETSUITE_CONSUMER_KEY` - Integration consumer key
- `NETSUITE_CONSUMER_SECRET` - Integration consumer secret  
- `NETSUITE_TOKEN_ID` - Token-based auth token ID
- `NETSUITE_TOKEN_SECRET` - Token-based auth token secret