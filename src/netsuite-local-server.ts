#!/usr/bin/env node

import { FastMCP } from 'fastmcp';
import { z } from 'zod';
import dotenv from 'dotenv';
import { SuiteQLClient } from './suiteql-client.js';
import { NetSuiteRestClient } from './rest-api-client.js';

// Load environment variables
dotenv.config();

// Validate required environment variables
const requiredEnvVars = [
  'NETSUITE_ACCOUNT_ID',
  'NETSUITE_CONSUMER_KEY',
  'NETSUITE_CONSUMER_SECRET',
  'NETSUITE_TOKEN_ID',
  'NETSUITE_TOKEN_SECRET',
];

const missingEnvVars = requiredEnvVars.filter(varName => !process.env[varName]);
if (missingEnvVars.length > 0) {
  console.error('ERROR: Missing required environment variables:');
  missingEnvVars.forEach(varName => {
    console.error(`  - ${varName}`);
  });
  console.error('\nPlease set these in your .env file or environment');
  process.exit(1);
}

// Initialize NetSuite clients
const netsuiteClient = new SuiteQLClient({
  accountId: process.env.NETSUITE_ACCOUNT_ID!,
  consumerKey: process.env.NETSUITE_CONSUMER_KEY!,
  consumerSecret: process.env.NETSUITE_CONSUMER_SECRET!,
  tokenId: process.env.NETSUITE_TOKEN_ID!,
  tokenSecret: process.env.NETSUITE_TOKEN_SECRET!,
});

const restClient = new NetSuiteRestClient({
  accountId: process.env.NETSUITE_ACCOUNT_ID!,
  consumerKey: process.env.NETSUITE_CONSUMER_KEY!,
  consumerSecret: process.env.NETSUITE_CONSUMER_SECRET!,
  tokenId: process.env.NETSUITE_TOKEN_ID!,
  tokenSecret: process.env.NETSUITE_TOKEN_SECRET!,
});

// Create FastMCP server instance
const server = new FastMCP({
  name: 'netsuite-suiteql-mcp',
  version: '1.0.0',
});

// Tool: Execute SuiteQL Query
server.addTool({
  name: 'execute_suiteql_query',
  description: 'Execute a SuiteQL query against NetSuite. Returns results with pagination support.',
  parameters: z.object({
    query: z.string().describe('The SuiteQL query to execute (e.g., "SELECT * FROM customer WHERE companyname LIKE \'%Inc%\'")'),
    limit: z.number().optional().describe('Maximum number of results to return (default: 100)'),
    offset: z.number().optional().describe('Number of results to skip for pagination (default: 0)'),
  }),
  execute: async (args) => {
    try {
      console.log(`Executing SuiteQL query: ${args.query.substring(0, 100)}...`);
      const response = await netsuiteClient.executeQuery(
        args.query,
        args.limit || 100,
        args.offset || 0
      );
      
      console.log(`Query returned ${response.items.length} results`);
      
      return JSON.stringify({
        success: true,
        data: response.items,
        count: response.items.length,
        hasMore: response.hasMore || false,
        totalResults: response.totalResults,
        offset: response.offset || 0,
      }, null, 2);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      console.error('Query execution failed:', errorMessage);
      return JSON.stringify({
        success: false,
        error: errorMessage,
      }, null, 2);
    }
  },
});

// Tool: Get Custom Record Types
server.addTool({
  name: 'get_custom_record_types',
  description: 'Get all custom record types in NetSuite. Useful for discovering available custom tables.',
  parameters: z.object({
    limit: z.number().optional().describe('Maximum number of record types to return (default: 100)'),
  }),
  execute: async (args) => {
    try {
      console.log('Fetching custom record types...');
      const recordTypes = await netsuiteClient.getCustomRecordTypes(args.limit || 100);
      
      console.log(`Found ${recordTypes.length} custom record types`);
      
      return JSON.stringify({
        success: true,
        data: recordTypes,
        count: recordTypes.length,
      }, null, 2);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      console.error('Failed to fetch custom record types:', errorMessage);
      return JSON.stringify({
        success: false,
        error: errorMessage,
      }, null, 2);
    }
  },
});

