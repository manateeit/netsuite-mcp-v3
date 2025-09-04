import { BaseAgent, BaseAgentDependencies } from './base-agent.js';
import {
  AgentMessage,
  AgentResponse,
  AgentConfig
} from '../types/agent.types.js';

export interface SchemaRequest {
  type: 'discover' | 'describe' | 'suggest';
  target?: string; // Record type, table name, etc.
  includeCustomFields?: boolean;
  includeRelationships?: boolean;
  depth?: number; // For relationship traversal
}

export interface SchemaInfo {
  recordType: string;
  tableName?: string;
  displayName?: string;
  fields: FieldInfo[];
  relationships?: RelationshipInfo[];
  customFields?: CustomFieldInfo[];
  permissions?: PermissionInfo;
  metadata?: Record<string, any>;
}

export interface FieldInfo {
  name: string;
  id?: string;
  type: string;
  label?: string;
  description?: string;
  required?: boolean;
  readonly?: boolean;
  length?: number;
  precision?: number;
  scale?: number;
  defaultValue?: any;
  selectOptions?: SelectOption[];
  validation?: ValidationRule[];
}

export interface CustomFieldInfo extends FieldInfo {
  scriptId: string;
  recordType: string;
  fieldType: string;
  isFormula?: boolean;
  formulaText?: string;
  access?: {
    search: boolean;
    view: boolean;
    edit: boolean;
  };
}

export interface RelationshipInfo {
  name: string;
  type: 'one-to-one' | 'one-to-many' | 'many-to-one' | 'many-to-many';
  relatedRecord: string;
  foreignKey?: string;
  description?: string;
}

export interface SelectOption {
  value: string;
  text: string;
  inactive?: boolean;
}

export interface ValidationRule {
  type: string;
  message: string;
  parameters?: Record<string, any>;
}

export interface PermissionInfo {
  view: boolean;
  edit: boolean;
  create: boolean;
  delete: boolean;
  restrictions?: string[];
}

export interface SchemaSuggestion {
  type: 'table' | 'field' | 'query';
  suggestion: string;
  confidence: number;
  reason: string;
  example?: string;
}

export class SchemaAgent extends BaseAgent {
  private schemaCache: Map<string, { schema: SchemaInfo, timestamp: number }> = new Map();
  private readonly schemaCacheTTL = 30 * 60 * 1000; // 30 minutes
  
  // Common NetSuite record types and their table mappings
  private readonly recordTypeMapping = new Map<string, string>([
    ['customer', 'customer'],
    ['vendor', 'vendor'],
    ['item', 'item'],
    ['employee', 'employee'],
    ['transaction', 'transaction'],
    ['contact', 'contact'],
    ['lead', 'lead'],
    ['opportunity', 'opportunity'],
    ['case', 'supportcase'],
    ['project', 'job'],
    ['task', 'task'],
    ['event', 'calendarevent'],
    ['file', 'file'],
    ['folder', 'folder']
  ]);

  constructor(
    config: AgentConfig,
    dependencies: BaseAgentDependencies
  ) {
    super(config, dependencies);
  }

  protected async doInitialize(): Promise<void> {
    console.log('Initializing SchemaAgent...');
    
    // Test connections to ensure we can fetch schema information
    let suiteQLTest: PromiseSettledResult<any> | null = null;
    let restTest: PromiseSettledResult<any> | null = null;
    
    if (this.suiteQLClient) {
      suiteQLTest = await Promise.allSettled([this.suiteQLClient.testConnection()]).then(results => results[0]);
    }
    if (this.restClient) {
      restTest = await Promise.allSettled([this.restClient.testConnection()]).then(results => results[0]);
    }

    if (suiteQLTest?.status === 'rejected' && restTest?.status === 'rejected') {
      throw new Error('Cannot initialize SchemaAgent: both SuiteQL and REST connections failed');
    }
    
    if (!this.suiteQLClient && !this.restClient) {
      throw new Error('Cannot initialize SchemaAgent: no NetSuite clients available');
    }

    // Pre-cache common schema information
    await this.precacheCommonSchemas();

    console.log('SchemaAgent initialized successfully');
  }

