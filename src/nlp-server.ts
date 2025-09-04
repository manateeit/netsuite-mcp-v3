#!/usr/bin/env node

import { FastMCP } from 'fastmcp';
import { z } from 'zod';
import dotenv from 'dotenv';
import { SuiteQLClient } from './suiteql-client.js';
import { NetSuiteRestClient } from './rest-api-client.js';
import { NLPPipeline } from './nlp/nlp-pipeline.js';
import { IntentType } from './types/nlp.js';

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

// Initialize NLP Pipeline
const nlpPipeline = new NLPPipeline({
  intentThreshold: 0.6,
  entityThreshold: 0.5,
  enableContextAwareness: true,
  debugMode: process.env.NODE_ENV !== 'production'
});

// Initialize schema information for NLP
async function initializeNLPSchema() {
  try {
    console.log('Initializing NLP schema information...');
    
    // Get schema information for NLP pipeline
    const schemaInfo = {
      tables: {
        'customer': 'Customer',
        'vendor': 'Vendor', 
        'employee': 'Employee',
        'item': 'Item',
        'invoice': 'Invoice',
        'salesorder': 'SalesOrder',
        'purchaseorder': 'PurchaseOrder',
        'transaction': 'Transaction',
        'contact': 'Contact',
        'opportunity': 'Opportunity'
      },
      fields: {
        'Customer': ['id', 'companyname', 'email', 'phone', 'status', 'datecreated', 'subsidiary'],
        'Vendor': ['id', 'companyname', 'email', 'phone', 'status'],
        'Employee': ['id', 'firstname', 'lastname', 'email', 'department'],
        'Item': ['id', 'itemid', 'displayname', 'quantityavailable', 'cost', 'price'],
        'Invoice': ['id', 'tranid', 'trandate', 'entity', 'amount', 'total', 'status'],
        'SalesOrder': ['id', 'tranid', 'trandate', 'entity', 'amount', 'total', 'status'],
        'PurchaseOrder': ['id', 'tranid', 'trandate', 'entity', 'amount', 'total', 'status'],
        'Transaction': ['id', 'tranid', 'trandate', 'type', 'entity', 'amount', 'total'],
        'Contact': ['id', 'firstname', 'lastname', 'email', 'phone'],
        'Opportunity': ['id', 'title', 'entity', 'probability', 'projectedtotal']
      }
    };
    
    nlpPipeline.updateSchema(schemaInfo);
    console.log('NLP schema initialized successfully');
  } catch (error) {
    console.warn('Failed to initialize NLP schema:', error instanceof Error ? error.message : 'Unknown error');
  }
}

// Create FastMCP server instance
const server = new FastMCP({
  name: 'netsuite-nlp-mcp',
  version: '1.0.0',
});

