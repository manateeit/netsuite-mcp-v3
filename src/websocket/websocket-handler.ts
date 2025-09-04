import { Server as SocketIOServer, Socket } from 'socket.io';
import { Server as HTTPServer } from 'http';
import { ConversationService } from '../services/conversation.service.js';
import { MessageRouter } from './message-router.js';
import { ConnectionManager } from './connection-manager.js';
import { WebSocketRateLimiter } from '../server/middleware/rate-limit.middleware.js';
import { getConfig } from '../utils/config.js';

export interface SocketData {
  sessionId?: string;
  userId?: string;
  authenticated?: boolean;
  permissions?: string[];
}

export interface ClientToServerEvents {
  authenticate: (data: { sessionId?: string; userId?: string; token?: string }) => void;
  join_conversation: (data: { sessionId: string }) => void;
  send_message: (data: { message: string; messageType?: string }) => void;
  typing: (data: { isTyping: boolean }) => void;
  disconnect_conversation: () => void;
}

export interface ServerToClientEvents {
  authenticated: (data: { success: boolean; error?: string }) => void;
  conversation_joined: (data: { sessionId: string; status: string }) => void;
  message_response: (data: any) => void;
  query_start: (data: { queryId: string }) => void;
  query_chunk: (data: { queryId: string; data: any[]; progress: number }) => void;
  query_complete: (data: { queryId: string; totalResults: number }) => void;
  query_error: (data: { queryId: string; error: string }) => void;
  typing: (data: { userId: string; isTyping: boolean }) => void;
  error: (data: { message: string; code?: string }) => void;
  connection_status: (data: { status: 'connected' | 'disconnected'; timestamp: number }) => void;
}

export class WebSocketHandler {
  private io: SocketIOServer<ClientToServerEvents, ServerToClientEvents, any, SocketData>;
  private conversationService: ConversationService;
  private messageRouter: MessageRouter;
  private connectionManager: ConnectionManager;
  private rateLimiter: WebSocketRateLimiter;

  constructor(
    server: HTTPServer,
    conversationService: ConversationService
  ) {
    const config = getConfig();
    
    this.io = new SocketIOServer(server, {
      path: '/socket.io',
      cors: {
        origin: config.server.http.cors.origins,
        methods: config.server.http.cors.methods,
        credentials: true
      },
      transports: ['websocket', 'polling'],
      pingTimeout: config.server.websocket.heartbeat,
      pingInterval: Math.floor(config.server.websocket.heartbeat / 2)
    });

    this.conversationService = conversationService;
    this.messageRouter = new MessageRouter(conversationService);
    this.connectionManager = new ConnectionManager();
    this.rateLimiter = new WebSocketRateLimiter(
      config.server.websocket.maxConnections,
      60000 // 1 minute window
    );

    this.setupMiddleware();
    this.setupEventHandlers();
    this.setupHealthCheck();
  }

  /**
   * Initialize the WebSocket handler
   */
  async initialize(): Promise<void> {
    try {
      console.log('Initializing WebSocket handler...');
      
      // Initialize message router
      await this.messageRouter.initialize();
      
      console.log('WebSocket handler initialized successfully');
    } catch (error) {
      console.error('Failed to initialize WebSocket handler:', error);
      throw error;
    }
  }

  private setupMiddleware(): void {
    // Authentication middleware
    this.io.use(async (socket, next) => {
      try {
        const { token, sessionId, userId } = socket.handshake.auth;
        
        // Rate limiting check
        const clientId = socket.handshake.address || socket.id;
        const canConnect = await this.rateLimiter.checkConnection(clientId);
        
        if (!canConnect) {
          next(new Error('Connection rate limit exceeded'));
          return;
        }

        // Basic authentication - in production, verify JWT token
        if (process.env.NODE_ENV === 'development' && process.env.DISABLE_AUTH === 'true') {
          socket.data = {
            sessionId: sessionId || 'dev-session',
            userId: userId || 'dev-user',
            authenticated: true,
            permissions: ['read', 'write']
          };
          next();
          return;
        }

        // TODO: Implement proper JWT verification
        if (token) {
          // Verify JWT token here
          socket.data = {
            sessionId,
            userId: userId || 'authenticated-user',
            authenticated: true,
            permissions: ['read', 'write']
          };
        } else {
          socket.data = {
            authenticated: false
          };
        }

        next();
      } catch (error) {
        console.error('WebSocket authentication error:', error);
        next(new Error('Authentication failed'));
      }
    });

    // Connection tracking middleware
    this.io.use((socket, next) => {
      this.connectionManager.addConnection(socket.id, {
        socketId: socket.id,
        sessionId: socket.data.sessionId,
        userId: socket.data.userId,
        connected: true,
        connectedAt: new Date(),
        lastActivity: new Date()
      });

      next();
    });
  }

