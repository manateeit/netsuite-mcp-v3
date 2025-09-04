/**
 * Database Connection and Operations
 * 
 * Handles database connections, table initialization, and CRUD operations
 * for conversations, messages, and other persistent data.
 */

import { Pool, PoolConfig, PoolClient } from 'pg';
import { logger } from '../utils/logger.js';
import { 
  ConversationMessage, 
  ConversationMetadata,
  ConversationSummary 
} from '../types/conversation.types.js';

export interface DatabaseConfig {
  connectionString: string;
  maxConnections?: number;
  idleTimeoutMs?: number;
  connectionTimeoutMs?: number;
  ssl?: boolean;
}

export interface HealthCheckResult {
  status: 'healthy' | 'unhealthy' | 'degraded';
  connectionCount: number;
  idleCount: number;
  waitingCount: number;
  lastQuery?: Date;
  error?: string;
}

export class Database {
  private pool: Pool;
  private config: DatabaseConfig;
  private isInitialized = false;
  private lastHealthCheck: Date | null = null;

  constructor(config: DatabaseConfig) {
    this.config = config;
    
    const poolConfig: PoolConfig = {
      connectionString: config.connectionString,
      max: config.maxConnections || 10,
      idleTimeoutMillis: config.idleTimeoutMs || 30000,
      connectionTimeoutMillis: config.connectionTimeoutMs || 10000,
      ssl: config.ssl ? { rejectUnauthorized: false } : false
    };

    this.pool = new Pool(poolConfig);

    // Setup pool event handlers
    this.pool.on('error', (err) => {
      logger.error('Database pool error', { error: err.message });
    });

    this.pool.on('connect', () => {
      logger.debug('New database client connected');
    });

    this.pool.on('remove', () => {
      logger.debug('Database client removed from pool');
    });

    logger.info('Database initialized', { 
      maxConnections: poolConfig.max,
      ssl: !!poolConfig.ssl 
    });
  }

