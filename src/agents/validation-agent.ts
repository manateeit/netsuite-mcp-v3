import { BaseAgent, BaseAgentDependencies } from './base-agent.js';
import {
  AgentMessage,
  AgentResponse,
  AgentConfig
} from '../types/agent.types.js';

export interface ValidationRequest {
  type: 'query' | 'data' | 'schema' | 'permissions';
  target: any; // Query string, data object, schema definition, etc.
  context?: {
    recordType?: string;
    operation?: 'create' | 'read' | 'update' | 'delete';
    userId?: string;
    sessionId?: string;
  };
  strictMode?: boolean;
}

export interface ValidationResult {
  isValid: boolean;
  confidence: number;
  errors: ValidationError[];
  warnings: ValidationWarning[];
  suggestions: ValidationSuggestion[];
  correctedTarget?: any; // Auto-corrected version if possible
  metadata?: Record<string, any>;
}

export interface ValidationError {
  code: string;
  message: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  location?: {
    line?: number;
    column?: number;
    field?: string;
  };
  suggestion?: string;
}

export interface ValidationWarning {
  code: string;
  message: string;
  suggestion?: string;
  impact?: 'performance' | 'security' | 'usability';
}

export interface ValidationSuggestion {
  type: 'improvement' | 'optimization' | 'alternative';
  description: string;
  example?: string;
  confidence: number;
}

interface QueryValidationRule {
  name: string;
  pattern: RegExp;
  message: string;
  severity: ValidationError['severity'];
  suggestion?: string;
}

interface DataValidationRule {
  field: string;
  type: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: RegExp;
  customValidator?: (value: any) => boolean;
}

