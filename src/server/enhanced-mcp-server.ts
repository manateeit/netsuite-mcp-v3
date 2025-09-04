/**
 * Enhanced NetSuite MCP Server
 * 
 * Multi-transport server supporting:
 * - Original MCP stdio transport
 * - HTTP REST API transport 
 * - WebSocket real-time transport
 * - Agent-based query processing
 * - NLP natural language processing
 * - Full service layer integration
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { FastMCP } from 'fastmcp';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { createServer, Server as NodeHTTPServer } from 'http';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';

// Core imports
import { logger } from '../utils/logger.js';
import { config } from '../utils/config.js';
import { Database } from '../persistence/database.js';
import { ConversationService } from '../services/conversation.service.js';
import { HTTPServer } from './http-server.js';

// Agent system imports
import { AgentRegistry } from '../core/agent-registry.js';
import { MessageBus } from '../core/message-bus.js';
import { bootstrapAgents, BaseAgentDependencies } from '../agents/index.js';

// NLP imports
import { NLPPipeline } from '../nlp/nlp-pipeline.js';

// WebSocket imports  
import { WebSocketHandler } from '../websocket/websocket-handler.js';
import { ConnectionManager } from '../websocket/connection-manager.js';

// Types
import { ConversationContextConfig } from '../context/conversation-context.js';
import { ConversationContext } from '../types/conversation.types.js';
import { NLPConfig } from '../types/nlp.js';

export interface ServerTransport {
  readonly type: 'stdio' | 'http' | 'websocket';
  readonly port?: number;
  readonly host?: string;
}

export interface EnhancedMCPServerConfig {
  /** Primary transport method */
  transport: ServerTransport;
  /** Additional transports to enable */
  additionalTransports?: ServerTransport[];
  /** NLP configuration */
  nlp?: Partial<NLPConfig>;
  /** Database connection string */
  databaseUrl?: string;
  /** Enable request logging */
  enableLogging?: boolean;
  /** Enable CORS */
  enableCors?: boolean;
  /** Enable compression */
  enableCompression?: boolean;
  /** Agent system configuration */
  agents?: {
    enabled: boolean;
    maxConcurrentTasks?: number;
  };
}

export class EnhancedMCPServer {
  private mcpServer: Server;
  private fastMCP: FastMCP;
  private expressApp: express.Application | null = null;
  private httpServer: HTTPServer | null = null;
  private socketServer: SocketIOServer | null = null;
  private webSocketHandler: WebSocketHandler | null = null;
  
  // Core services
  private database: Database | null = null;
  private conversationService: ConversationService | null = null;
  
  // Agent system
  private agentRegistry: AgentRegistry;
  private messageBus: MessageBus;
  private nlpPipeline: NLPPipeline;
  
  // Connection management
  private connectionManager: ConnectionManager | null = null;
  
  private config: EnhancedMCPServerConfig;
  private isRunning = false;
  
  constructor(config: EnhancedMCPServerConfig) {
    this.config = {
      enableLogging: true,
      enableCors: true,
      enableCompression: true,
      agents: { enabled: true, maxConcurrentTasks: 10 },
      ...config
    };

    // Initialize core MCP server
    this.mcpServer = new Server({
      name: 'netsuite-enhanced-mcp',
      version: '3.0.0',
      description: 'Enhanced NetSuite MCP server with multi-transport support, agents, and NLP'
    }, {
      capabilities: {
        tools: {},
        resources: {}
      }
    });

    // Initialize FastMCP for extended functionality
    this.fastMCP = new FastMCP({
      name: 'enhanced-netsuite-mcp',
      version: '1.0.0'
    });
    
    // Initialize agent system
    this.messageBus = new MessageBus();
    this.agentRegistry = new AgentRegistry();
    this.nlpPipeline = new NLPPipeline(this.config.nlp);
    
    logger.info('Enhanced MCP Server initialized', { 
      transport: this.config.transport,
      additionalTransports: this.config.additionalTransports?.length || 0
    });
  }

