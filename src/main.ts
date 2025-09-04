#!/usr/bin/env node

/**
 * Main entry point for Enhanced NetSuite MCP Server
 * 
 * Supports multiple startup modes:
 * - stdio: Original MCP server over stdio
 * - http: HTTP REST API server
 * - websocket: WebSocket server
 * - multi: Multiple transports simultaneously
 */

import { EnhancedMCPServer } from './server/enhanced-mcp-server.js';
import { logger } from './utils/logger.js';
import { config } from './utils/config.js';

// Command line argument parsing
interface CLIOptions {
  transport: 'stdio' | 'http' | 'websocket' | 'multi';
  port?: number;
  host?: string;
  databaseUrl?: string;
  enableNLP?: boolean;
  enableAgents?: boolean;
  enableLogging?: boolean;
  configFile?: string;
}

function parseArguments(): CLIOptions {
  const args = process.argv.slice(2);
  const options: CLIOptions = {
    transport: 'stdio', // Default to stdio for MCP compatibility
    enableNLP: true,
    enableAgents: true,
    enableLogging: true
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const nextArg = args[i + 1];

    switch (arg) {
      case '--transport':
      case '-t':
        if (nextArg && ['stdio', 'http', 'websocket', 'multi'].includes(nextArg)) {
          options.transport = nextArg as any;
          i++;
        }
        break;

      case '--port':
      case '-p':
        if (nextArg && !isNaN(parseInt(nextArg))) {
          options.port = parseInt(nextArg);
          i++;
        }
        break;

      case '--host':
      case '-h':
        if (nextArg) {
          options.host = nextArg;
          i++;
        }
        break;

      case '--database-url':
      case '--db':
        if (nextArg) {
          options.databaseUrl = nextArg;
          i++;
        }
        break;

      case '--no-nlp':
        options.enableNLP = false;
        break;

      case '--no-agents':
        options.enableAgents = false;
        break;

      case '--no-logging':
        options.enableLogging = false;
        break;

      case '--config':
      case '-c':
        if (nextArg) {
          options.configFile = nextArg;
          i++;
        }
        break;

      case '--help':
        printUsage();
        process.exit(0);
        break;

      default:
        if (arg.startsWith('--')) {
          logger.warn(`Unknown option: ${arg}`);
        }
    }
  }

  return options;
}

function printUsage(): void {
  console.log(`
Enhanced NetSuite MCP Server v3.0.0

Usage: node dist/main.js [options]

Transport Options:
  -t, --transport <type>    Transport type: stdio, http, websocket, multi (default: stdio)
  -p, --port <number>       Port for HTTP/WebSocket server (default: 3000)
  -h, --host <string>       Host for HTTP/WebSocket server (default: localhost)

Features:
  --db, --database-url      Database connection string for persistence
  --no-nlp                  Disable NLP pipeline
  --no-agents               Disable agent system
  --no-logging              Disable request logging

Configuration:
  -c, --config <file>       Configuration file path
  --help                    Show this help message

Examples:
  node dist/main.js                              # stdio transport (MCP default)
  node dist/main.js -t http -p 3000              # HTTP server on port 3000
  node dist/main.js -t websocket -p 3001         # WebSocket server on port 3001
  node dist/main.js -t multi --db postgres://... # All transports with database

Environment Variables:
  NETSUITE_ACCOUNT_ID       NetSuite account ID
  NETSUITE_CONSUMER_KEY     NetSuite consumer key
  NETSUITE_CONSUMER_SECRET  NetSuite consumer secret
  NETSUITE_TOKEN_ID         NetSuite token ID
  NETSUITE_TOKEN_SECRET     NetSuite token secret
  DATABASE_URL              Database connection string
  LOG_LEVEL                 Logging level (debug, info, warn, error)
  NODE_ENV                  Environment (development, production)
`);
}

async function createServer(options: CLIOptions): Promise<EnhancedMCPServer> {
  // Determine transports based on CLI options
  const transports = [];
  
  switch (options.transport) {
    case 'stdio':
      transports.push({ type: 'stdio' as const });
      break;
    
    case 'http':
      transports.push({ 
        type: 'http' as const, 
        port: options.port || 3000, 
        host: options.host || 'localhost' 
      });
      break;
    
    case 'websocket':
      transports.push({ 
        type: 'websocket' as const, 
        port: options.port || 3001, 
        host: options.host || 'localhost' 
      });
      break;
    
    case 'multi':
      // Start all transports on different ports
      transports.push({ type: 'stdio' as const });
      transports.push({ 
        type: 'http' as const, 
        port: options.port || 3000, 
        host: options.host || 'localhost' 
      });
      transports.push({ 
        type: 'websocket' as const, 
        port: (options.port || 3000) + 1, 
        host: options.host || 'localhost' 
      });
      break;
  }

  const [primaryTransport, ...additionalTransports] = transports;

  // Create server configuration
  const serverConfig = {
    transport: primaryTransport,
    additionalTransports: additionalTransports.length > 0 ? additionalTransports : undefined,
    databaseUrl: options.databaseUrl || process.env.DATABASE_URL,
    enableLogging: options.enableLogging,
    enableCors: true,
    enableCompression: true,
    nlp: options.enableNLP ? {
      intentThreshold: 0.6,
      entityThreshold: 0.5,
      enableContextAwareness: true,
      debugMode: process.env.NODE_ENV === 'development'
    } : undefined,
    agents: {
      enabled: options.enableAgents || false,
      maxConcurrentTasks: 10
    }
  };

  logger.info('Creating Enhanced MCP Server', {
    transport: options.transport,
    enableNLP: options.enableNLP,
    enableAgents: options.enableAgents,
    hasDatabaseUrl: !!serverConfig.databaseUrl
  });

  return new EnhancedMCPServer(serverConfig);
}

async function main(): Promise<void> {
  try {
    // Parse command line arguments
    const options = parseArguments();
    
    logger.info('Starting Enhanced NetSuite MCP Server', { 
      version: '3.0.0',
      transport: options.transport,
      nodeVersion: process.version,
      environment: process.env.NODE_ENV || 'development'
    });

    // Create and initialize server
    const server = await createServer(options);
    await server.initialize();

    // Start server
    await server.start();

    // Handle graceful shutdown
    const shutdownGracefully = async (signal: string) => {
      logger.info(`Received ${signal}, initiating graceful shutdown...`);
      try {
        await server.stop();
        logger.info('Server shutdown completed');
        process.exit(0);
      } catch (error) {
        logger.error('Error during shutdown', { 
          error: error instanceof Error ? error.message : 'Unknown error' 
        });
        process.exit(1);
      }
    };

    process.on('SIGTERM', () => shutdownGracefully('SIGTERM'));
    process.on('SIGINT', () => shutdownGracefully('SIGINT'));

    // Keep the process alive for stdio transport
    if (options.transport === 'stdio') {
      // In stdio mode, we wait for the MCP connection to close
      logger.info('MCP server ready for stdio communication');
    } else {
      logger.info('Server started successfully', {
        transport: options.transport,
        ports: options.port ? [options.port] : undefined
      });
    }

  } catch (error) {
    logger.error('Failed to start server', { 
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    });
    process.exit(1);
  }
}

// Handle uncaught exceptions and unhandled rejections
process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', { 
    error: error.message, 
    stack: error.stack 
  });
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled rejection', { 
    reason: reason instanceof Error ? reason.message : reason,
    stack: reason instanceof Error ? reason.stack : undefined
  });
  process.exit(1);
});

// Start the server
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

export default main;