export class ValidationAgent extends BaseAgent {
  // Query validation rules
  private readonly queryValidationRules: QueryValidationRule[] = [
    {
      name: 'sql_injection',
      pattern: /(['"]);\s*(DROP|DELETE|INSERT|UPDATE|CREATE|ALTER|EXEC)\s/i,
      message: 'Potential SQL injection detected',
      severity: 'critical',
      suggestion: 'Use parameterized queries or escape user input'
    },
    {
      name: 'missing_limit',
      pattern: /^SELECT.*FROM(?!.*LIMIT|.*ROWNUM|.*FETCH\s+FIRST)/is,
      message: 'Query without LIMIT clause may return too many results',
      severity: 'medium',
      suggestion: 'Add LIMIT clause to control result set size'
    },
    {
      name: 'select_star',
      pattern: /SELECT\s+\*\s+FROM/i,
      message: 'SELECT * may impact performance',
      severity: 'low',
      suggestion: 'Specify only the columns you need'
    },
    {
      name: 'missing_where',
      pattern: /^SELECT.*FROM\s+\w+(?!.*WHERE)\s*$/is,
      message: 'Query without WHERE clause will return all records',
      severity: 'medium',
      suggestion: 'Add WHERE clause to filter results'
    },
    {
      name: 'case_sensitivity',
      pattern: /\b(select|from|where|and|or|order|by|group|having|join|inner|left|right|outer)\b/g,
      message: 'SQL keywords should be uppercase for consistency',
      severity: 'low',
      suggestion: 'Use uppercase for SQL keywords (SELECT, FROM, WHERE, etc.)'
    },
    {
      name: 'deprecated_syntax',
      pattern: /\+\s*=|=\s*\+/,
      message: 'Deprecated outer join syntax detected',
      severity: 'high',
      suggestion: 'Use modern JOIN syntax instead of (+) notation'
    },
    {
      name: 'inefficient_like',
      pattern: /LIKE\s+['"]*%.*%['"]/i,
      message: 'LIKE with leading wildcard cannot use indexes efficiently',
      severity: 'medium',
      suggestion: 'Avoid leading wildcards in LIKE patterns when possible'
    },
    {
      name: 'null_comparison',
      pattern: /\s*=\s*NULL|\s*!=\s*NULL|\s*<>\s*NULL/i,
      message: 'Use IS NULL or IS NOT NULL instead of = NULL',
      severity: 'high',
      suggestion: 'Use IS NULL or IS NOT NULL for null comparisons'
    }
  ];

  // Data validation schemas for common NetSuite records
  private readonly dataValidationSchemas: Record<string, DataValidationRule[]> = {
    customer: [
      {
        field: 'companyname',
        type: 'string',
        required: true,
        minLength: 1,
        maxLength: 83
      },
      {
        field: 'email',
        type: 'string',
        pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
      },
      {
        field: 'phone',
        type: 'string',
        pattern: /^[\d\s\-\(\)\+\.]*/
      },
      {
        field: 'creditlimit',
        type: 'number',
        customValidator: (value) => value >= 0
      }
    ],
    item: [
      {
        field: 'itemid',
        type: 'string',
        required: true,
        minLength: 1,
        maxLength: 40
      },
      {
        field: 'displayname',
        type: 'string',
        maxLength: 60
      },
      {
        field: 'salesprice',
        type: 'number',
        customValidator: (value) => value >= 0
      }
    ],
    transaction: [
      {
        field: 'entity',
        type: 'number',
        required: true
      },
      {
        field: 'trandate',
        type: 'date',
        required: true
      },
      {
        field: 'amount',
        type: 'number'
      }
    ]
  };

  // Reserved words that might cause issues
  private readonly reservedWords = new Set([
    'SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', 'IN', 'EXISTS',
    'JOIN', 'INNER', 'LEFT', 'RIGHT', 'OUTER', 'ON', 'GROUP', 'BY',
    'ORDER', 'HAVING', 'UNION', 'ALL', 'DISTINCT', 'AS', 'LIKE',
    'BETWEEN', 'IS', 'NULL', 'TRUE', 'FALSE', 'CASE', 'WHEN', 'THEN',
    'ELSE', 'END', 'IF', 'SUBSTRING', 'CONCAT', 'LENGTH', 'UPPER',
    'LOWER', 'TRIM', 'DATE', 'TIME', 'NOW', 'COUNT', 'SUM', 'AVG',
    'MIN', 'MAX', 'ROUND', 'FLOOR', 'CEILING'
  ]);

  constructor(
    config: AgentConfig,
    dependencies: BaseAgentDependencies
  ) {
    super(config, dependencies);
  }

  protected async doInitialize(): Promise<void> {
    console.log('Initializing ValidationAgent...');
    // No specific initialization needed for validation agent
    console.log('ValidationAgent initialized successfully');
  }

  protected async doProcessMessage(message: AgentMessage): Promise<AgentResponse> {
    try {
      const request = this.parseValidationRequest(message);
      let result: ValidationResult;
      
      switch (request.type) {
        case 'query':
          result = await this.validateQuery(request);
          break;
        case 'data':
          result = await this.validateData(request);
          break;
        case 'schema':
          result = await this.validateSchema(request);
          break;
        case 'permissions':
          result = await this.validatePermissions(request);
          break;
        default:
          throw new Error(`Unknown validation type: ${request.type}`);
      }
      
      return this.createResponse('validation_result', {
        validationType: request.type,
        result
      }, true, result.confidence);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      
      return this.createResponse('validation_error', {
        error: errorMessage,
        validationType: message.content?.type || 'unknown'
      }, false);
    }
  }

  protected async doHealthCheck(): Promise<boolean> {
    try {
      // Test validation by validating a simple query
      const testRequest: ValidationRequest = {
        type: 'query',
        target: 'SELECT id FROM customer LIMIT 1'
      };
      
      const result = await this.validateQuery(testRequest);
      return result.isValid;
    } catch (error) {
      console.error('ValidationAgent health check failed:', error);
      return false;
    }
  }

  protected async doCleanup(): Promise<void> {
    // No specific cleanup needed
    console.log('ValidationAgent cleaned up');
  }

  /**
   * Validate a query
   */
  private async validateQuery(request: ValidationRequest): Promise<ValidationResult> {
    const query = typeof request.target === 'string' ? request.target : String(request.target);
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];
    const suggestions: ValidationSuggestion[] = [];
    
    // Apply validation rules
    for (const rule of this.queryValidationRules) {
      const matches = query.match(rule.pattern);
      if (matches) {
        if (rule.severity === 'critical' || rule.severity === 'high') {
          errors.push({
            code: rule.name,
            message: rule.message,
            severity: rule.severity,
            suggestion: rule.suggestion
          });
        } else {
          warnings.push({
            code: rule.name,
            message: rule.message,
            suggestion: rule.suggestion
          });
        }
      }
    }
    
    // Check for valid table names
    const tableNames = this.extractTableNames(query);
    for (const tableName of tableNames) {
      if (!await this.isValidTableName(tableName)) {
        errors.push({
          code: 'invalid_table',
          message: `Table '${tableName}' may not exist or may not be accessible`,
          severity: 'high',
          suggestion: 'Verify table name and access permissions'
        });
      }
    }
    
    // Check for common performance issues
    await this.checkQueryPerformance(query, warnings, suggestions);
    
    // Generate auto-correction if possible
    let correctedQuery: string | undefined;
    if (errors.length === 0 && warnings.some(w => w.code === 'case_sensitivity')) {
      correctedQuery = this.correctQueryCasing(query);
    }
    
    const isValid = errors.length === 0;
    const confidence = isValid ? 
      (warnings.length === 0 ? 0.95 : 0.8) : 
      (errors.filter(e => e.severity === 'critical').length === 0 ? 0.6 : 0.3);
    
    return {
      isValid,
      confidence,
      errors,
      warnings,
      suggestions,
      correctedTarget: correctedQuery,
      metadata: {
        queryLength: query.length,
        tableCount: tableNames.length,
        validationType: 'query'
      }
    };
  }

  /**
   * Validate data object
   */
  private async validateData(request: ValidationRequest): Promise<ValidationResult> {
    const data = request.target;
    const recordType = request.context?.recordType;
    
    if (!recordType) {
      throw new Error('Record type required for data validation');
    }
    
    const schema = this.dataValidationSchemas[recordType];
    if (!schema) {
      return {
        isValid: true,
        confidence: 0.5,
        errors: [],
        warnings: [{
          code: 'unknown_record_type',
          message: `No validation schema available for record type '${recordType}'`,
          suggestion: 'Manual validation may be required'
        }],
        suggestions: []
      };
    }
    
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];
    const suggestions: ValidationSuggestion[] = [];
    
    // Validate each field according to schema
    for (const rule of schema) {
      const value = data[rule.field];
      const fieldErrors = this.validateField(rule.field, value, rule);
      errors.push(...fieldErrors);
    }
    
    // Check for unexpected fields
    const schemaFields = new Set(schema.map(rule => rule.field));
    const dataFields = Object.keys(data);
    const unexpectedFields = dataFields.filter(field => !schemaFields.has(field));
    
    if (unexpectedFields.length > 0) {
      warnings.push({
        code: 'unexpected_fields',
        message: `Unexpected fields found: ${unexpectedFields.join(', ')}`,
        suggestion: 'Verify field names and remove any unnecessary fields'
      });
    }
    
    const isValid = errors.length === 0;
    const confidence = isValid ? 0.9 : 0.4;
    
    return {
      isValid,
      confidence,
      errors,
      warnings,
      suggestions,
      metadata: {
        recordType,
        fieldCount: dataFields.length,
        validationType: 'data'
      }
    };
  }

  /**
   * Validate schema definition
   */
  private async validateSchema(request: ValidationRequest): Promise<ValidationResult> {
    const schema = request.target;
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];
    const suggestions: ValidationSuggestion[] = [];
    
    // Basic schema validation
    if (!schema || typeof schema !== 'object') {
      errors.push({
        code: 'invalid_schema',
        message: 'Schema must be a valid object',
        severity: 'critical'
      });
    } else {
      // Validate required schema properties
      if (!schema.recordType) {
        errors.push({
          code: 'missing_record_type',
          message: 'Schema must specify recordType',
          severity: 'high'
        });
      }
      
      if (!schema.fields || !Array.isArray(schema.fields)) {
        errors.push({
          code: 'missing_fields',
          message: 'Schema must specify fields array',
          severity: 'high'
        });
      } else {
        // Validate each field definition
        schema.fields.forEach((field: any, index: number) => {
          if (!field.name) {
            errors.push({
              code: 'missing_field_name',
              message: `Field at index ${index} is missing name`,
              severity: 'high',
              location: { field: `fields[${index}]` }
            });
          }
          
          if (!field.type) {
            warnings.push({
              code: 'missing_field_type',
              message: `Field '${field.name}' is missing type definition`,
              suggestion: 'Specify field type for better validation'
            });
          }
        });
      }
    }
    
    const isValid = errors.length === 0;
    const confidence = isValid ? 0.85 : 0.3;
    
    return {
      isValid,
      confidence,
      errors,
      warnings,
      suggestions,
      metadata: {
        validationType: 'schema'
      }
    };
  }

