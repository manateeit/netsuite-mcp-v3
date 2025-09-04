import { jest } from '@jest/globals';

// Mock environment variables
process.env.NODE_ENV = 'test';
process.env.NETSUITE_ACCOUNT_ID = 'test-account';
process.env.NETSUITE_CONSUMER_KEY = 'test-consumer-key';
process.env.NETSUITE_CONSUMER_SECRET = 'test-consumer-secret';
process.env.NETSUITE_TOKEN_ID = 'test-token-id';
process.env.NETSUITE_TOKEN_SECRET = 'test-token-secret';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test_db';
process.env.REDIS_URL = 'redis://localhost:6379/1';
process.env.DISABLE_AUTH = 'true';
process.env.API_KEY = 'test-api-key';

// Global test timeout
jest.setTimeout(30000);

// Mock console methods to reduce noise during tests
const originalConsoleLog = console.log;
const originalConsoleError = console.error;
const originalConsoleWarn = console.warn;

beforeEach(() => {
  console.log = jest.fn();
  console.error = jest.fn();
  console.warn = jest.fn();
});

afterEach(() => {
  console.log = originalConsoleLog;
  console.error = originalConsoleError;
  console.warn = originalConsoleWarn;
  jest.clearAllMocks();
});

// Mock external dependencies
jest.mock('ioredis', () => {
  return jest.fn().mockImplementation(() => ({
    connect: jest.fn().mockResolvedValue(undefined),
    disconnect: jest.fn().mockResolvedValue(undefined),
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue('OK'),
    del: jest.fn().mockResolvedValue(1),
    flushall: jest.fn().mockResolvedValue('OK'),
    on: jest.fn(),
    off: jest.fn(),
    status: 'ready'
  }));
});

jest.mock('pg', () => ({
  Pool: jest.fn().mockImplementation(() => ({
    connect: jest.fn().mockResolvedValue({
      query: jest.fn().mockResolvedValue({ rows: [], rowCount: 0 }),
      release: jest.fn()
    }),
    query: jest.fn().mockResolvedValue({ rows: [], rowCount: 0 }),
    end: jest.fn().mockResolvedValue(undefined),
    on: jest.fn()
  }))
}));

// Mock Socket.io
jest.mock('socket.io', () => ({
  Server: jest.fn().mockImplementation(() => ({
    on: jest.fn(),
    emit: jest.fn(),
    to: jest.fn().mockReturnThis(),
    use: jest.fn(),
    close: jest.fn(),
    sockets: {
      sockets: new Map()
    }
  }))
}));

// Mock axios for NetSuite client
jest.mock('axios', () => ({
  create: jest.fn(() => ({
    get: jest.fn().mockResolvedValue({ data: {} }),
    post: jest.fn().mockResolvedValue({ data: {} }),
    put: jest.fn().mockResolvedValue({ data: {} }),
    delete: jest.fn().mockResolvedValue({ data: {} }),
    interceptors: {
      request: { use: jest.fn() },
      response: { use: jest.fn() }
    }
  })),
  isAxiosError: jest.fn(() => false)
}));

// Mock FastMCP
jest.mock('fastmcp', () => ({
  FastMCP: jest.fn().mockImplementation(() => ({
    addTool: jest.fn(),
    start: jest.fn().mockResolvedValue(undefined),
    stop: jest.fn().mockResolvedValue(undefined)
  }))
}));

// Export test utilities
export const mockNetSuiteResponse = (data: any) => {
  return {
    items: Array.isArray(data) ? data : [data],
    count: Array.isArray(data) ? data.length : 1,
    hasMore: false,
    offset: 0,
    totalResults: Array.isArray(data) ? data.length : 1
  };
};

export const createMockAgent = () => {
  return {
    id: 'test-agent',
    type: 'query',
    initialize: jest.fn().mockResolvedValue(undefined),
    processMessage: jest.fn().mockResolvedValue({
      id: 'response-1',
      type: 'query_result',
      data: { message: 'Mock response' },
      success: true,
      timestamp: Date.now()
    }),
    cleanup: jest.fn().mockResolvedValue(undefined),
    healthCheck: jest.fn().mockResolvedValue(true),
    on: jest.fn(),
    off: jest.fn(),
    emit: jest.fn()
  };
};

export const createMockConversation = () => {
  return {
    id: 'conv-123',
    userId: 'user-123',
    sessionId: 'session-123',
    title: 'Test Conversation',
    status: 'active' as const,
    createdAt: new Date(),
    updatedAt: new Date(),
    metadata: {}
  };
};

export const createMockMessage = () => {
  return {
    id: 'msg-123',
    conversationId: 'conv-123',
    role: 'user' as const,
    content: 'Test message',
    messageType: 'text' as const,
    createdAt: new Date(),
    metadata: {}
  };
};

// Database test helpers
export const setupTestDatabase = async () => {
  // Mock database setup for tests
  return {
    query: jest.fn().mockResolvedValue({ rows: [], rowCount: 0 }),
    cleanup: jest.fn().mockResolvedValue(undefined)
  };
};

export const cleanupTestDatabase = async () => {
  // Mock cleanup for tests
  return Promise.resolve();
};