  private setupEventHandlers(): void {
    this.io.on('connection', (socket) => {
      console.log(`WebSocket connection established: ${socket.id}`);

      // Send connection status
      socket.emit('connection_status', {
        status: 'connected',
        timestamp: Date.now()
      });

      // Handle authentication
      socket.on('authenticate', async (data) => {
        try {
          // Update socket data with authentication info
          socket.data.sessionId = data.sessionId;
          socket.data.userId = data.userId;
          socket.data.authenticated = true;

          // Update connection manager
          this.connectionManager.updateConnection(socket.id, {
            sessionId: data.sessionId,
            userId: data.userId,
            lastActivity: new Date()
          });

          socket.emit('authenticated', { success: true });
        } catch (error) {
          socket.emit('authenticated', { 
            success: false, 
            error: error instanceof Error ? error.message : 'Authentication failed'
          });
        }
      });

      // Handle joining conversations
      socket.on('join_conversation', async (data) => {
        try {
          if (!socket.data.authenticated) {
            socket.emit('error', { message: 'Authentication required' });
            return;
          }

          const { sessionId } = data;
          
          // Verify conversation exists and user has access
          const conversation = await this.conversationService.getConversation(sessionId);
          if (!conversation) {
            socket.emit('error', { message: 'Conversation not found' });
            return;
          }

          // Join the conversation room
          await socket.join(`conversation:${sessionId}`);
          
          // Update connection with conversation info
          this.connectionManager.updateConnection(socket.id, {
            sessionId,
            lastActivity: new Date()
          });

          socket.emit('conversation_joined', { 
            sessionId,
            status: 'active'
          });

          console.log(`Socket ${socket.id} joined conversation: ${sessionId}`);
        } catch (error) {
          console.error('Error joining conversation:', error);
          socket.emit('error', { 
            message: error instanceof Error ? error.message : 'Failed to join conversation'
          });
        }
      });

      // Handle message sending
      socket.on('send_message', async (data) => {
        try {
          if (!socket.data.authenticated || !socket.data.sessionId) {
            socket.emit('error', { message: 'Authentication and session required' });
            return;
          }

          const { message, messageType } = data;
          
          // Update last activity
          this.connectionManager.updateLastActivity(socket.id);

          // Process message through router with streaming
          const queryId = `query-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
          
          // Emit query start
          socket.emit('query_start', { queryId });

          // Process message with streaming callback
          await this.messageRouter.processMessageWithStreaming(
            socket.data.sessionId,
            { sessionId: socket.data.sessionId, message, messageType: messageType as 'query' | 'clarification' | 'followup' },
            (chunk) => {
              // Send chunk to client
              socket.emit('query_chunk', {
                queryId,
                data: Array.isArray(chunk) ? chunk : [chunk],
                progress: Math.random() * 100 // TODO: Calculate real progress
              });
            },
            (error) => {
              // Send error to client
              socket.emit('query_error', {
                queryId,
                error: error.message
              });
            },
            (totalResults) => {
              // Send completion to client
              socket.emit('query_complete', {
                queryId,
                totalResults
              });
            }
          );

        } catch (error) {
          console.error('Error processing message:', error);
          socket.emit('error', { 
            message: error instanceof Error ? error.message : 'Failed to process message'
          });
        }
      });

      // Handle typing indicators
      socket.on('typing', (data) => {
        if (!socket.data.authenticated || !socket.data.sessionId) {
          return;
        }

        // Broadcast typing status to other users in the conversation
        socket.to(`conversation:${socket.data.sessionId}`).emit('typing', {
          userId: socket.data.userId!,
          isTyping: data.isTyping
        });

        this.connectionManager.updateLastActivity(socket.id);
      });

      // Handle conversation disconnection
      socket.on('disconnect_conversation', async () => {
        if (socket.data.sessionId) {
          await socket.leave(`conversation:${socket.data.sessionId}`);
          socket.data.sessionId = undefined;
          
          this.connectionManager.updateConnection(socket.id, {
            sessionId: undefined,
            lastActivity: new Date()
          });
        }
      });

      // Handle client disconnection
      socket.on('disconnect', (reason) => {
        console.log(`WebSocket disconnected: ${socket.id}, reason: ${reason}`);
        
        // Remove from connection manager
        this.connectionManager.removeConnection(socket.id);

        // Emit disconnection status
        socket.broadcast.emit('connection_status', {
          status: 'disconnected',
          timestamp: Date.now()
        });
      });

      // Handle errors
      socket.on('error', (error) => {
        console.error(`WebSocket error for ${socket.id}:`, error);
      });
    });
  }

  private setupHealthCheck(): void {
    // Periodic cleanup of stale connections
    setInterval(() => {
      this.connectionManager.cleanupStaleConnections(300000); // 5 minutes
    }, 60000); // Run every minute

    // Log connection statistics
    setInterval(() => {
      const stats = this.connectionManager.getStats();
      console.log('WebSocket stats:', stats);
    }, 300000); // Every 5 minutes
  }

  /**
   * Broadcast message to all users in a conversation
   */
  async broadcastToConversation(sessionId: string, event: string, data: any): Promise<void> {
    this.io.to(`conversation:${sessionId}`).emit(event as any, data);
  }

  /**
   * Send message to specific user
   */
  async sendToUser(userId: string, event: string, data: any): Promise<void> {
    const connections = this.connectionManager.getConnectionsByUserId(userId);
    
    for (const connection of connections) {
      this.io.to(connection.socketId).emit(event as any, data);
    }
  }

  /**
   * Get connection statistics
   */
  getConnectionStats() {
    return {
      totalConnections: this.io.sockets.sockets.size,
      connectionsByRoom: this.connectionManager.getStats(),
      serverInfo: {
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        pid: process.pid
      }
    };
  }

  /**
   * Cleanup and close server
   */
  async shutdown(): Promise<void> {
    console.log('Shutting down WebSocket server...');
    
    // Close all connections gracefully
    this.io.sockets.sockets.forEach((socket) => {
      socket.emit('connection_status', {
        status: 'disconnected',
        timestamp: Date.now()
      });
      socket.disconnect(true);
    });

    // Close server
    this.io.close();
    
    // Cleanup connection manager
    this.connectionManager.cleanup();
    
    console.log('WebSocket server shutdown complete');
  }
}