// Tool: Natural Language Query
server.addTool({
  name: 'natural_language_query',
  description: 'Query NetSuite data using natural language. Automatically translates your request into the appropriate SuiteQL query.',
  parameters: z.object({
    query: z.string().describe('Your question in natural language (e.g., "Show all active customers", "Count invoices from last month", "Find items with low stock")'),
    executeQuery: z.boolean().optional().describe('Whether to execute the generated query immediately (default: true)'),
    context: z.object({
      sessionId: z.string().optional(),
      previousQueries: z.array(z.string()).optional(),
      currentRecordType: z.string().optional()
    }).optional().describe('Conversation context for better understanding')
  }),
  execute: async (args) => {
    try {
      console.log(`Processing natural language query: "${args.query}"`);
      
      // Process the query through NLP pipeline with proper context mapping
      const context = args.context ? {
        sessionId: args.context.sessionId || 'default-session',
        previousQueries: args.context.previousQueries || [],
        mentionedEntities: [],
        currentRecordType: args.context.currentRecordType
      } : undefined;
      
      const nlpResult = await nlpPipeline.process(args.query, context);
      
      console.log(`Intent: ${nlpResult.intent.intent} (${Math.round(nlpResult.intent.confidence * 100)}% confidence)`);
      console.log(`Entities found: ${nlpResult.entities.entities.length}`);
      
      const response: any = {
        success: true,
        intent: nlpResult.intent.intent,
        confidence: nlpResult.intent.confidence,
        entities: nlpResult.entities.entities,
        processingTime: nlpResult.processingTime,
        naturalLanguageResponse: nlpResult.response
      };
      
      // If query was generated and execution is requested
      if (nlpResult.query && args.executeQuery !== false) {
        try {
          console.log(`Generated SuiteQL: ${nlpResult.query.suiteql}`);
          
          // Execute the query
          const queryResult = await netsuiteClient.executeQuery(nlpResult.query.suiteql, 100, 0);
          
          response.generatedQuery = nlpResult.query.suiteql;
          response.queryResults = {
            data: queryResult.items,
            count: queryResult.items.length,
            hasMore: queryResult.hasMore,
            totalResults: queryResult.totalResults
          };
          
          console.log(`Query executed successfully, returned ${queryResult.items.length} results`);
        } catch (queryError) {
          console.error('Query execution failed:', queryError);
          response.queryError = queryError instanceof Error ? queryError.message : 'Unknown query error';
          response.generatedQuery = nlpResult.query.suiteql;
        }
      } else if (nlpResult.query) {
        // Just return the generated query without executing
        response.generatedQuery = nlpResult.query.suiteql;
        response.queryInfo = {
          template: nlpResult.query.template,
          confidence: nlpResult.query.confidence,
          warnings: nlpResult.query.warnings
        };
      }
      
      // Add suggestions if available
      if (nlpResult.suggestions) {
        response.suggestions = nlpResult.suggestions;
      }
      
      // Add errors if any
      if (nlpResult.errors) {
        response.errors = nlpResult.errors;
      }
      
      return JSON.stringify(response, null, 2);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      console.error('Natural language query processing failed:', errorMessage);
      return JSON.stringify({
        success: false,
        error: errorMessage,
        suggestions: [
          'Try rephrasing your query',
          'Be more specific about what records you want',
          'Ask for help to see examples'
        ]
      }, null, 2);
    }
  },
});

