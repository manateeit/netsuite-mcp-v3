/**
 * HTTP Server
 * 
 * Express-based HTTP server providing REST API endpoints
 * for conversation management, health checks, and monitoring.
 */

import express, { Application, Request, Response, NextFunction } from 'express';
import { Server } from 'http';
import { logger } from '../utils/logger.js';

// Service imports
import { ConversationService } from '../services/conversation.service.js';
import { AgentRegistry } from '../core/agent-registry.js';
import { NLPPipeline } from '../nlp/nlp-pipeline.js';
import { Database } from '../persistence/database.js';

// Route imports
import { createConversationRoutes, createUserConversationRoutes } from '../api/routes/conversations.routes.js';
import { ConversationController } from '../api/controllers/conversation.controller.js';

// Middleware imports
import { authMiddleware } from '../server/middleware/auth.middleware.js';
import { rateLimitMiddleware } from '../server/middleware/rate-limit.middleware.js';

export interface HTTPServerConfig {
  app: Application;
  conversationService: ConversationService | null;
  agentRegistry: AgentRegistry | null;
  nlpPipeline: NLPPipeline | null;
  database: Database | null;
}

export class HTTPServer {
  private app: Application;
  private server: Server | null = null;
  private conversationService: ConversationService | null;
  private agentRegistry: AgentRegistry | null;
  private nlpPipeline: NLPPipeline | null;
  private database: Database | null;

  constructor(config: HTTPServerConfig) {
    this.app = config.app;
    this.conversationService = config.conversationService;
    this.agentRegistry = config.agentRegistry;
    this.nlpPipeline = config.nlpPipeline;
    this.database = config.database;

    logger.info('HTTP Server initialized');
  }

