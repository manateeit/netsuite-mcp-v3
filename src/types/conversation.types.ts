export interface Conversation {
  id: string;
  userId: string;
  sessionId: string;
  title?: string;
  status: 'active' | 'completed' | 'archived';
  createdAt: Date;
  updatedAt: Date;
  metadata?: Record<string, any>;
}

export interface Message {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'agent' | 'system';
  content: string;
  messageType: 'text' | 'query' | 'result' | 'error' | 'clarification';
  agentId?: string;
  createdAt: Date;
  metadata?: Record<string, any>;
  parentMessageId?: string;
}

export interface StreamingResponse {
  type: 'start' | 'chunk' | 'complete' | 'error';
  queryId?: string;
  data?: any;
  progress?: number;
  totalResults?: number;
  error?: string;
  timestamp: number;
}

export interface ConversationRequest {
  userId: string;
  initialMessage?: string;
  context?: Record<string, any>;
}

export interface MessageRequest {
  sessionId: string;
  message: string;
  messageType?: 'query' | 'followup' | 'clarification';
  streaming?: boolean;
}

export interface ConversationSummary {
  id: string;
  userId?: string;
  sessionId?: string;
  messageCount: number;
  queryCount?: number;
  avgResponseTime?: number;
  topIntents?: string[];
  createdAt: Date;
  updatedAt: Date;
  lastActivity: Date;
  lastMessage?: string;
  metadata: ConversationMetadata;
  userSatisfaction?: number;
}

// Enhanced server types
export enum MessageRole {
  USER = 'user',
  ASSISTANT = 'assistant', 
  SYSTEM = 'system'
}

export interface ConversationMessage {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  timestamp: Date;
  metadata: Record<string, any>;
}

export interface ConversationMetadata {
  messageCount: number;
  lastActivity: Date;
  nlpStats?: {
    intentConfidence: number;
    entityCount: number;
  };
  processingTime?: number;
  error?: string;
}

export interface ConversationContext {
  sessionId: string;
  previousQueries: string[];
  mentionedEntities: any[];
  userId?: string;
  currentRecordType?: string;
}