// Tool: Get Query Examples
server.addTool({
  name: 'get_query_examples',
  description: 'Get examples of natural language queries you can ask.',
  parameters: z.object({
    recordType: z.string().optional().describe('Get examples for a specific record type (customer, invoice, item, etc.)'),
    category: z.string().optional().describe('Get examples for a specific category (basic, search, count, date, complex)')
  }),
  execute: async (args) => {
    try {
      const examples: any = {
        basic: [
          "Show all customers",
          "List active items",
          "Display recent invoices",
          "Get employee information"
        ],
        search: [
          "Find customers containing 'Corp' in name",
          "Search for items with 'widget' in description", 
          "Look for invoices with memo containing 'rush order'",
          "Find vendors with phone numbers containing 555"
        ],
        count: [
          "Count total customers",
          "How many active employees are there?",
          "Number of invoices this month",
          "Count items with zero quantity"
        ],
        date: [
          "Show invoices from last month",
          "List customers created this year", 
          "Find orders from yesterday",
          "Display transactions between Jan 1 and Dec 31"
        ],
        complex: [
          "Show active customers with outstanding invoices over $1000",
          "List items where quantity is less than reorder point",
          "Find top 10 customers by sales amount",
          "Show total invoice amounts by customer this quarter"
        ],
        help: [
          "Help me with customer queries",
          "What fields exist for invoices?",
          "Show me query examples",
          "How do I search for records?"
        ]
      };
      
      // Filter by record type if specified
      if (args.recordType) {
        const filtered: any = {};
        Object.keys(examples).forEach(category => {
          filtered[category] = examples[category].filter((ex: string) => 
            ex.toLowerCase().includes(args.recordType!.toLowerCase())
          );
        });
        examples.filtered = filtered;
      }
      
      // Return specific category if requested
      if (args.category && examples[args.category]) {
        return JSON.stringify({
          success: true,
          category: args.category,
          examples: examples[args.category],
          recordType: args.recordType
        }, null, 2);
      }
      
      return JSON.stringify({
        success: true,
        allCategories: examples,
        totalExamples: Object.values(examples).flat().length,
        note: "Try any of these natural language queries with the 'natural_language_query' tool"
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

// Tool: Explain Query Processing
server.addTool({
  name: 'explain_query',
  description: 'Explain how a natural language query would be processed without executing it.',
  parameters: z.object({
    query: z.string().describe('The natural language query to analyze'),
  }),
  execute: async (args) => {
    try {
      console.log(`Explaining query processing for: "${args.query}"`);
      
      // Process the query through NLP pipeline without execution
      const nlpResult = await nlpPipeline.process(args.query);
      
      const explanation = {
        success: true,
        originalQuery: args.query,
        analysis: {
          intent: {
            type: nlpResult.intent.intent,
            confidence: nlpResult.intent.confidence,
            patterns: nlpResult.intent.patterns,
            description: getIntentDescription(nlpResult.intent.intent)
          },
          entities: nlpResult.entities.entities.map(entity => ({
            type: entity.type,
            value: entity.value,
            normalizedValue: entity.normalizedValue,
            confidence: entity.confidence,
            description: getEntityDescription(entity.type)
          })),
          generatedQuery: nlpResult.query?.suiteql,
          queryTemplate: nlpResult.query?.template,
          confidence: nlpResult.query?.confidence,
          warnings: nlpResult.query?.warnings,
          processingTime: nlpResult.processingTime
        },
        explanation: nlpResult.response,
        suggestions: nlpResult.suggestions
      };
      
      return JSON.stringify(explanation, null, 2);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      return JSON.stringify({
        success: false,
        error: errorMessage,
      }, null, 2);
    }
  },
});

// Include all original tools from the base server
// ... (include all the original tools: execute_suiteql_query, test_connection, etc.)

// Copy all tools from the original server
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

// Helper functions
function getIntentDescription(intent: IntentType): string {
  const descriptions: Record<IntentType, string> = {
    [IntentType.QUERY]: 'Retrieve records from NetSuite with optional filtering',
    [IntentType.COUNT]: 'Count the number of records matching criteria',
    [IntentType.SEARCH]: 'Search for records containing specific text',
    [IntentType.CREATE]: 'Create new records (not yet implemented)',
    [IntentType.UPDATE]: 'Update existing records (not yet implemented)', 
    [IntentType.DELETE]: 'Delete records (not yet implemented)',
    [IntentType.HELP]: 'Get help and examples for using the system',
    [IntentType.SCHEMA]: 'Get information about record types and fields',
    [IntentType.CONTEXT]: 'Reference previous queries or context',
    [IntentType.GREETING]: 'Greeting or conversational message',
    [IntentType.UNKNOWN]: 'Could not determine the intent of the query'
  };
  
  return descriptions[intent] || 'Unknown intent type';
}

function getEntityDescription(entityType: string): string {
  const descriptions: Record<string, string> = {
    'record_type': 'The type of NetSuite record to work with',
    'field_name': 'A specific field within a record type',
    'field_value': 'A value to search for or filter by',
    'date': 'A date or date range for filtering',
    'number': 'A numeric value for filtering or comparison',
    'operator': 'A comparison operator (equals, greater than, etc.)',
    'sort_order': 'Instructions for sorting results',
    'limit': 'Maximum number of results to return',
    'customer': 'A specific customer entity',
    'vendor': 'A specific vendor entity',
    'employee': 'A specific employee entity',
    'item': 'A specific item or product',
    'transaction': 'A specific transaction record'
  };
  
  return descriptions[entityType] || 'Unknown entity type';
}

// Initialize and start server
async function startServer() {
  console.log('='.repeat(60));
  console.log('NETSUITE NLP MCP SERVER');
  console.log('='.repeat(60));
  console.log('Starting NetSuite NLP MCP server...');
  console.log(`Account ID: ${process.env.NETSUITE_ACCOUNT_ID}`);
  console.log('');
  
  // Initialize NLP schema
  await initializeNLPSchema();
  
  console.log('Available tools:');
  console.log('');
  console.log('Natural Language Processing:');
  console.log('  - natural_language_query: Query NetSuite using natural language');
  console.log('  - get_query_examples: Get examples of natural language queries');
  console.log('  - explain_query: Explain how a query would be processed');
  console.log('');
  console.log('Direct SuiteQL/REST:');
  console.log('  - execute_suiteql_query: Execute raw SuiteQL queries');
  console.log('  - test_connection: Test NetSuite connection');
  console.log('');
  console.log('Try natural language queries like:');
  console.log('  - "Show all active customers"');
  console.log('  - "Count invoices from last month"');
  console.log('  - "Find items with low stock"');
  console.log('  - "List top 10 sales orders by amount"');

  // Start with stdio transport for local use
  server.start({
    transportType: 'stdio',
  }).then(() => {
    console.error('');
    console.error('Server running on stdio transport');
    console.error('Ready for MCP client connections');
    console.error('='.repeat(60));
  }).catch((error: any) => {
    console.error('Failed to start NetSuite NLP MCP server:', error);
    process.exit(1);
  });
}

startServer();