  protected async doProcessMessage(message: AgentMessage): Promise<AgentResponse> {
    try {
      const request = this.parseSchemaRequest(message);
      let result: any;
      
      switch (request.type) {
        case 'discover':
          result = await this.discoverSchema(request);
          break;
        case 'describe':
          result = await this.describeSchema(request);
          break;
        case 'suggest':
          result = await this.suggestSchema(request);
          break;
        default:
          throw new Error(`Unknown schema request type: ${request.type}`);
      }
      
      return this.createResponse('schema_result', {
        requestType: request.type,
        result
      }, true, 0.85);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      
      return this.createResponse('schema_error', {
        error: errorMessage,
        requestType: message.content?.type || 'unknown'
      }, false);
    }
  }

  protected async doHealthCheck(): Promise<boolean> {
    try {
      // Test by fetching schema for a basic record type
      await this.getRecordSchema('customer');
      return true;
    } catch (error) {
      console.error('SchemaAgent health check failed:', error);
      return false;
    }
  }

  protected async doCleanup(): Promise<void> {
    this.schemaCache.clear();
    console.log('SchemaAgent cleaned up');
  }

  /**
   * Discover available schemas/record types
   */
  private async discoverSchema(request: SchemaRequest): Promise<{
    recordTypes: string[];
    customRecordTypes: any[];
    totalCount: number;
  }> {
    // Get standard record types
    const standardRecordTypes = Array.from(this.recordTypeMapping.keys());
    
    // Get custom record types
    const customRecordTypes = await this.getCustomRecordTypes();
    
    return {
      recordTypes: standardRecordTypes,
      customRecordTypes,
      totalCount: standardRecordTypes.length + customRecordTypes.length
    };
  }

  /**
   * Describe a specific schema
   */
  private async describeSchema(request: SchemaRequest): Promise<SchemaInfo> {
    if (!request.target) {
      throw new Error('Target record type required for describe operation');
    }
    
    return await this.getRecordSchema(request.target, {
      includeCustomFields: request.includeCustomFields,
      includeRelationships: request.includeRelationships
    });
  }

  /**
   * Suggest schemas based on query context
   */
  private async suggestSchema(request: SchemaRequest): Promise<SchemaSuggestion[]> {
    const suggestions: SchemaSuggestion[] = [];
    const context = request.target || '';
    
    // Get conversation context for better suggestions
    const conversationContext = this.getConversationContext(request.target || 'unknown');
    const recentQueries = conversationContext?.queryHistory?.slice(-5) || [];
    
    // Suggest based on context keywords
    const contextLower = context.toLowerCase();
    
    if (contextLower.includes('customer') || contextLower.includes('client')) {
      suggestions.push({
        type: 'table',
        suggestion: 'customer',
        confidence: 0.9,
        reason: 'Context mentions customers',
        example: 'SELECT id, companyname, email FROM customer'
      });
      
      suggestions.push({
        type: 'field',
        suggestion: 'companyname, email, phone',
        confidence: 0.8,
        reason: 'Common customer fields',
        example: 'customer.companyname, customer.email'
      });
    }
    
    if (contextLower.includes('sales') || contextLower.includes('order')) {
      suggestions.push({
        type: 'table',
        suggestion: 'transaction',
        confidence: 0.85,
        reason: 'Context mentions sales/orders',
        example: 'SELECT * FROM transaction WHERE type = \'SalesOrd\''
      });
    }
    
    if (contextLower.includes('item') || contextLower.includes('product')) {
      suggestions.push({
        type: 'table',
        suggestion: 'item',
        confidence: 0.9,
        reason: 'Context mentions items/products',
        example: 'SELECT itemid, displayname FROM item WHERE isinactive = \'F\''
      });
    }
    
    // Suggest based on recent queries
    if (recentQueries.length > 0) {
      const recentTables = this.extractTablesFromQueries(recentQueries.map((q: any) => q.query));
      recentTables.forEach(table => {
        suggestions.push({
          type: 'table',
          suggestion: table,
          confidence: 0.7,
          reason: 'Used in recent queries',
          example: `SELECT * FROM ${table}`
        });
      });
    }
    
    // Sort by confidence
    return suggestions.sort((a, b) => b.confidence - a.confidence).slice(0, 10);
  }