  /**
   * Initialize routes and middleware
   */
  async initialize(): Promise<void> {
    try {
      logger.info('Initializing HTTP server routes and middleware...');

      // Setup middleware
      this.setupMiddleware();
      
      // Setup routes
      this.setupRoutes();
      
      // Setup error handling
      this.setupErrorHandling();

      logger.info('HTTP server initialization complete');
    } catch (error) {
      logger.error('Failed to initialize HTTP server', { 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    }
  }

  /**
   * Start the HTTP server
   */
  async start(port: number, host: string = 'localhost'): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.server = this.app.listen(port, host, () => {
          logger.info(`HTTP server listening on ${host}:${port}`);
          resolve();
        });

        this.server.on('error', (error) => {
          logger.error('HTTP server error', { error: error.message });
          reject(error);
        });

      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Stop the HTTP server
   */
  async stop(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.server) {
        resolve();
        return;
      }

      logger.info('Stopping HTTP server...');
      
      this.server.close((error) => {
        if (error) {
          logger.error('Error stopping HTTP server', { error: error.message });
          reject(error);
        } else {
          logger.info('HTTP server stopped');
          this.server = null;
          resolve();
        }
      });
    });
  }

  private setupMiddleware(): void {
    // Request logging middleware
    this.app.use((req: Request, res: Response, next: NextFunction) => {
      const start = Date.now();
      
      res.on('finish', () => {
        const duration = Date.now() - start;
        logger.info('HTTP request', {
          method: req.method,
          url: req.url,
          status: res.statusCode,
          duration,
          userAgent: req.get('User-Agent'),
          ip: req.ip
        });
      });
      
      next();
    });

    // Rate limiting (applied to all routes)
    this.app.use('/api', rateLimitMiddleware);
    
    // Authentication middleware (for protected routes)
    this.app.use('/api/conversations', authMiddleware);
  }

  private setupRoutes(): void {
    // Health check endpoint (no auth required)
    this.app.get('/health', this.handleHealthCheck.bind(this));
    
    // Status endpoint (no auth required)
    this.app.get('/status', this.handleStatus.bind(this));
    
    // Metrics endpoint (no auth required)
    this.app.get('/metrics', this.handleMetrics.bind(this));

    // API routes
    if (this.conversationService) {
      const conversationController = new ConversationController(this.conversationService);
      this.app.use('/api/conversations', createConversationRoutes(conversationController));
    }

    // Agent system routes
    this.app.get('/api/agents', this.handleGetAgents.bind(this));
    this.app.get('/api/agents/:id', this.handleGetAgent.bind(this));
    this.app.post('/api/agents/:id/execute', this.handleExecuteAgent.bind(this));

    // NLP routes
    this.app.post('/api/nlp/process', this.handleNLPProcess.bind(this));
    this.app.get('/api/nlp/statistics', this.handleNLPStatistics.bind(this));

    // Schema discovery routes (if schema agent is available)
    this.app.get('/api/schema/discover', this.handleSchemaDiscover.bind(this));
    this.app.get('/api/schema/describe/:recordType', this.handleSchemaDescribe.bind(this));

    // Catch-all for undefined routes
    this.app.use('*', (req: Request, res: Response) => {
      res.status(404).json({
        error: 'Not Found',
        message: `Route ${req.method} ${req.originalUrl} not found`,
        timestamp: new Date().toISOString()
      });
    });
  }

  private setupErrorHandling(): void {
    // Global error handler
    this.app.use((error: Error, req: Request, res: Response, next: NextFunction) => {
      logger.error('HTTP request error', {
        error: error.message,
        stack: error.stack,
        method: req.method,
        url: req.url,
        body: req.body
      });

      // Don't leak error details in production
      const isDevelopment = process.env.NODE_ENV === 'development';
      
      res.status(500).json({
        error: 'Internal Server Error',
        message: isDevelopment ? error.message : 'An unexpected error occurred',
        timestamp: new Date().toISOString(),
        ...(isDevelopment && { stack: error.stack })
      });
    });
  }

  private async handleHealthCheck(req: Request, res: Response): Promise<void> {
    try {
      const health = await this.getSystemHealth();
      const statusCode = health.status === 'healthy' ? 200 : 
                        health.status === 'degraded' ? 200 : 503;
      
      res.status(statusCode).json(health);
    } catch (error) {
      res.status(503).json({
        status: 'unhealthy',
        error: error instanceof Error ? error.message : 'Health check failed',
        timestamp: new Date().toISOString()
      });
    }
  }

  private async handleStatus(req: Request, res: Response): Promise<void> {
    try {
      const status = {
        service: 'netsuite-enhanced-mcp',
        version: '3.0.0',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        environment: process.env.NODE_ENV || 'development',
        nodeVersion: process.version,
        memory: process.memoryUsage(),
        components: {
          conversationService: !!this.conversationService,
          agentRegistry: !!this.agentRegistry,
          nlpPipeline: !!this.nlpPipeline,
          database: !!this.database
        }
      };

      res.json(status);
    } catch (error) {
      res.status(500).json({
        error: 'Failed to get status',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString()
      });
    }
  }

  private async handleMetrics(req: Request, res: Response): Promise<void> {
    try {
      const metrics = {
        timestamp: new Date().toISOString(),
        system: {
          uptime: process.uptime(),
          memory: process.memoryUsage(),
          cpu: process.cpuUsage()
        },
        agents: this.agentRegistry ? {
          registered: this.agentRegistry.getRegisteredAgents().length,
          active: this.agentRegistry.getActiveAgents().length
        } : null,
        nlp: this.nlpPipeline ? this.nlpPipeline.getStatistics() : null,
        database: this.database ? this.database.getStatistics() : null,
        conversations: this.conversationService ? 
          await this.conversationService.getHealthStatus() : null
      };

      res.json(metrics);
    } catch (error) {
      res.status(500).json({
        error: 'Failed to get metrics',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString()
      });
    }
  }

  private async handleGetAgents(req: Request, res: Response): Promise<void> {
    try {
      if (!this.agentRegistry) {
        res.status(503).json({
          error: 'Agent registry not available',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const agents = this.agentRegistry.getRegisteredAgents().map(agent => ({
        id: agent.getId(),
        name: agent.getName(),
        type: agent.getType(),
        status: agent.getStatus(),
        capabilities: agent.getCapabilities(),
        isActive: agent.isActive()
      }));

      res.json({ agents });
    } catch (error) {
      res.status(500).json({
        error: 'Failed to get agents',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString()
      });
    }
  }

  private async handleGetAgent(req: Request, res: Response): Promise<void> {
    try {
      if (!this.agentRegistry) {
        res.status(503).json({
          error: 'Agent registry not available',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const { id } = req.params;
      const agent = this.agentRegistry.getAgent(id);
      
      if (!agent) {
        res.status(404).json({
          error: 'Agent not found',
          agentId: id,
          timestamp: new Date().toISOString()
        });
        return;
      }

      res.json({
        id: agent.getId(),
        name: agent.getName(),
        type: agent.getType(),
        description: agent.getDescription(),
        status: agent.getStatus(),
        capabilities: agent.getCapabilities(),
        isActive: agent.isActive(),
        statistics: await agent.getStatistics()
      });
    } catch (error) {
      res.status(500).json({
        error: 'Failed to get agent',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString()
      });
    }
  }

  private async handleExecuteAgent(req: Request, res: Response): Promise<void> {
    try {
      if (!this.agentRegistry) {
        res.status(503).json({
          error: 'Agent registry not available',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const { id } = req.params;
      const { input } = req.body;

      if (!input) {
        res.status(400).json({
          error: 'Input required',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const agent = this.agentRegistry.getAgent(id);
      if (!agent) {
        res.status(404).json({
          error: 'Agent not found',
          agentId: id,
          timestamp: new Date().toISOString()
        });
        return;
      }

      const result = await agent.execute(input);
      res.json({
        agentId: id,
        result,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      res.status(500).json({
        error: 'Agent execution failed',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString()
      });
    }
  }

  private async handleNLPProcess(req: Request, res: Response): Promise<void> {
    try {
      if (!this.nlpPipeline) {
        res.status(503).json({
          error: 'NLP pipeline not available',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const { query, context } = req.body;

      if (!query) {
        res.status(400).json({
          error: 'Query required',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const result = await this.nlpPipeline.process(query, context);
      res.json({
        result,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      res.status(500).json({
        error: 'NLP processing failed',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString()
      });
    }
  }

  private async handleNLPStatistics(req: Request, res: Response): Promise<void> {
    try {
      if (!this.nlpPipeline) {
        res.status(503).json({
          error: 'NLP pipeline not available',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const statistics = this.nlpPipeline.getStatistics();
      res.json({
        statistics,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      res.status(500).json({
        error: 'Failed to get NLP statistics',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString()
      });
    }
  }

  private async handleSchemaDiscover(req: Request, res: Response): Promise<void> {
    try {
      if (!this.agentRegistry) {
        res.status(503).json({
          error: 'Agent registry not available',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const schemaAgent = this.agentRegistry.getAgent('schema_agent');
      if (!schemaAgent) {
        res.status(503).json({
          error: 'Schema agent not available',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const result = await schemaAgent.execute({
        operation: 'discover',
        options: req.query
      });

      res.json({
        result,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      res.status(500).json({
        error: 'Schema discovery failed',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString()
      });
    }
  }

  private async handleSchemaDescribe(req: Request, res: Response): Promise<void> {
    try {
      if (!this.agentRegistry) {
        res.status(503).json({
          error: 'Agent registry not available',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const schemaAgent = this.agentRegistry.getAgent('schema_agent');
      if (!schemaAgent) {
        res.status(503).json({
          error: 'Schema agent not available',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const { recordType } = req.params;
      const result = await schemaAgent.execute({
        operation: 'describe',
        recordType,
        options: req.query
      });

      res.json({
        recordType,
        result,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      res.status(500).json({
        error: 'Schema describe failed',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString()
      });
    }
  }

  private async getSystemHealth(): Promise<{
    status: 'healthy' | 'unhealthy' | 'degraded';
    components: Record<string, any>;
    timestamp: string;
  }> {
    const components: Record<string, any> = {};
    let overallStatus: 'healthy' | 'unhealthy' | 'degraded' = 'healthy';

    // Check database health
    if (this.database) {
      components.database = await this.database.healthCheck();
      if (components.database.status === 'unhealthy') {
        overallStatus = 'unhealthy';
      } else if (components.database.status === 'degraded' && overallStatus === 'healthy') {
        overallStatus = 'degraded';
      }
    } else {
      components.database = { status: 'not_configured' };
    }

    // Check conversation service health
    if (this.conversationService) {
      components.conversationService = await this.conversationService.getHealthStatus();
      if (components.conversationService.status === 'unhealthy') {
        overallStatus = 'unhealthy';
      } else if (components.conversationService.status === 'degraded' && overallStatus === 'healthy') {
        overallStatus = 'degraded';
      }
    } else {
      components.conversationService = { status: 'not_configured' };
    }

    // Check agent registry health
    if (this.agentRegistry) {
      components.agentRegistry = {
        status: 'healthy',
        registeredAgents: this.agentRegistry.getRegisteredAgents().length,
        activeAgents: this.agentRegistry.getActiveAgents().length
      };
    } else {
      components.agentRegistry = { status: 'not_configured' };
    }

    // Check NLP pipeline health
    if (this.nlpPipeline) {
      components.nlp = {
        status: 'healthy',
        statistics: this.nlpPipeline.getStatistics()
      };
    } else {
      components.nlp = { status: 'not_configured' };
    }

    return {
      status: overallStatus,
      components,
      timestamp: new Date().toISOString()
    };
  }

  /**
   * Get the underlying Node.js HTTP server instance
   */
  getServer(): Server | null {
    return this.server;
  }
}

export default HTTPServer;