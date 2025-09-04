export interface Connection {
  socketId: string;
  sessionId?: string;
  userId?: string;
  connected: boolean;
  connectedAt: Date;
  lastActivity: Date;
  metadata?: Record<string, any>;
}

export interface ConnectionStats {
  totalConnections: number;
  activeConnections: number;
  connectionsBySession: Record<string, number>;
  connectionsByUser: Record<string, number>;
  averageConnectionTime: number;
}

export class ConnectionManager {
  private connections: Map<string, Connection> = new Map();
  private sessionConnections: Map<string, Set<string>> = new Map();
  private userConnections: Map<string, Set<string>> = new Map();

  /**
   * Add a new connection
   */
  addConnection(socketId: string, connectionData: Partial<Connection>): void {
    const connection: Connection = {
      socketId,
      connected: true,
      connectedAt: new Date(),
      lastActivity: new Date(),
      ...connectionData
    };

    this.connections.set(socketId, connection);

    // Update session mapping
    if (connection.sessionId) {
      if (!this.sessionConnections.has(connection.sessionId)) {
        this.sessionConnections.set(connection.sessionId, new Set());
      }
      this.sessionConnections.get(connection.sessionId)!.add(socketId);
    }

    // Update user mapping
    if (connection.userId) {
      if (!this.userConnections.has(connection.userId)) {
        this.userConnections.set(connection.userId, new Set());
      }
      this.userConnections.get(connection.userId)!.add(socketId);
    }

    console.log(`Connection added: ${socketId} (session: ${connection.sessionId}, user: ${connection.userId})`);
  }

  /**
   * Update connection data
   */
  updateConnection(socketId: string, updates: Partial<Connection>): void {
    const connection = this.connections.get(socketId);
    if (!connection) {
      console.warn(`Attempting to update non-existent connection: ${socketId}`);
      return;
    }

    // Handle session change
    if (updates.sessionId !== undefined && updates.sessionId !== connection.sessionId) {
      // Remove from old session
      if (connection.sessionId) {
        const sessionConnections = this.sessionConnections.get(connection.sessionId);
        if (sessionConnections) {
          sessionConnections.delete(socketId);
          if (sessionConnections.size === 0) {
            this.sessionConnections.delete(connection.sessionId);
          }
        }
      }

      // Add to new session
      if (updates.sessionId) {
        if (!this.sessionConnections.has(updates.sessionId)) {
          this.sessionConnections.set(updates.sessionId, new Set());
        }
        this.sessionConnections.get(updates.sessionId)!.add(socketId);
      }
    }

    // Handle user change
    if (updates.userId !== undefined && updates.userId !== connection.userId) {
      // Remove from old user
      if (connection.userId) {
        const userConnections = this.userConnections.get(connection.userId);
        if (userConnections) {
          userConnections.delete(socketId);
          if (userConnections.size === 0) {
            this.userConnections.delete(connection.userId);
          }
        }
      }

      // Add to new user
      if (updates.userId) {
        if (!this.userConnections.has(updates.userId)) {
          this.userConnections.set(updates.userId, new Set());
        }
        this.userConnections.get(updates.userId)!.add(socketId);
      }
    }

    // Update connection data
    Object.assign(connection, updates);
    this.connections.set(socketId, connection);
  }

  /**
   * Remove a connection
   */
  removeConnection(socketId: string): boolean {
    const connection = this.connections.get(socketId);
    if (!connection) {
      return false;
    }

    // Remove from session mapping
    if (connection.sessionId) {
      const sessionConnections = this.sessionConnections.get(connection.sessionId);
      if (sessionConnections) {
        sessionConnections.delete(socketId);
        if (sessionConnections.size === 0) {
          this.sessionConnections.delete(connection.sessionId);
        }
      }
    }

    // Remove from user mapping
    if (connection.userId) {
      const userConnections = this.userConnections.get(connection.userId);
      if (userConnections) {
        userConnections.delete(socketId);
        if (userConnections.size === 0) {
          this.userConnections.delete(connection.userId);
        }
      }
    }

    // Remove main connection
    this.connections.delete(socketId);

    console.log(`Connection removed: ${socketId}`);
    return true;
  }

  /**
   * Get connection by socket ID
   */
  getConnection(socketId: string): Connection | undefined {
    return this.connections.get(socketId);
  }

  /**
   * Get all connections for a session
   */
  getConnectionsBySession(sessionId: string): Connection[] {
    const socketIds = this.sessionConnections.get(sessionId);
    if (!socketIds) {
      return [];
    }

    const connections: Connection[] = [];
    for (const socketId of socketIds) {
      const connection = this.connections.get(socketId);
      if (connection && connection.connected) {
        connections.push(connection);
      }
    }

    return connections;
  }