  /**
   * Get schema information for a record type
   */
  private async getRecordSchema(
    recordType: string,
    options: {
      includeCustomFields?: boolean;
      includeRelationships?: boolean;
    } = {}
  ): Promise<SchemaInfo> {
    const cacheKey = `${recordType}_${JSON.stringify(options)}`;
    
    // Check cache
    const cached = this.schemaCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < this.schemaCacheTTL) {
      return cached.schema;
    }
    
    let schema: SchemaInfo;
    
    try {
      // Try REST API metadata first
      schema = await this.getRestMetadata(recordType);
    } catch (error) {
      console.warn(`REST metadata failed for ${recordType}, trying SuiteQL:`, error);
      schema = await this.getSuiteQLMetadata(recordType);
    }
    
    // Add custom fields if requested
    if (options.includeCustomFields) {
      try {
        schema.customFields = await this.getCustomFieldsForRecord(recordType);
      } catch (error) {
        console.warn(`Failed to get custom fields for ${recordType}:`, error);
      }
    }
    
    // Add relationships if requested
    if (options.includeRelationships) {
      schema.relationships = await this.getRelationshipsForRecord(recordType);
    }
    
    // Cache the result
    this.schemaCache.set(cacheKey, {
      schema,
      timestamp: Date.now()
    });
    
