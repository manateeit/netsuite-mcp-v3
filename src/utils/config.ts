import config from 'config';
import type { StringValue } from 'ms';

export { config };

export interface ServerConfig {
  http: {
    port: number;
    host: string;
    cors: {
      enabled: boolean;
      origins: string[];
      methods: string[];
      allowedHeaders: string[];
    };
    compression: boolean;
    requestSizeLimit: string;
  };
  websocket: {
    port: number;
    heartbeat: number;
    compression: boolean;
    maxConnections: number;
  };
  mcp: {
    name: string;
    version: string;
    stdio: { enabled: boolean };
    http: { enabled: boolean; port: number };
  };
}

export interface DatabaseConfig {
  host: string;
  port: number;
  name: string;
  username: string;
  password: string;
  ssl: boolean;
  maxConnections: number;
  connectionTimeout: number;
  idleTimeout: number;
}

export interface RedisConfig {
  host: string;
  port: number;
  database: number;
  password: string;
  keyPrefix: string;
  ttl: number;
  maxRetries: number;
}

export interface NetSuiteConfig {
  apiTimeout: number;
  maxRetries: number;
  connectionPoolSize: number;
  rateLimits: {
    queriesPerMinute: number;
    queriesPerHour: number;
  };
}

export interface NLPConfig {
  confidenceThreshold: number;
  maxTokens: number;
  enableCaching: boolean;
  languages: string[];
  models: {
    intent: { enabled: boolean; threshold: number };
    entity: { enabled: boolean; threshold: number };
  };
}

export interface SecurityConfig {
  jwt: {
    secret: string;
    expiresIn: StringValue | number;
    refreshExpiresIn: StringValue | number;
  };
  apiKeys: {
    enabled: boolean;
    headerName: string;
  };
  rateLimiting: {
    enabled: boolean;
    windowMs: number;
    maxRequests: number;
    skipSuccessfulRequests: boolean;
  };
  helmet: {
    enabled: boolean;
    contentSecurityPolicy: any;
  };
}

export interface LoggingConfig {
  level: string;
  format: string;
  file: {
    enabled: boolean;
    filename: string;
    maxSize: string;
    maxFiles: number;
  };
  console: {
    enabled: boolean;
    colorize: boolean;
  };
}

export interface AppConfig {
  server: ServerConfig;
  database: DatabaseConfig;
  redis: RedisConfig;
  netsuite: NetSuiteConfig;
  nlp: NLPConfig;
  security: SecurityConfig;
  logging: LoggingConfig;
  agents: Record<string, any>;
  monitoring: {
    enabled: boolean;
    metricsPath: string;
    healthPath: string;
    interval: number;
  };
  cache: {
    enabled: boolean;
    defaultTTL: number;
    maxSize: number;
    queries: { enabled: boolean; ttl: number };
    schema: { enabled: boolean; ttl: number };
    conversations: { enabled: boolean; ttl: number };
  };
}

// Create configuration getter with type safety
export const getConfig = (): AppConfig => {
  return {
    server: config.get('server'),
    database: config.get('database'),
    redis: config.get('redis'),
    netsuite: config.get('netsuite'),
    nlp: config.get('nlp'),
    security: config.get('security'),
    logging: config.get('logging'),
    agents: config.get('agents'),
    monitoring: config.get('monitoring'),
    cache: config.get('cache'),
  };
};

// Environment-specific configuration overrides
export const getNetSuiteCredentials = () => {
  return {
    accountId: process.env.NETSUITE_ACCOUNT_ID!,
    consumerKey: process.env.NETSUITE_CONSUMER_KEY!,
    consumerSecret: process.env.NETSUITE_CONSUMER_SECRET!,
    tokenId: process.env.NETSUITE_TOKEN_ID!,
    tokenSecret: process.env.NETSUITE_TOKEN_SECRET!,
  };
};

export const getDatabaseUrl = (): string => {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }

  const dbConfig = config.get<DatabaseConfig>('database');
  return `postgresql://${dbConfig.username}:${dbConfig.password}@${dbConfig.host}:${dbConfig.port}/${dbConfig.name}`;
};

export const getRedisUrl = (): string => {
  if (process.env.REDIS_URL) {
    return process.env.REDIS_URL;
  }

  const redisConfig = config.get<RedisConfig>('redis');
  const auth = redisConfig.password ? `:${redisConfig.password}@` : '';
  return `redis://${auth}${redisConfig.host}:${redisConfig.port}/${redisConfig.database}`;
};

// Configuration validation
export const validateConfig = (): void => {
  const requiredEnvVars = [
    'NETSUITE_ACCOUNT_ID',
    'NETSUITE_CONSUMER_KEY',
    'NETSUITE_CONSUMER_SECRET',
    'NETSUITE_TOKEN_ID',
    'NETSUITE_TOKEN_SECRET',
  ];

  const missingEnvVars = requiredEnvVars.filter(varName => !process.env[varName]);
  if (missingEnvVars.length > 0) {
    throw new Error(`Missing required environment variables: ${missingEnvVars.join(', ')}`);
  }

  // Validate critical configuration values
  const appConfig = getConfig();
  
  if (appConfig.server.http.port < 1000 || appConfig.server.http.port > 65535) {
    throw new Error('HTTP port must be between 1000 and 65535');
  }

  if (appConfig.server.websocket.port < 1000 || appConfig.server.websocket.port > 65535) {
    throw new Error('WebSocket port must be between 1000 and 65535');
  }

  if (appConfig.nlp.confidenceThreshold < 0 || appConfig.nlp.confidenceThreshold > 1) {
    throw new Error('NLP confidence threshold must be between 0 and 1');
  }
};