  /**
   * Get all connections for a user
   */
  getConnectionsByUserId(userId: string): Connection[] {
    const socketIds = this.userConnections.get(userId);
    if (!socketIds) {
      return [];
    }

    const connections: Connection[] = [];
    for (const socketId of socketIds) {
      const connection = this.connections.get(socketId);
      if (connection && connection.connected) {
        connections.push(connection);
      }
    }

    return connections;
  }

  /**
   * Update last activity for a connection
   */
  updateLastActivity(socketId: string): void {
    const connection = this.connections.get(socketId);
    if (connection) {
      connection.lastActivity = new Date();
      this.connections.set(socketId, connection);
    }
  }

  /**
   * Mark connection as disconnected
   */
  markDisconnected(socketId: string): void {
    const connection = this.connections.get(socketId);
    if (connection) {
      connection.connected = false;
      this.connections.set(socketId, connection);
    }
  }

  /**
   * Clean up stale connections
   */
  cleanupStaleConnections(maxIdleTime: number = 300000): number {
    const now = new Date();
    let cleaned = 0;

    for (const [socketId, connection] of this.connections) {
      const idleTime = now.getTime() - connection.lastActivity.getTime();
      
      if (idleTime > maxIdleTime && !connection.connected) {
        this.removeConnection(socketId);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      console.log(`Cleaned up ${cleaned} stale connections`);
    }

    return cleaned;
  }

  /**
   * Get connection statistics
   */
  getStats(): ConnectionStats {
    const totalConnections = this.connections.size;
    let activeConnections = 0;
    let totalConnectionTime = 0;
    const now = new Date();

    // Count active connections and calculate average connection time
    for (const connection of this.connections.values()) {
      if (connection.connected) {
        activeConnections++;
      }
      totalConnectionTime += now.getTime() - connection.connectedAt.getTime();
    }

    // Build session statistics
    const connectionsBySession: Record<string, number> = {};
    for (const [sessionId, socketIds] of this.sessionConnections) {
      connectionsBySession[sessionId] = socketIds.size;
    }

    // Build user statistics
    const connectionsByUser: Record<string, number> = {};
    for (const [userId, socketIds] of this.userConnections) {
      connectionsByUser[userId] = socketIds.size;
    }

    const averageConnectionTime = totalConnections > 0 
      ? totalConnectionTime / totalConnections 
      : 0;

    return {
      totalConnections,
      activeConnections,
      connectionsBySession,
      connectionsByUser,
      averageConnectionTime
    };
  }

  /**
   * Get all active session IDs
   */
  getActiveSessionIds(): string[] {
    return Array.from(this.sessionConnections.keys());
  }

  /**
   * Get all active user IDs
   */
  getActiveUserIds(): string[] {
    return Array.from(this.userConnections.keys());
  }

  /**
   * Check if session has active connections
   */
  isSessionActive(sessionId: string): boolean {
    const connections = this.getConnectionsBySession(sessionId);
    return connections.length > 0;
  }

  /**
   * Check if user has active connections
   */
  isUserActive(userId: string): boolean {
    const connections = this.getConnectionsByUserId(userId);
    return connections.length > 0;
  }

  /**
   * Get connection count for session
   */
  getSessionConnectionCount(sessionId: string): number {
    const socketIds = this.sessionConnections.get(sessionId);
    return socketIds ? socketIds.size : 0;
  }

  /**
   * Get connection count for user
   */
  getUserConnectionCount(userId: string): number {
    const socketIds = this.userConnections.get(userId);
    return socketIds ? socketIds.size : 0;
  }

  /**
   * Get active connection count (alias for compatibility)
   */
  getActiveConnectionCount(): number {
    return this.getStats().activeConnections;
  }

  /**
   * Close all connections
   */
  closeAllConnections(): void {
    for (const connection of this.connections.values()) {
      connection.connected = false;
    }
    console.log('All connections marked as closed');
  }

  /**
   * Cleanup all connections and mappings
   */
  cleanup(): void {
    this.connections.clear();
    this.sessionConnections.clear();
    this.userConnections.clear();
    console.log('Connection manager cleaned up');
  }

  /**
   * Export connection data for debugging
   */
  exportConnections(): any {
    const connections = Array.from(this.connections.entries()).map(([socketId, connection]) => ({
      ...connection,
      socketId: socketId,
      connectedAt: connection.connectedAt.toISOString(),
      lastActivity: connection.lastActivity.toISOString()
    }));

    return {
      connections,
      sessionMappings: Object.fromEntries(
        Array.from(this.sessionConnections.entries()).map(([sessionId, socketIds]) => [
          sessionId,
          Array.from(socketIds)
        ])
      ),
      userMappings: Object.fromEntries(
        Array.from(this.userConnections.entries()).map(([userId, socketIds]) => [
          userId,
          Array.from(socketIds)
        ])
      ),
      stats: this.getStats()
    };
  }
}