    return schema;
  }

  /**
   * Get metadata using REST API
   */
  private async getRestMetadata(recordType: string): Promise<SchemaInfo> {
    if (!this.restClient) {
      throw new Error('REST client not available');
    }
    const metadata = await this.restClient.getMetadata(recordType);
    
    const fields: FieldInfo[] = [];
    
    // Parse REST metadata fields
    if (metadata.fields) {
      for (const field of metadata.fields) {
        fields.push({
          name: field.name || field.id,
          id: field.id,
          type: field.type || 'string',
          label: field.label,
          description: field.help,
          required: field.mandatory,
          readonly: field.readonly,
          length: field.maxlength,
          selectOptions: field.values?.map((v: any) => ({
            value: v.value,
            text: v.text,
            inactive: v.inactive
          }))
        });
      }
    }
    
    return {
      recordType,
      displayName: metadata.label || recordType,
      fields,
      metadata: {
        source: 'rest',
        ...metadata
      }
    };
  }

  /**
   * Get metadata using SuiteQL queries
   */
  private async getSuiteQLMetadata(recordType: string): Promise<SchemaInfo> {
    // This is a simplified version - NetSuite doesn't provide complete
    // metadata through SuiteQL, so we'll use some known field mappings
    const tableName = this.recordTypeMapping.get(recordType) || recordType;
    
    // Get basic information by querying the table structure
    // Note: This is limited as SuiteQL doesn't provide full metadata
    let fields: FieldInfo[] = [];
    
    try {
      // Try to get a sample record to infer field types
      const sampleQuery = `SELECT * FROM ${tableName} WHERE rownum = 1`;
      if (!this.suiteQLClient) {
        throw new Error('SuiteQL client not available');
      }
      const result = await this.suiteQLClient.executeQuery(sampleQuery, 1);
      
      if (result.items && result.items.length > 0) {
        const sample = result.items[0];
        fields = Object.keys(sample).map(key => ({
          name: key,
          type: this.inferFieldType(sample[key]),
          label: this.formatFieldLabel(key)
        }));
      }
    } catch (error) {
      console.warn(`Could not get sample data for ${tableName}:`, error);
      
      // Fallback to common fields for known record types
      fields = this.getCommonFieldsForRecordType(recordType);
    }
    
    return {
      recordType,
      tableName,
      displayName: this.formatFieldLabel(recordType),
      fields,
      metadata: {
        source: 'suiteql',
        inferred: true
      }
    };
  }

  /**
   * Get custom fields for a record type
   */
  private async getCustomFieldsForRecord(recordType: string): Promise<CustomFieldInfo[]> {
    try {
      if (!this.suiteQLClient) {
        throw new Error('SuiteQL client not available');
      }
      const customFields = await this.suiteQLClient.getCustomFields(recordType);
      
      return customFields.map(field => ({
        name: field.scriptid,
        scriptId: field.scriptid,
        id: field.internalid,
        type: field.fieldtype,
        label: field.label,
        description: field.description,
        recordType: field.recordtype,
        fieldType: field.fieldtype,
        required: field.mandatory === 'T',
        isFormula: field.fieldtype === 'formula',
        formulaText: field.formulatext,
        access: {
          search: field.globalsearch === 'T',
          view: field.displaytype !== 'hidden',
          edit: field.displaytype === 'normal'
        }
      }));
    } catch (error) {
      console.warn(`Failed to get custom fields for ${recordType}:`, error);
      return [];
    }
  }

  /**
   * Get custom record types
   */
  private async getCustomRecordTypes(): Promise<any[]> {
    try {
      if (!this.suiteQLClient) {
        throw new Error('SuiteQL client not available');
      }
      return await this.suiteQLClient.getCustomRecordTypes();
    } catch (error) {
      console.warn('Failed to get custom record types:', error);
      return [];
    }
  }

  /**
   * Get relationships for a record type (simplified)
   */
  private async getRelationshipsForRecord(recordType: string): Promise<RelationshipInfo[]> {
    // This is a simplified implementation
    // In a full implementation, you'd query NetSuite's relationship metadata
    const relationships: RelationshipInfo[] = [];
    
    switch (recordType) {
      case 'customer':
        relationships.push(
          {
            name: 'transactions',
            type: 'one-to-many',
            relatedRecord: 'transaction',
            foreignKey: 'entity',
            description: 'Customer transactions'
          },
          {
            name: 'contacts',
            type: 'one-to-many',
            relatedRecord: 'contact',
            foreignKey: 'company',
            description: 'Customer contacts'
          }
        );
        break;
      case 'item':
        relationships.push(
          {
            name: 'transactionlines',
            type: 'one-to-many',
            relatedRecord: 'transactionline',
            foreignKey: 'item',
            description: 'Item transaction lines'
          }
        );
        break;
    }
    
    return relationships;
  }

  /**
   * Parse schema request from message
   */
  private parseSchemaRequest(message: AgentMessage): SchemaRequest {
    const content = message.content;
    
    if (typeof content === 'string') {
      // Try to parse natural language request
      return this.parseNaturalLanguageSchemaRequest(content);
    }
    
    if (typeof content === 'object' && content !== null) {
      return {
        type: content.type || 'describe',
        target: content.target,
        includeCustomFields: content.includeCustomFields,
        includeRelationships: content.includeRelationships,
        depth: content.depth
      };
    }
    
    throw new Error('Invalid schema request format');
  }

  /**
   * Parse natural language schema request
   */
  private parseNaturalLanguageSchemaRequest(query: string): SchemaRequest {
    const lowerQuery = query.toLowerCase();
    
    if (lowerQuery.includes('what') && (lowerQuery.includes('fields') || lowerQuery.includes('columns'))) {
      const target = this.extractRecordTypeFromQuery(query);
      return {
        type: 'describe',
        target,
        includeCustomFields: lowerQuery.includes('custom')
      };
    }
    
    if (lowerQuery.includes('list') && lowerQuery.includes('tables')) {
      return { type: 'discover' };
    }
    
    if (lowerQuery.includes('suggest') || lowerQuery.includes('recommend')) {
      return {
        type: 'suggest',
        target: query
      };
    }
    
    // Default to describe with extracted target
    return {
      type: 'describe',
      target: this.extractRecordTypeFromQuery(query)
    };
  }

  /**
   * Extract record type from query
   */
  private extractRecordTypeFromQuery(query: string): string | undefined {
    const lowerQuery = query.toLowerCase();
    
    for (const [recordType, tableName] of this.recordTypeMapping) {
      if (lowerQuery.includes(recordType) || lowerQuery.includes(tableName)) {
        return recordType;
      }
    }
    
    return undefined;
  }

  /**
   * Extract tables from SQL queries
   */
  private extractTablesFromQueries(queries: string[]): string[] {
    const tables = new Set<string>();
    
    for (const query of queries) {
      const fromMatch = query.match(/FROM\s+([\w]+)/i);
      if (fromMatch) {
        tables.add(fromMatch[1].toLowerCase());
      }
      
      const joinMatches = query.matchAll(/JOIN\s+([\w]+)/gi);
      for (const match of joinMatches) {
        tables.add(match[1].toLowerCase());
      }
    }
    
    return Array.from(tables);
  }

  /**
   * Infer field type from value
   */
  private inferFieldType(value: any): string {
    if (value === null || value === undefined) return 'string';
    if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'decimal';
    if (typeof value === 'boolean') return 'boolean';
    if (value instanceof Date) return 'datetime';
    if (typeof value === 'string') {
      if (/^\d{4}-\d{2}-\d{2}/.test(value)) return 'date';
      if (/^\d+$/.test(value)) return 'integer';
      if (/^\d*\.\d+$/.test(value)) return 'decimal';
    }
    return 'string';
  }

  /**
   * Format field name as label
   */
  private formatFieldLabel(fieldName: string): string {
    return fieldName
      .split(/[_\s]+/)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');
  }

  /**
   * Get common fields for known record types
   */
  private getCommonFieldsForRecordType(recordType: string): FieldInfo[] {
    const commonFields: Record<string, FieldInfo[]> = {
      customer: [
        { name: 'id', type: 'integer', label: 'Internal ID', readonly: true },
        { name: 'companyname', type: 'string', label: 'Company Name', required: true },
        { name: 'email', type: 'string', label: 'Email' },
        { name: 'phone', type: 'string', label: 'Phone' },
        { name: 'isinactive', type: 'boolean', label: 'Is Inactive' }
      ],
      item: [
        { name: 'id', type: 'integer', label: 'Internal ID', readonly: true },
        { name: 'itemid', type: 'string', label: 'Item ID', required: true },
        { name: 'displayname', type: 'string', label: 'Display Name' },
        { name: 'salesdescription', type: 'string', label: 'Sales Description' },
        { name: 'isinactive', type: 'boolean', label: 'Is Inactive' }
      ],
      transaction: [
        { name: 'id', type: 'integer', label: 'Internal ID', readonly: true },
        { name: 'tranid', type: 'string', label: 'Transaction ID' },
        { name: 'type', type: 'string', label: 'Transaction Type' },
        { name: 'entity', type: 'integer', label: 'Customer/Vendor' },
        { name: 'amount', type: 'decimal', label: 'Amount' },
        { name: 'trandate', type: 'date', label: 'Date' }
      ]
    };
    
    return commonFields[recordType] || [
      { name: 'id', type: 'integer', label: 'Internal ID', readonly: true },
      { name: 'name', type: 'string', label: 'Name' },
      { name: 'isinactive', type: 'boolean', label: 'Is Inactive' }
    ];
  }

  /**
   * Pre-cache common schemas for performance
   */
  private async precacheCommonSchemas(): Promise<void> {
    const commonTypes = ['customer', 'item', 'transaction', 'vendor', 'employee'];
    
    for (const recordType of commonTypes) {
      try {
        await this.getRecordSchema(recordType, { includeCustomFields: false });
      } catch (error) {
        console.warn(`Failed to precache schema for ${recordType}:`, error);
      }
    }
    
    console.log(`Precached schema information for ${commonTypes.length} record types`);
  }
}
