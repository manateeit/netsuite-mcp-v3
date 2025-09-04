export type AgentType = 'query' | 'schema' | 'validation' | 'orchestrator';

export interface AgentMessage {
  id: string;
  type: string;
  content: any;
  sessionId: string;
  userId?: string;
  timestamp: number;
  metadata?: Record<string, any>;
}

export interface AgentResponse {
  id: string;
  type: string;
  data: any;
  success: boolean;
  error?: string;
  confidence?: number;
  timestamp: number;
  processingTimeMs?: number;
  metadata?: Record<string, any>;
}

export interface AgentCapability {
  name: string;
  description: string;
  inputTypes: string[];
  outputTypes: string[];
  confidence: number;
}

export interface AgentConfig {
  id: string;
  type: AgentType;
  name: string;
  description: string;
  capabilities: AgentCapability[];
  enabled: boolean;
  timeout: number;
  maxRetries: number;
  metadata?: Record<string, any>;
}

export interface TaskExecution {
  id: string;
  agentId: string;
  sessionId: string;
  startTime: number;
  endTime?: number;
  status: 'pending' | 'running' | 'completed' | 'failed';
  input: AgentMessage;
  output?: AgentResponse;
  error?: string;
}

export interface ConversationContext {
  sessionId: string;
  userId: string;
  messages: AgentMessage[];
  entities: Map<string, ExtractedEntity>;
  queryHistory: QueryExecution[];
  userPreferences: UserPreferences;
  currentIntent?: string;
  lastUpdate: number;
}

export interface ExtractedEntity {
  type: string;
  value: string;
  confidence: number;
  position?: {
    start: number;
    end: number;
  };
  metadata?: Record<string, any>;
}

export interface QueryExecution {
  id: string;
  query: string;
  type: 'suiteql' | 'rest' | 'hybrid';
  executionTime: number;
  resultCount: number;
  success: boolean;
  timestamp: number;
  cacheKey?: string;
}

export interface UserPreferences {
  defaultLimit: number;
  dateFormat: string;
  timezone: string;
  language: string;
  favoriteQueries: string[];
  notificationSettings: Record<string, boolean>;
}