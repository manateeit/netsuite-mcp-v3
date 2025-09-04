/**
 * NLP Pipeline Types and Interfaces
 * Defines types for natural language processing components
 */

export interface IntentClassification {
  intent: IntentType;
  confidence: number;
  patterns: string[];
  metadata?: Record<string, any>;
}

export enum IntentType {
  QUERY = 'query',
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  COUNT = 'count',
  SEARCH = 'search',
  HELP = 'help',
  CONTEXT = 'context',
  SCHEMA = 'schema',
  GREETING = 'greeting',
  UNKNOWN = 'unknown'
}

export interface EntityExtraction {
  entities: Entity[];
  confidence: number;
  ambiguousTerms: string[];
}

export interface Entity {
  type: EntityType;
  value: string;
  normalizedValue: string;
  confidence: number;
  position: {
    start: number;
    end: number;
  };
  metadata?: Record<string, any>;
}

export enum EntityType {
  RECORD_TYPE = 'record_type',
  FIELD_NAME = 'field_name',
  FIELD_VALUE = 'field_value',
  DATE = 'date',
  NUMBER = 'number',
  BOOLEAN = 'boolean',
  OPERATOR = 'operator',
  SORT_ORDER = 'sort_order',
  LIMIT = 'limit',
  CUSTOMER = 'customer',
  VENDOR = 'vendor',
  EMPLOYEE = 'employee',
  ITEM = 'item',
  TRANSACTION = 'transaction'
}

export interface QueryGeneration {
  suiteql: string;
  parameters: Record<string, any>;
  confidence: number;
  template: string;
  requiredFields: string[];
  warnings: string[];
}

export interface QueryTemplate {
  name: string;
  intent: IntentType;
  pattern: RegExp;
  template: string;
  requiredEntities: EntityType[];
  examples: string[];
  description: string;
}

export interface NLPResult {
  originalQuery: string;
  intent: IntentClassification;
  entities: EntityExtraction;
  query?: QueryGeneration;
  response: string;
  suggestions?: string[];
  errors?: string[];
  processingTime: number;
}

export interface TrainingExample {
  input: string;
  intent: IntentType;
  entities: TrainingEntity[];
  expectedQuery?: string;
  metadata?: Record<string, any>;
}

export interface TrainingEntity {
  type: EntityType;
  value: string;
  start: number;
  end: number;
}

export interface NLPConfig {
  intentThreshold: number;
  entityThreshold: number;
  maxQueryLength: number;
  enableContextAwareness: boolean;
  debugMode: boolean;
}

export interface ConversationContext {
  previousQueries: string[];
  mentionedEntities: Entity[];
  currentRecordType?: string;
  userPreferences?: Record<string, any>;
  sessionId: string;
}

export interface ResponseTemplate {
  intent: IntentType;
  success: string[];
  error: string[];
  suggestions: string[];
  followUp: string[];
}