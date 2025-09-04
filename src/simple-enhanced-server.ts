#!/usr/bin/env node

/**
 * Simple Enhanced MCP Server
 * 
 * A simplified version of the enhanced server for demonstration purposes.
 * This version focuses on the core multi-transport architecture without
 * all the complex dependencies that may have compilation issues.
 */

import express from 'express';
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { logger } from './utils/logger.js';

interface SimpleServerConfig {
  transport: 'stdio' | 'http' | 'websocket' | 'multi';
  port?: number;
  host?: string;
}

class SimpleEnhancedMCPServer {
  private app: express.Application | null = null;
  private httpServer: any = null;
  private socketServer: SocketIOServer | null = null;
  private config: SimpleServerConfig;
  private isRunning = false;

  constructor(config: SimpleServerConfig) {
    this.config = {
      port: 3000,
      host: 'localhost',
      ...config
    };

    logger.info('Simple Enhanced MCP Server initialized', { 
      transport: this.config.transport 
    });
  }

  async initialize(): Promise<void> {
    try {
      logger.info('Initializing Simple Enhanced MCP Server...');

      if (this.needsHTTPTransport()) {
        await this.initializeHTTP();
      }

      if (this.needsWebSocketTransport()) {
        await this.initializeWebSocket();
      }

      logger.info('Simple Enhanced MCP Server initialization complete');
    } catch (error) {
      logger.error('Failed to initialize server', { 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    }
  }

  async start(): Promise<void> {
    try {
      if (this.isRunning) {
        logger.warn('Server is already running');
        return;
      }

      logger.info('Starting Simple Enhanced MCP Server...');

      switch (this.config.transport) {
        case 'stdio':
          this.startStdioTransport();
          break;
        case 'http':
          await this.startHTTPTransport();
          break;
        case 'websocket':
          await this.startWebSocketTransport();
          break;
        case 'multi':
          this.startStdioTransport();
          await this.startHTTPTransport();
          await this.startWebSocketTransport();
          break;
      }

      this.isRunning = true;
      logger.info('Simple Enhanced MCP Server started successfully');
    } catch (error) {
      logger.error('Failed to start server', { 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    }
  }

  async stop(): Promise<void> {
    try {
      if (!this.isRunning) {
        return;
      }

      logger.info('Stopping Simple Enhanced MCP Server...');

      if (this.socketServer) {
        this.socketServer.close();
      }

      if (this.httpServer) {
        await new Promise<void>((resolve) => {
          this.httpServer.close(() => resolve());
        });
      }

      this.isRunning = false;
      logger.info('Simple Enhanced MCP Server stopped successfully');
    } catch (error) {
      logger.error('Error stopping server', { 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    }
  }

  getStatus(): any {
    return {
      isRunning: this.isRunning,
      transport: this.config.transport,
      port: this.config.port,
      host: this.config.host,
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      nodeVersion: process.version
    };
  }

  private async initializeHTTP(): Promise<void> {
    this.app = express();

    // Basic middleware
    this.app.use(cors());
    this.app.use(helmet());
    this.app.use(compression());
    this.app.use(express.json());

    // Health check endpoint
    this.app.get('/health', (req, res) => {
      res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        server: this.getStatus()
      });
    });

    // Status endpoint
    this.app.get('/status', (req, res) => {
      res.json(this.getStatus());
    });

    // Demo API endpoint
    this.app.post('/api/demo/process', (req, res) => {
      const { message } = req.body;
      
      res.json({
        message: `Processed: ${message}`,
        response: 'This is a demo response from the Simple Enhanced MCP Server',
        timestamp: new Date().toISOString(),
        transport: 'http'
      });
    });

    // 404 handler
    this.app.use('*', (req, res) => {
      res.status(404).json({
        error: 'Not Found',
        message: `Route ${req.method} ${req.originalUrl} not found`,
        timestamp: new Date().toISOString()
      });
    });

    logger.info('HTTP transport initialized');
  }

  private async initializeWebSocket(): Promise<void> {
    if (!this.app) {
      await this.initializeHTTP();
    }

    const server = createServer(this.app!);
    this.socketServer = new SocketIOServer(server, {
      cors: { origin: "*", methods: ["GET", "POST"] }
    });

    this.socketServer.on('connection', (socket) => {
      logger.info('WebSocket client connected', { socketId: socket.id });

      socket.emit('connected', {
        message: 'Connected to Simple Enhanced MCP Server',
        transport: 'websocket',
        timestamp: new Date().toISOString()
      });

      socket.on('message', (data) => {
        logger.info('Received WebSocket message', { data });
        
        socket.emit('response', {
          originalMessage: data.message,
          response: 'This is a demo response from the Simple Enhanced MCP Server',
          timestamp: new Date().toISOString(),
          transport: 'websocket'
        });
      });

      socket.on('disconnect', (reason) => {
        logger.info('WebSocket client disconnected', { socketId: socket.id, reason });
      });
    });

    this.httpServer = server;
    logger.info('WebSocket transport initialized');
  }

  private startStdioTransport(): void {
    logger.info('stdio transport started (compatible with MCP clients)');
    
    // Simple stdio echo for demonstration
    process.stdin.on('data', (data) => {
      const input = data.toString().trim();
      if (input) {
        const response = {
          jsonrpc: "2.0",
          id: Date.now(),
          result: {
            message: `Echo from Simple Enhanced MCP Server: ${input}`,
            timestamp: new Date().toISOString(),
            transport: 'stdio'
          }
        };
        process.stdout.write(JSON.stringify(response) + '\n');
      }
    });
  }

  private async startHTTPTransport(): Promise<void> {
    if (!this.app) {
      throw new Error('HTTP app not initialized');
    }

    const server = this.httpServer || createServer(this.app);
    
    await new Promise<void>((resolve, reject) => {
      server.listen(this.config.port, this.config.host, () => {
        logger.info(`HTTP server listening on ${this.config.host}:${this.config.port}`);
        resolve();
      }).on('error', reject);
    });

    if (!this.httpServer) {
      this.httpServer = server;
    }
  }

  private async startWebSocketTransport(): Promise<void> {
    if (!this.socketServer) {
      throw new Error('WebSocket server not initialized');
    }

    // WebSocket server starts with HTTP server
    logger.info(`WebSocket server ready on ws://${this.config.host}:${this.config.port}`);
  }

  private needsHTTPTransport(): boolean {
    return ['http', 'multi'].includes(this.config.transport);
  }

  private needsWebSocketTransport(): boolean {
    return ['websocket', 'multi'].includes(this.config.transport);
  }
}

// Command line interface
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let transport: 'stdio' | 'http' | 'websocket' | 'multi' = 'multi';
  let port = 3000;
  let host = 'localhost';

  // Parse arguments
  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--transport':
      case '-t':
        if (args[i + 1] && ['stdio', 'http', 'websocket', 'multi'].includes(args[i + 1])) {
          transport = args[i + 1] as any;
          i++;
        }
        break;
      case '--port':
      case '-p':
        if (args[i + 1] && !isNaN(parseInt(args[i + 1]))) {
          port = parseInt(args[i + 1]);
          i++;
        }
        break;
      case '--host':
      case '-h':
        if (args[i + 1]) {
          host = args[i + 1];
          i++;
        }
        break;
      case '--help':
        console.log(`
Simple Enhanced NetSuite MCP Server

Usage: node dist/simple-enhanced-server.js [options]

Options:
  -t, --transport <type>    Transport type: stdio, http, websocket, multi (default: multi)
  -p, --port <number>       Port for HTTP/WebSocket (default: 3000)
  -h, --host <string>       Host (default: localhost)
  --help                    Show this help message

Examples:
  node dist/simple-enhanced-server.js                    # Multi-transport mode
  node dist/simple-enhanced-server.js -t http -p 8080    # HTTP only on port 8080
  node dist/simple-enhanced-server.js -t websocket       # WebSocket only
        `);
        process.exit(0);
    }
  }

  try {
    logger.info('Starting Simple Enhanced MCP Server', { transport, port, host });

    const server = new SimpleEnhancedMCPServer({ transport, port, host });
    await server.initialize();
    await server.start();

    // Show access information
    console.log('\n🚀 Simple Enhanced MCP Server is running!');
    console.log(`Transport: ${transport}`);
    
    if (transport === 'http' || transport === 'multi') {
      console.log(`HTTP API: http://${host}:${port}`);
      console.log(`Health Check: http://${host}:${port}/health`);
      console.log(`Demo API: POST http://${host}:${port}/api/demo/process`);
    }
    
    if (transport === 'websocket' || transport === 'multi') {
      console.log(`WebSocket: ws://${host}:${port}`);
    }
    
    if (transport === 'stdio' || transport === 'multi') {
      console.log('stdio: Ready for MCP client connections');
    }

    console.log('\nPress Ctrl+C to stop the server\n');

    // Graceful shutdown
    const shutdown = async (signal: string) => {
      console.log(`\nReceived ${signal}, shutting down gracefully...`);
      try {
        await server.stop();
        console.log('Server stopped successfully');
        process.exit(0);
      } catch (error) {
        console.error('Error during shutdown:', error);
        process.exit(1);
      }
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

  } catch (error) {
    logger.error('Failed to start server', { 
      error: error instanceof Error ? error.message : 'Unknown error' 
    });
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

export { SimpleEnhancedMCPServer };