  /**
   * Validate permissions
   */
  private async validatePermissions(request: ValidationRequest): Promise<ValidationResult> {
    const { recordType, operation, userId } = request.context || {};
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];
    const suggestions: ValidationSuggestion[] = [];
    
    if (!recordType || !operation) {
      errors.push({
        code: 'missing_context',
        message: 'Record type and operation required for permission validation',
        severity: 'high'
      });
    }
    
    // In a real implementation, you would check actual NetSuite permissions
    // This is a simplified example
    if (operation === 'delete' && recordType === 'customer') {
      warnings.push({
        code: 'destructive_operation',
        message: 'Delete operation on customer records requires elevated permissions',
        suggestion: 'Ensure user has appropriate delete permissions'
      });
    }
    
    const isValid = errors.length === 0;
    const confidence = 0.7; // Lower confidence as we can't check actual permissions
    
    return {
      isValid,
      confidence,
      errors,
      warnings,
      suggestions,
      metadata: {
        recordType,
        operation,
        validationType: 'permissions'
      }
    };
  }

  /**
   * Validate individual field
   */
  private validateField(fieldName: string, value: any, rule: DataValidationRule): ValidationError[] {
    const errors: ValidationError[] = [];
    
    // Required field check
    if (rule.required && (value === null || value === undefined || value === '')) {
      errors.push({
        code: 'required_field_missing',
        message: `Required field '${fieldName}' is missing or empty`,
        severity: 'high',
        location: { field: fieldName },
        suggestion: `Provide a value for ${fieldName}`
      });
      return errors; // Don't continue validation if required field is missing
    }
    
    // Skip other validations if field is optional and empty
    if (value === null || value === undefined || value === '') {
      return errors;
    }
    
    // Type validation
    if (!this.isCorrectType(value, rule.type)) {
      errors.push({
        code: 'invalid_type',
        message: `Field '${fieldName}' should be of type ${rule.type}, got ${typeof value}`,
        severity: 'high',
        location: { field: fieldName },
        suggestion: `Convert ${fieldName} to ${rule.type}`
      });
    }
    
    // String validations
    if (rule.type === 'string' && typeof value === 'string') {
      if (rule.minLength && value.length < rule.minLength) {
        errors.push({
          code: 'min_length_violation',
          message: `Field '${fieldName}' must be at least ${rule.minLength} characters long`,
          severity: 'medium',
          location: { field: fieldName }
        });
      }
      
      if (rule.maxLength && value.length > rule.maxLength) {
        errors.push({
          code: 'max_length_violation',
          message: `Field '${fieldName}' must not exceed ${rule.maxLength} characters`,
          severity: 'medium',
          location: { field: fieldName }
        });
      }
      
      if (rule.pattern && !rule.pattern.test(value)) {
        errors.push({
          code: 'pattern_violation',
          message: `Field '${fieldName}' does not match required pattern`,
          severity: 'medium',
          location: { field: fieldName }
        });
      }
    }
    
    // Custom validation
    if (rule.customValidator && !rule.customValidator(value)) {
      errors.push({
        code: 'custom_validation_failed',
        message: `Field '${fieldName}' failed custom validation`,
        severity: 'medium',
        location: { field: fieldName }
      });
    }
    
    return errors;
  }

  /**
   * Check if value is of correct type
   */
  private isCorrectType(value: any, expectedType: string): boolean {
    switch (expectedType) {
      case 'string':
        return typeof value === 'string';
      case 'number':
        return typeof value === 'number' && !isNaN(value);
      case 'boolean':
        return typeof value === 'boolean';
      case 'date':
        return value instanceof Date || 
               (typeof value === 'string' && !isNaN(Date.parse(value)));
      case 'array':
        return Array.isArray(value);
      case 'object':
        return typeof value === 'object' && value !== null && !Array.isArray(value);
      default:
        return true; // Unknown type, assume valid
    }
  }

  /**
   * Extract table names from query
   */
  private extractTableNames(query: string): string[] {
    const tableNames: string[] = [];
    
    // Extract FROM table names
    const fromMatches = query.matchAll(/FROM\s+([\w]+)/gi);
    for (const match of fromMatches) {
      tableNames.push(match[1].toLowerCase());
    }
    
    // Extract JOIN table names
    const joinMatches = query.matchAll(/JOIN\s+([\w]+)/gi);
    for (const match of joinMatches) {
      tableNames.push(match[1].toLowerCase());
    }
    
    return [...new Set(tableNames)]; // Remove duplicates
  }

  /**
   * Check if table name is valid (simplified)
   */
  private async isValidTableName(tableName: string): Promise<boolean> {
    // Common NetSuite tables - in a real implementation,
    // you would query the actual schema
    const commonTables = new Set([
      'customer', 'vendor', 'item', 'employee', 'transaction',
      'contact', 'lead', 'opportunity', 'supportcase', 'job',
      'task', 'calendarevent', 'file', 'folder', 'transactionline'
    ]);
    
    return commonTables.has(tableName.toLowerCase());
  }

  /**
   * Check for performance issues in query
   */
  private async checkQueryPerformance(
    query: string,
    warnings: ValidationWarning[],
    suggestions: ValidationSuggestion[]
  ): Promise<void> {
    const upperQuery = query.toUpperCase();
    
    // Check for potential performance issues
    if (upperQuery.includes('LIKE') && !upperQuery.includes('LIMIT')) {
      warnings.push({
        code: 'like_without_limit',
        message: 'LIKE queries without LIMIT may be slow',
        suggestion: 'Add LIMIT clause to improve performance',
        impact: 'performance'
      });
    }
    
    if (!upperQuery.includes('WHERE') && !upperQuery.includes('LIMIT')) {
      suggestions.push({
        type: 'optimization',
        description: 'Consider adding WHERE clause to filter results',
        example: 'WHERE isinactive = \'F\'',
        confidence: 0.8
      });
    }
    
    // Check for functions that might not use indexes
    if (upperQuery.includes('UPPER(') || upperQuery.includes('LOWER(')) {
      suggestions.push({
        type: 'optimization',
        description: 'Functions on columns may prevent index usage',
        example: 'Consider using case-insensitive search or functional indexes',
        confidence: 0.7
      });
    }
  }

  /**
   * Correct query casing
   */
  private correctQueryCasing(query: string): string {
    let corrected = query;
    
    // Convert SQL keywords to uppercase
    for (const keyword of this.reservedWords) {
      const regex = new RegExp(`\\b${keyword.toLowerCase()}\\b`, 'gi');
      corrected = corrected.replace(regex, keyword);
    }
    
    return corrected;
  }

  /**
   * Parse validation request from message
   */
  private parseValidationRequest(message: AgentMessage): ValidationRequest {
    const content = message.content;
    
    if (typeof content === 'object' && content !== null) {
      return {
        type: content.type || 'query',
        target: content.target || content.query || content.data,
        context: {
          recordType: content.recordType,
          operation: content.operation,
          userId: content.userId || message.userId,
          sessionId: message.sessionId
        },
        strictMode: content.strictMode
      };
    }
    
    if (typeof content === 'string') {
      // Assume it's a query to validate
      return {
        type: 'query',
        target: content,
        context: {
          sessionId: message.sessionId
        }
      };
    }
    
    throw new Error('Invalid validation request format');
  }
}