  /**
   * Initialize database connection and create tables
   */
  async initialize(): Promise<void> {
    try {
      logger.info('Initializing database connection...');
      
      // Test connection
      const client = await this.pool.connect();
      try {
        await client.query('SELECT NOW()');
        logger.info('Database connection successful');
      } finally {
        client.release();
      }

      // Create required tables
      await this.createTables();
      
      this.isInitialized = true;
      logger.info('Database initialization complete');
    } catch (error) {
      logger.error('Database initialization failed', { 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    }
  }

  /**
   * Initialize conversation-specific tables
   */
  async initializeConversationTables(): Promise<void> {
    await this.createConversationTables();
  }

  /**
   * Save a conversation message
   */
  async saveMessage(message: ConversationMessage): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const insertMessageQuery = `
        INSERT INTO messages (id, conversation_id, role, content, timestamp, metadata)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (id) DO UPDATE SET
          content = EXCLUDED.content,
          metadata = EXCLUDED.metadata,
          timestamp = EXCLUDED.timestamp
      `;

      await client.query(insertMessageQuery, [
        message.id,
        message.conversationId,
        message.role,
        message.content,
        message.timestamp,
        JSON.stringify(message.metadata)
      ]);

      // Update or create conversation record
      const upsertConversationQuery = `
        INSERT INTO conversations (id, user_id, created_at, updated_at)
        VALUES ($1, $2, $3, $3)
        ON CONFLICT (id) DO UPDATE SET
          updated_at = EXCLUDED.updated_at
      `;

      await client.query(upsertConversationQuery, [
        message.conversationId,
        message.metadata.userId || null,
        message.timestamp
      ]);

      await client.query('COMMIT');
      
      logger.debug('Message saved to database', { 
        messageId: message.id,
        conversationId: message.conversationId 
      });
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error('Failed to save message', { 
        messageId: message.id,
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Create a new conversation
   */
  async createConversation(conversationId: string, userId?: string): Promise<void> {
    const client = this.pool;
    try {
      const query = `
        INSERT INTO conversations (id, user_id, status, created_at, updated_at, metadata)
        VALUES ($1, $2, 'active', NOW(), NOW(), '{}')
      `;
      
      await client.query(query, [conversationId, userId]);
      
      logger.info('Conversation created successfully', { conversationId, userId });
    } catch (error) {
      logger.error('Failed to create conversation', { 
        conversationId,
        userId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get conversation by ID
   */
  async getConversation(conversationId: string): Promise<any | null> {
    const client = this.pool;
    try {
      const query = `
        SELECT * FROM conversations 
        WHERE id = $1
      `;
      
      const result = await client.query(query, [conversationId]);
      
      if (result.rows.length === 0) {
        return null;
      }
      
      const row = result.rows[0];
      return {
        id: row.id,
        userId: row.user_id,
        status: row.status,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        metadata: row.metadata ? JSON.parse(row.metadata) : {}
      };
    } catch (error) {
      logger.error('Failed to get conversation', { 
        conversationId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get conversation messages
   */
  async getConversationMessages(
    conversationId: string, 
    limit = 50, 
    offset = 0
  ): Promise<ConversationMessage[]> {
    const client = await this.pool.connect();
    try {
      const query = `
        SELECT id, conversation_id, role, content, timestamp, metadata
        FROM messages 
        WHERE conversation_id = $1
        ORDER BY timestamp ASC
        LIMIT $2 OFFSET $3
      `;

      const result = await client.query(query, [conversationId, limit, offset]);
      
      return result.rows.map(row => ({
        id: row.id,
        conversationId: row.conversation_id,
        role: row.role,
        content: row.content,
        timestamp: new Date(row.timestamp),
        metadata: row.metadata ? JSON.parse(row.metadata) : {}
      }));
    } catch (error) {
      logger.error('Failed to get conversation messages', { 
        conversationId,
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      return [];
    } finally {
      client.release();
    }
  }

  /**
   * Get user conversations
   */
  async getUserConversations(
    userId: string, 
    limit = 20, 
    offset = 0
  ): Promise<ConversationSummary[]> {
    const client = await this.pool.connect();
    try {
      const query = `
        SELECT 
          c.id,
          c.user_id,
          c.created_at,
          c.updated_at,
          c.metadata,
          COUNT(m.id) as message_count,
          (SELECT content FROM messages m2 
           WHERE m2.conversation_id = c.id 
           ORDER BY timestamp DESC LIMIT 1) as last_message
        FROM conversations c
        LEFT JOIN messages m ON c.id = m.conversation_id
        WHERE c.user_id = $1
        GROUP BY c.id, c.user_id, c.created_at, c.updated_at, c.metadata
        ORDER BY c.updated_at DESC
        LIMIT $2 OFFSET $3
      `;

      const result = await client.query(query, [userId, limit, offset]);
      
      return result.rows.map(row => ({
        id: row.id,
        userId: row.user_id,
        messageCount: parseInt(row.message_count) || 0,
        createdAt: new Date(row.created_at),
        updatedAt: new Date(row.updated_at),
        lastActivity: new Date(row.updated_at), // Required field
        lastMessage: row.last_message,
        metadata: row.metadata ? JSON.parse(row.metadata) : {
          messageCount: parseInt(row.message_count) || 0,
          lastActivity: new Date(row.updated_at)
        }
      }));
    } catch (error) {
      logger.error('Failed to get user conversations', { 
        userId,
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      return [];
    } finally {
      client.release();
    }
  }

  /**
   * Update conversation metadata
   */
  async updateConversationMetadata(
    conversationId: string, 
    metadata: ConversationMetadata
  ): Promise<void> {
    const client = await this.pool.connect();
    try {
      const query = `
        UPDATE conversations
        SET metadata = $2, updated_at = $3
        WHERE id = $1
      `;

      await client.query(query, [
        conversationId,
        JSON.stringify(metadata),
        metadata.lastActivity || new Date()
      ]);
      
      logger.debug('Conversation metadata updated', { conversationId });
    } catch (error) {
      logger.error('Failed to update conversation metadata', { 
        conversationId,
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Delete a conversation and all its messages
   */
  async deleteConversation(conversationId: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      // Delete messages first (foreign key constraint)
      await client.query('DELETE FROM messages WHERE conversation_id = $1', [conversationId]);
      
      // Delete conversation
      await client.query('DELETE FROM conversations WHERE id = $1', [conversationId]);

      await client.query('COMMIT');
      
      logger.debug('Conversation deleted from database', { conversationId });
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error('Failed to delete conversation', { 
        conversationId,
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Execute a raw SQL query (for advanced use cases)
   */
  async query(text: string, params?: any[]): Promise<any> {
    const client = await this.pool.connect();
    try {
      this.lastHealthCheck = new Date();
      const result = await client.query(text, params);
      return result;
    } catch (error) {
      logger.error('Database query failed', { 
        query: text,
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Execute a transaction
   */
  async transaction(callback: (client: PoolClient) => Promise<any>): Promise<any> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<HealthCheckResult> {
    try {
      const start = Date.now();
      const client = await this.pool.connect();
      
      try {
        await client.query('SELECT 1');
        this.lastHealthCheck = new Date();
        
        return {
          status: 'healthy',
          connectionCount: this.pool.totalCount,
          idleCount: this.pool.idleCount,
          waitingCount: this.pool.waitingCount,
          lastQuery: this.lastHealthCheck
        };
      } finally {
        client.release();
      }
    } catch (error) {
      logger.error('Database health check failed', { 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      
      return {
        status: 'unhealthy',
        connectionCount: this.pool.totalCount,
        idleCount: this.pool.idleCount,
        waitingCount: this.pool.waitingCount,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get database statistics
   */
  getStatistics(): any {
    return {
      totalCount: this.pool.totalCount,
      idleCount: this.pool.idleCount,
      waitingCount: this.pool.waitingCount,
      config: {
        maxConnections: this.config.maxConnections,
        idleTimeoutMs: this.config.idleTimeoutMs,
        connectionTimeoutMs: this.config.connectionTimeoutMs
      },
      isInitialized: this.isInitialized,
      lastHealthCheck: this.lastHealthCheck
    };
  }

  /**
   * Close all connections
   */
  async close(): Promise<void> {
    try {
      logger.info('Closing database connections...');
      await this.pool.end();
      this.isInitialized = false;
      logger.info('Database connections closed');
    } catch (error) {
      logger.error('Error closing database connections', { 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    }
  }

  private async createTables(): Promise<void> {
    await this.createConversationTables();
    // Add other table creation methods here as needed
  }

  private async createConversationTables(): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      // Create conversations table
      await client.query(`
        CREATE TABLE IF NOT EXISTS conversations (
          id VARCHAR(255) PRIMARY KEY,
          user_id VARCHAR(255),
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          metadata JSONB DEFAULT '{}',
          CONSTRAINT conversations_user_id_idx 
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
        )
      `);

      // Create messages table
      await client.query(`
        CREATE TABLE IF NOT EXISTS messages (
          id VARCHAR(255) PRIMARY KEY,
          conversation_id VARCHAR(255) NOT NULL,
          role VARCHAR(50) NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
          content TEXT NOT NULL,
          timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          metadata JSONB DEFAULT '{}',
          CONSTRAINT messages_conversation_fk 
            FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
        )
      `);

      // Create users table if it doesn't exist (for foreign key constraint)
      await client.query(`
        CREATE TABLE IF NOT EXISTS users (
          id VARCHAR(255) PRIMARY KEY,
          email VARCHAR(255) UNIQUE,
          name VARCHAR(255),
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          metadata JSONB DEFAULT '{}'
        )
      `);

      // Create indexes for better performance
      await client.query(`
        CREATE INDEX IF NOT EXISTS idx_conversations_user_id 
        ON conversations(user_id)
      `);
      
      await client.query(`
        CREATE INDEX IF NOT EXISTS idx_conversations_updated_at 
        ON conversations(updated_at DESC)
      `);
      
      await client.query(`
        CREATE INDEX IF NOT EXISTS idx_messages_conversation_id 
        ON messages(conversation_id)
      `);
      
      await client.query(`
        CREATE INDEX IF NOT EXISTS idx_messages_timestamp 
        ON messages(conversation_id, timestamp ASC)
      `);

      // Create schema tracking table
      await client.query(`
        CREATE TABLE IF NOT EXISTS schema_version (
          version INTEGER PRIMARY KEY,
          applied_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        )
      `);

      // Insert current schema version
      await client.query(`
        INSERT INTO schema_version (version) VALUES (1)
        ON CONFLICT (version) DO NOTHING
      `);

      await client.query('COMMIT');
      
      logger.info('Database tables created successfully');
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error('Failed to create database tables', { 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
      throw error;
    } finally {
      client.release();
    }
  }
}

export default Database;