// Tool: Get Custom Fields
server.addTool({
  name: 'get_custom_fields',
  description: 'Get custom fields for a specific record type. Helps understand the schema of custom records.',
  parameters: z.object({
    scriptId: z.string().describe('The script ID of the custom record type (e.g., "customrecord_employee_data")'),
    limit: z.number().optional().describe('Maximum number of fields to return (default: 100)'),
  }),
  execute: async (args) => {
    try {
      console.log(`Fetching custom fields for ${args.scriptId}...`);
      const fields = await netsuiteClient.getCustomFields(args.scriptId, args.limit || 100);
      
      console.log(`Found ${fields.length} custom fields`);
      
      return JSON.stringify({
        success: true,
        data: fields,
        count: fields.length,
      }, null, 2);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      console.error('Failed to fetch custom fields:', errorMessage);
      return JSON.stringify({
        success: false,
        error: errorMessage,
      }, null, 2);
    }
  },
});

// Tool: Test Connection
server.addTool({
  name: 'test_connection',
  description: 'Test the connection to NetSuite by executing a simple query.',
  parameters: z.object({}),
  execute: async () => {
    try {
      console.log('Testing NetSuite connection...');
      const isConnected = await netsuiteClient.testConnection();
      
      if (isConnected) {
        console.log('Successfully connected to NetSuite');
        return JSON.stringify({
          success: true,
          message: 'Successfully connected to NetSuite',
          accountId: process.env.NETSUITE_ACCOUNT_ID,
        }, null, 2);
      } else {
        console.error('Connection test failed');
        return JSON.stringify({
          success: false,
          error: 'Failed to connect to NetSuite',
        }, null, 2);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      console.error('Connection test error:', errorMessage);
      return JSON.stringify({
        success: false,
        error: errorMessage,
      }, null, 2);
    }
  },
});

// Tool: Discover Schema
server.addTool({
  name: 'discover_schema',
  description: 'Discover available tables and their structure in NetSuite. Returns common tables and record types.',
  parameters: z.object({
    includeCustom: z.boolean().optional().describe('Include custom record types in the discovery (default: true)'),
  }),
  execute: async (args) => {
    try {
      console.log('Discovering NetSuite schema...');
      
      const schema: any = {
        standardTables: [],
        customRecordTypes: [],
      };
      
      // Common NetSuite tables
      schema.standardTables = [
        { name: 'customer', description: 'Customer records' },
        { name: 'vendor', description: 'Vendor records' },
        { name: 'employee', description: 'Employee records' },
        { name: 'item', description: 'Item/Product records' },
        { name: 'transaction', description: 'All transactions' },
        { name: 'invoice', description: 'Invoice transactions' },
        { name: 'salesorder', description: 'Sales order transactions' },
        { name: 'purchaseorder', description: 'Purchase order transactions' },
        { name: 'account', description: 'Chart of accounts' },
        { name: 'department', description: 'Department records' },
        { name: 'location', description: 'Location records' },
        { name: 'subsidiary', description: 'Subsidiary records' },
        { name: 'contact', description: 'Contact records' },
        { name: 'task', description: 'Task records' },
        { name: 'phonecall', description: 'Phone call records' },
        { name: 'calendarevent', description: 'Calendar event records' },
      ];
      
      // Get custom record types if requested
      if (args.includeCustom !== false) {
        try {
          const customTypes = await netsuiteClient.getCustomRecordTypes(50);
          schema.customRecordTypes = customTypes;
        } catch (error) {
          console.warn('Could not fetch custom record types:', error);
        }
      }
      
      console.log(`Discovered ${schema.standardTables.length} standard tables and ${schema.customRecordTypes.length} custom record types`);
      
      return JSON.stringify({
        success: true,
        data: schema,
        standardTablesCount: schema.standardTables.length,
        customRecordTypesCount: schema.customRecordTypes.length,
      }, null, 2);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      console.error('Schema discovery failed:', errorMessage);
      return JSON.stringify({
        success: false,
        error: errorMessage,
      }, null, 2);
    }
  },
});

// Tool: Query Builder Helper
server.addTool({
  name: 'build_query',
  description: 'Helper tool to build SuiteQL queries with proper syntax. Provides query templates and examples.',
  parameters: z.object({
    table: z.string().describe('The table name to query'),
    columns: z.array(z.string()).optional().describe('Specific columns to select (default: all)'),
    where: z.string().optional().describe('WHERE clause conditions'),
    orderBy: z.string().optional().describe('ORDER BY clause'),
    limit: z.number().optional().describe('LIMIT value'),
  }),
  execute: async (args) => {
    try {
      let query = 'SELECT ';
      
      // Add columns
      if (args.columns && args.columns.length > 0) {
        query += args.columns.join(', ');
      } else {
        query += '*';
      }
      
      // Add FROM clause
      query += ` FROM ${args.table}`;
      
      // Add WHERE clause if provided
      if (args.where) {
        query += ` WHERE ${args.where}`;
      }
      
      // Add ORDER BY clause if provided
      if (args.orderBy) {
        query += ` ORDER BY ${args.orderBy}`;
      }
      
      // Note: NetSuite SuiteQL doesn't support LIMIT in the query itself
      // Pagination is handled via API parameters
      
      console.log(`Built query: ${query}`);
      
      return JSON.stringify({
        success: true,
        query: query,
        note: 'Use the limit and offset parameters in execute_suiteql_query for pagination',
        examples: [
          "SELECT * FROM customer WHERE companyname LIKE '%Inc%'",
          "SELECT id, companyname, email FROM customer WHERE datecreated >= '2024-01-01'",
          "SELECT t.tranid, t.trandate, t.total FROM transaction t WHERE t.type = 'SalesOrd'",
        ],
      }, null, 2);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      return JSON.stringify({
        success: false,
        error: errorMessage,
      }, null, 2);
    }
  },
});

// Tool: Search Standard Records via REST API
server.addTool({
  name: 'search_records',
  description: 'Search for standard NetSuite records (invoice, customer, salesorder, etc.) using REST API. Supports complex queries and filtering.',
  parameters: z.object({
    recordType: z.string().describe('The record type to search (e.g., "invoice", "customer", "salesorder", "purchaseorder", "item", "vendor", "employee")'),
    query: z.string().optional().describe('Search query string (e.g., "trandate >= 2025-08-01 AND trandate <= 2025-08-31")'),
    fields: z.array(z.string()).optional().describe('Specific fields to return (e.g., ["tranid", "trandate", "total", "entity"])'),
    limit: z.number().optional().describe('Maximum number of results (default: 100)'),
    offset: z.number().optional().describe('Pagination offset (default: 0)'),
    orderBy: z.string().optional().describe('Sort order (e.g., "trandate DESC")'),
  }),
  execute: async (args) => {
    try {
      console.log(`Searching ${args.recordType} records via REST API...`);
      const response = await restClient.search(args.recordType, {
        q: args.query,
        fields: args.fields,
        limit: args.limit || 100,
        offset: args.offset || 0,
        orderBy: args.orderBy,
      });
      
      console.log(`Search returned ${response.items?.length || 0} results`);
      
      return JSON.stringify({
        success: true,
        data: response.items || [],
        count: response.items?.length || 0,
        totalResults: response.totalResults,
        hasMore: response.hasMore || false,
        offset: response.offset || 0,
      }, null, 2);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      console.error('REST API search failed:', errorMessage);
      return JSON.stringify({
        success: false,
        error: errorMessage,
      }, null, 2);
    }
  },
});

// Tool: Get Record by ID via REST API
server.addTool({
  name: 'get_record',
  description: 'Get a specific NetSuite record by ID using REST API. Returns full record details.',
  parameters: z.object({
    recordType: z.string().describe('The record type (e.g., "invoice", "customer", "salesorder")'),
    id: z.string().describe('The internal ID of the record'),
    fields: z.array(z.string()).optional().describe('Specific fields to return'),
    expand: z.array(z.string()).optional().describe('Related records to expand (e.g., ["entity", "items"])'),
  }),
  execute: async (args) => {
    try {
      console.log(`Getting ${args.recordType} record ${args.id} via REST API...`);
      const record = await restClient.getRecord(args.recordType, args.id, {
        fields: args.fields,
        expand: args.expand,
      });
      
      console.log(`Successfully retrieved ${args.recordType} ${args.id}`);
      
      return JSON.stringify({
        success: true,
        data: record,
      }, null, 2);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      console.error('REST API get failed:', errorMessage);
      return JSON.stringify({
        success: false,
        error: errorMessage,
      }, null, 2);
    }
  },
});

// Tool: Get Record Type Metadata
server.addTool({
  name: 'get_record_metadata',
  description: 'Get metadata (fields, relationships, etc.) for a NetSuite record type using REST API.',
  parameters: z.object({
    recordType: z.string().describe('The record type to get metadata for (e.g., "invoice", "customer")'),
  }),
  execute: async (args) => {
    try {
      console.log(`Getting metadata for ${args.recordType}...`);
      const metadata = await restClient.getMetadata(args.recordType);
      
      console.log(`Successfully retrieved metadata for ${args.recordType}`);
      
      return JSON.stringify({
        success: true,
        data: metadata,
      }, null, 2);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      console.error('REST API metadata failed:', errorMessage);
      return JSON.stringify({
        success: false,
        error: errorMessage,
      }, null, 2);
    }
  },
});

// Tool: Execute SuiteQL via REST API (alternative method)
server.addTool({
  name: 'execute_suiteql_rest',
  description: 'Execute a SuiteQL query via REST API. This is an alternative to the SuiteQL endpoint and may have different permissions.',
  parameters: z.object({
    query: z.string().describe('The SuiteQL query to execute'),
    limit: z.number().optional().describe('Maximum number of results (default: 100)'),
    offset: z.number().optional().describe('Pagination offset (default: 0)'),
  }),
  execute: async (args) => {
    try {
      console.log(`Executing SuiteQL via REST: ${args.query.substring(0, 100)}...`);
      const response = await restClient.executeSuiteQL(
        args.query,
        args.limit || 100,
        args.offset || 0
      );
      
      console.log(`Query returned ${response.items?.length || 0} results`);
      
      return JSON.stringify({
        success: true,
        data: response.items || response,
        count: response.items?.length,
        hasMore: response.hasMore,
        totalResults: response.totalResults,
      }, null, 2);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      console.error('SuiteQL via REST failed:', errorMessage);
      return JSON.stringify({
        success: false,
        error: errorMessage,
      }, null, 2);
    }
  },
});

console.log('='.repeat(60));
console.log('NETSUITE MCP SERVER - SUITEQL + REST API');
console.log('='.repeat(60));
console.log('Starting NetSuite MCP server with stdio transport...');
console.log(`Account ID: ${process.env.NETSUITE_ACCOUNT_ID}`);
console.log('');
console.log('Available tools:');
console.log('');
console.log('SuiteQL Tools:');
console.log('  - test_connection: Test NetSuite connection');
console.log('  - discover_schema: Discover available tables');
console.log('  - execute_suiteql_query: Execute SuiteQL queries');
console.log('  - execute_suiteql_rest: Execute SuiteQL via REST API');
console.log('  - get_custom_record_types: List custom record types');
console.log('  - get_custom_fields: Get fields for a custom record');
console.log('  - build_query: Helper to build SuiteQL queries');
console.log('');
console.log('REST API Tools (for standard records):');
console.log('  - search_records: Search standard records (invoice, salesorder, etc.)');
console.log('  - get_record: Get a specific record by ID');
console.log('  - get_record_metadata: Get metadata for a record type');

// Start with stdio transport for local use
server.start({
  transportType: 'stdio',
}).then(() => {
  console.error('');
  console.error('Server running on stdio transport');
  console.error('Ready for MCP client connections');
  console.error('='.repeat(60));
}).catch((error: any) => {
  console.error('Failed to start NetSuite MCP server:', error);
  process.exit(1);
});