  /**
   * Initialize all server components
   */
  async initialize(): Promise<void> {
    try {
      logger.info('Initializing Enhanced MCP Server...');

      // Initialize database if configured
      if (this.config.databaseUrl) {
        await this.initializeDatabase();
      }

      // Initialize services
      await this.initializeServices();
      
      // Initialize agent system if enabled
      if (this.config.agents?.enabled) {
        await this.initializeAgents();
      }

      // Initialize transports
      await this.initializeTransports();
      
      // Setup error handling
      this.setupErrorHandling();
      
      // Setup graceful shutdown
      this.setupGracefulShutdown();

      logger.info('Enhanced MCP Server initialization complete');
    } catch (error) {
      logger.error('Failed to initialize Enhanced MCP Server', { 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    }
  }

  /**
   * Start the server with all configured transports
   */
  async start(): Promise<void> {
    try {
      if (this.isRunning) {
        logger.warn('Server is already running');
        return;
      }

      logger.info('Starting Enhanced MCP Server...');

      // Start primary transport
      await this.startTransport(this.config.transport);
      
      // Start additional transports
      if (this.config.additionalTransports) {
        for (const transport of this.config.additionalTransports) {
          await this.startTransport(transport);
        }
      }

      this.isRunning = true;
      logger.info('Enhanced MCP Server started successfully', {
        primaryTransport: this.config.transport.type,
        additionalTransports: this.config.additionalTransports?.map(t => t.type) || []
      });

    } catch (error) {
      logger.error('Failed to start Enhanced MCP Server', { 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    }
  }

  /**
   * Stop the server and cleanup resources
   */
  async stop(): Promise<void> {
    try {
      if (!this.isRunning) {
        logger.warn('Server is not running');
        return;
      }

      logger.info('Stopping Enhanced MCP Server...');

      // Stop WebSocket connections
      if (this.connectionManager) {
        await this.connectionManager.closeAllConnections();
      }

      // Stop HTTP server
      if (this.httpServer) {
        await this.httpServer.stop();
      }

      // Stop socket server
      if (this.socketServer) {
        this.socketServer.close();
      }

      // Stop agent registry
      if (this.agentRegistry) {
        await this.agentRegistry.shutdown();
      }

      // Close database connection
      if (this.database) {
        await this.database.close();
      }

      this.isRunning = false;
      logger.info('Enhanced MCP Server stopped successfully');

    } catch (error) {
      logger.error('Error stopping Enhanced MCP Server', { 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    }
  }

  /**
   * Get server health status
   */
  async getHealthStatus(): Promise<{
    status: 'healthy' | 'unhealthy' | 'degraded';
    components: Record<string, any>;
    uptime: number;
  }> {
    const startTime = Date.now();
    const components: Record<string, any> = {};

    // Check database
    if (this.database) {
      components.database = await this.database.healthCheck();
    }

    // Check agents
    if (this.agentRegistry) {
      components.agents = {
        registered: this.agentRegistry.getRegisteredAgents().length,
        active: this.agentRegistry.getActiveAgents().length
      };
    }

    // Check NLP pipeline
    components.nlp = {
      status: 'healthy',
      statistics: this.nlpPipeline.getStatistics()
    };

    // Check WebSocket connections
    if (this.connectionManager) {
      components.websocket = {
        activeConnections: this.connectionManager.getActiveConnectionCount(),
        status: 'healthy'
      };
    }

    const allHealthy = Object.values(components).every(
      (component: any) => component.status !== 'unhealthy'
    );

    const hasDegraded = Object.values(components).some(
      (component: any) => component.status === 'degraded'
    );

    return {
      status: allHealthy ? (hasDegraded ? 'degraded' : 'healthy') : 'unhealthy',
      components,
      uptime: Date.now() - startTime
    };
  }

  /**
   * Get server statistics
   */
  getStatistics(): any {
    return {
      config: this.config,
      isRunning: this.isRunning,
      transports: {
        primary: this.config.transport.type,
        additional: this.config.additionalTransports?.map(t => t.type) || []
      },
      agents: this.agentRegistry ? {
        registered: this.agentRegistry.getRegisteredAgents().length,
        active: this.agentRegistry.getActiveAgents().length
      } : null,
      nlp: this.nlpPipeline.getStatistics(),
      connections: this.connectionManager ? {
        active: this.connectionManager.getActiveConnectionCount()
      } : null
    };
  }

  private async initializeDatabase(): Promise<void> {
    try {
      logger.info('Initializing database connection...');
      this.database = new Database({
        connectionString: this.config.databaseUrl!,
        maxConnections: 10,
        idleTimeoutMs: 30000
      });
      
      await this.database.initialize();
      logger.info('Database initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize database', { 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    }
  }

  private async initializeServices(): Promise<void> {
    logger.info('Initializing services...');
    
    // Initialize conversation service
    if (this.database) {
      this.conversationService = new ConversationService(this.database);
      await this.conversationService.initialize();
    }

    logger.info('Services initialized successfully');
  }

  private async initializeAgents(): Promise<void> {
    try {
      logger.info('Initializing agent system...');

      const dependencies: BaseAgentDependencies = {
        logger,
        messageBus: this.messageBus,
        nlpPipeline: this.nlpPipeline,
        database: this.database || undefined,
        conversationService: this.conversationService || undefined
      };

      await bootstrapAgents(dependencies, this.agentRegistry);
      
      logger.info('Agent system initialized successfully', {
        agentCount: this.agentRegistry.getRegisteredAgents().length
      });
    } catch (error) {
      logger.error('Failed to initialize agent system', { 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    }
  }

  private async initializeTransports(): Promise<void> {
    logger.info('Initializing transports...');

    // Initialize HTTP/Express if needed
    if (this.needsHTTPTransport()) {
      await this.initializeHTTPTransport();
    }

    // Initialize WebSocket if needed
    if (this.needsWebSocketTransport()) {
      await this.initializeWebSocketTransport();
    }

    logger.info('Transports initialized successfully');
  }

  private async initializeHTTPTransport(): Promise<void> {
    this.expressApp = express();
    
    // Setup middleware
    if (this.config.enableLogging) {
      this.expressApp.use(morgan('combined', {
        stream: { write: (message) => logger.info(message.trim()) }
      }));
    }
    
    if (this.config.enableCors) {
      this.expressApp.use(cors());
    }
    
    this.expressApp.use(helmet());
    
    if (this.config.enableCompression) {
      this.expressApp.use(compression());
    }
    
    this.expressApp.use(express.json({ limit: '10mb' }));
    this.expressApp.use(express.urlencoded({ extended: true }));

    // Initialize HTTP server wrapper
    this.httpServer = new HTTPServer({
      app: this.expressApp,
      conversationService: this.conversationService,
      agentRegistry: this.agentRegistry,
      nlpPipeline: this.nlpPipeline,
      database: this.database
    });

    await this.httpServer.initialize();
  }

  private async initializeWebSocketTransport(): Promise<void> {
    if (!this.expressApp) {
      throw new Error('Express app required for WebSocket transport');
    }

    const server = createServer(this.expressApp);
    this.socketServer = new SocketIOServer(server, {
      cors: this.config.enableCors ? {
        origin: "*",
        methods: ["GET", "POST"]
      } : undefined
    });

    this.connectionManager = new ConnectionManager();
    // Get the actual Node HTTP server from our HTTPServer wrapper
    const nodeServer = this.httpServer!.getServer();
    if (!nodeServer) {
      throw new Error('HTTP server not started yet');
    }
    if (!this.conversationService) {
      throw new Error('ConversationService not initialized');
    }
    this.webSocketHandler = new WebSocketHandler(
      nodeServer,
      this.conversationService
    );

    await this.webSocketHandler.initialize();
  }

  private async startTransport(transport: ServerTransport): Promise<void> {
    switch (transport.type) {
      case 'stdio':
        await this.startStdioTransport();
        break;
      case 'http':
        await this.startHTTPTransport(transport.port || 3000, transport.host || 'localhost');
        break;
      case 'websocket':
        await this.startWebSocketTransport(transport.port || 3001, transport.host || 'localhost');
        break;
      default:
        throw new Error(`Unsupported transport type: ${(transport as any).type}`);
    }
  }

  private async startStdioTransport(): Promise<void> {
    const transport = new StdioServerTransport();
    await this.mcpServer.connect(transport);
    logger.info('MCP server started on stdio transport');
  }

  private async startHTTPTransport(port: number, host: string): Promise<void> {
    if (!this.httpServer) {
      throw new Error('HTTP server not initialized');
    }

    await this.httpServer.start(port, host);
    logger.info(`HTTP server started on ${host}:${port}`);
  }

  private async startWebSocketTransport(port: number, host: string): Promise<void> {
    if (!this.socketServer || !this.expressApp) {
      throw new Error('WebSocket server not initialized');
    }

    const server = createServer(this.expressApp);
    this.socketServer.attach(server);
    
    await new Promise<void>((resolve, reject) => {
      server.listen(port, host, () => {
        logger.info(`WebSocket server started on ${host}:${port}`);
        resolve();
      }).on('error', reject);
    });
  }

  private needsHTTPTransport(): boolean {
    return this.config.transport.type === 'http' || 
           this.config.additionalTransports?.some(t => t.type === 'http') || false;
  }

  private needsWebSocketTransport(): boolean {
    return this.config.transport.type === 'websocket' || 
           this.config.additionalTransports?.some(t => t.type === 'websocket') || false;
  }

  private setupErrorHandling(): void {
    process.on('uncaughtException', (error) => {
      logger.error('Uncaught exception', { error: error.message, stack: error.stack });
      this.stop().finally(() => process.exit(1));
    });

    process.on('unhandledRejection', (reason) => {
      logger.error('Unhandled rejection', { reason });
      this.stop().finally(() => process.exit(1));
    });
  }

  private setupGracefulShutdown(): void {
    const signals: NodeJS.Signals[] = ['SIGTERM', 'SIGINT'];
    
    signals.forEach((signal) => {
      process.on(signal, async () => {
        logger.info(`Received ${signal}, shutting down gracefully...`);
        try {
          await this.stop();
          process.exit(0);
        } catch (error) {
          logger.error('Error during graceful shutdown', { 
            error: error instanceof Error ? error.message : 'Unknown error' 
          });
          process.exit(1);
        }
      });
    });
  }
}

export default EnhancedMCPServer;