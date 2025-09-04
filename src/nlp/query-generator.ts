/**
 * Query Generator
 * Converts natural language queries with extracted entities into SuiteQL queries
 */

import { QueryGeneration, QueryTemplate, IntentType, EntityType, Entity, IntentClassification, EntityExtraction } from '../types/nlp.js';

export class QueryGenerator {
  private templates: QueryTemplate[];
  private fieldMappings: Map<string, string>;
  private tableMappings: Map<string, string>;

  constructor() {
    this.templates = [];
    this.fieldMappings = new Map();
    this.tableMappings = new Map();
    this.initializeTemplates();
    this.initializeMappings();
  }

  /**
   * Generate SuiteQL query from intent and entities
   */
  generate(
    intent: IntentClassification,
    entities: EntityExtraction,
    originalQuery: string
  ): QueryGeneration {
    const template = this.findBestTemplate(intent, entities);
    if (!template) {
      return this.createErrorResponse(`No suitable template found for intent: ${intent.intent}`);
    }

    try {
      const suiteql = this.populateTemplate(template, entities);
      const parameters = this.extractParameters(entities);
      const requiredFields = this.getRequiredFields(template, entities);
      const warnings = this.validateQuery(suiteql, entities);

      return {
        suiteql,
        parameters,
        confidence: Math.min(intent.confidence, entities.confidence) * 0.9, // Slight reduction for generation
        template: template.name,
        requiredFields,
        warnings
      };
    } catch (error) {
      return this.createErrorResponse(`Query generation failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Add or update query templates
   */
  addTemplate(template: QueryTemplate): void {
    const existingIndex = this.templates.findIndex(t => t.name === template.name);
    if (existingIndex >= 0) {
      this.templates[existingIndex] = template;
    } else {
      this.templates.push(template);
    }
  }

  /**
   * Update field and table mappings from schema
   */
  updateMappings(schemaInfo: { fields: Record<string, string[]>, tables: Record<string, string> }): void {
    // Update field mappings
    for (const [table, fields] of Object.entries(schemaInfo.fields)) {
      fields.forEach(field => {
        this.fieldMappings.set(field.toLowerCase(), field);
      });
    }

    // Update table mappings
    for (const [alias, tableName] of Object.entries(schemaInfo.tables)) {
      this.tableMappings.set(alias.toLowerCase(), tableName);
    }
  }

  private initializeTemplates(): void {
    // Query templates for different intents
    this.templates = [
      {
        name: 'basic_select',
        intent: IntentType.QUERY,
        pattern: /show|list|display|get|find/i,
        template: 'SELECT {{fields}} FROM {{table}}{{where}}{{order}}{{limit}}',
        requiredEntities: [EntityType.RECORD_TYPE],
        examples: ['show all customers', 'list invoices'],
        description: 'Basic SELECT query for records'
      },
      {
        name: 'filtered_select',
        intent: IntentType.QUERY,
        pattern: /where|with|having/i,
        template: 'SELECT {{fields}} FROM {{table}} WHERE {{conditions}}{{order}}{{limit}}',
        requiredEntities: [EntityType.RECORD_TYPE, EntityType.FIELD_NAME],
        examples: ['show customers with status active', 'list invoices where amount > 1000'],
        description: 'SELECT query with WHERE conditions'
      },
      {
        name: 'count_records',
        intent: IntentType.COUNT,
        pattern: /count|how many|number/i,
        template: 'SELECT COUNT(*) as count FROM {{table}}{{where}}',
        requiredEntities: [EntityType.RECORD_TYPE],
        examples: ['count customers', 'how many active invoices'],
        description: 'COUNT query for record totals'
      },
      {
        name: 'search_records',
        intent: IntentType.SEARCH,
        pattern: /search|find|contains|like/i,
        template: 'SELECT {{fields}} FROM {{table}} WHERE {{search_conditions}}{{order}}{{limit}}',
        requiredEntities: [EntityType.RECORD_TYPE, EntityType.FIELD_VALUE],
        examples: ['search customers containing "acme"', 'find items like "widget"'],
        description: 'Search query with LIKE conditions'
      },
      {
        name: 'date_range_query',
        intent: IntentType.QUERY,
        pattern: /between|from|to|during|in/i,
        template: 'SELECT {{fields}} FROM {{table}} WHERE {{date_conditions}}{{order}}{{limit}}',
        requiredEntities: [EntityType.RECORD_TYPE, EntityType.DATE],
        examples: ['show invoices from last month', 'list orders between 2023-01-01 and 2023-12-31'],
        description: 'Date range queries'
      },
      {
        name: 'aggregate_query',
        intent: IntentType.QUERY,
        pattern: /total|sum|average|max|min/i,
        template: 'SELECT {{aggregate_function}}({{field}}) as {{alias}} FROM {{table}}{{where}}{{group_by}}',
        requiredEntities: [EntityType.RECORD_TYPE, EntityType.FIELD_NAME],
        examples: ['total amount of invoices', 'average order value'],
        description: 'Aggregate function queries'
      },
      {
        name: 'top_records',
        intent: IntentType.QUERY,
        pattern: /top|first|last|best|worst/i,
        template: 'SELECT {{fields}} FROM {{table}}{{where}} ORDER BY {{sort_field}} {{direction}}{{limit}}',
        requiredEntities: [EntityType.RECORD_TYPE, EntityType.NUMBER],
        examples: ['top 10 customers by sales', 'first 5 invoices'],
        description: 'Top N records with sorting'
      }
    ];
  }

  private initializeMappings(): void {
    // Common NetSuite table mappings
    this.tableMappings.set('customer', 'Customer');
    this.tableMappings.set('vendor', 'Vendor');
    this.tableMappings.set('employee', 'Employee');
    this.tableMappings.set('item', 'Item');
    this.tableMappings.set('invoice', 'Invoice');
    this.tableMappings.set('salesorder', 'SalesOrder');
    this.tableMappings.set('purchaseorder', 'PurchaseOrder');
    this.tableMappings.set('transaction', 'Transaction');
    this.tableMappings.set('contact', 'Contact');
    this.tableMappings.set('opportunity', 'Opportunity');

    // Common field mappings
    this.fieldMappings.set('id', 'id');
    this.fieldMappings.set('name', 'companyname');
    this.fieldMappings.set('email', 'email');
    this.fieldMappings.set('amount', 'amount');
    this.fieldMappings.set('total', 'total');
    this.fieldMappings.set('status', 'status');
    this.fieldMappings.set('date', 'trandate');
    this.fieldMappings.set('created', 'datecreated');
  }

  private findBestTemplate(intent: IntentClassification, entities: EntityExtraction): QueryTemplate | null {
    const candidates = this.templates.filter(template => 
      template.intent === intent.intent
    );

    if (candidates.length === 0) {
      return null;
    }

    // Score templates based on entity matches and pattern matches
    let bestTemplate: QueryTemplate | null = null;
    let bestScore = 0;

    for (const template of candidates) {
      let score = 0;

      // Check if required entities are present
      const hasRequiredEntities = template.requiredEntities.every(requiredType =>
        entities.entities.some(entity => entity.type === requiredType && entity.confidence >= 0.5)
      );

      if (!hasRequiredEntities) {
        continue; // Skip templates without required entities
      }

      score += 0.5; // Base score for having required entities

      // Bonus for pattern match
      if (template.pattern.test(intent.metadata?.originalText || '')) {
        score += 0.3;
      }

      // Bonus for entity confidence
      const avgEntityConfidence = entities.entities
        .filter(e => template.requiredEntities.includes(e.type))
        .reduce((sum, e) => sum + e.confidence, 0) / template.requiredEntities.length;
      
      score += avgEntityConfidence * 0.2;

      if (score > bestScore) {
        bestScore = score;
        bestTemplate = template;
      }
    }

    return bestTemplate;
  }

  private populateTemplate(template: QueryTemplate, entities: EntityExtraction): string {
    let query = template.template;
    const entityMap = this.createEntityMap(entities);

    // Replace template variables
    query = this.replaceFields(query, entityMap);
    query = this.replaceTable(query, entityMap);
    query = this.replaceWhere(query, entityMap);
    query = this.replaceOrder(query, entityMap);
    query = this.replaceLimit(query, entityMap);
    query = this.replaceAggregates(query, entityMap);
    query = this.replaceSearchConditions(query, entityMap);
    query = this.replaceDateConditions(query, entityMap);

    return this.cleanupQuery(query);
  }

  private createEntityMap(entities: EntityExtraction): Map<EntityType, Entity[]> {
    const map = new Map<EntityType, Entity[]>();
    
    entities.entities.forEach(entity => {
      if (!map.has(entity.type)) {
        map.set(entity.type, []);
      }
      map.get(entity.type)!.push(entity);
    });

    return map;
  }

  private replaceFields(query: string, entityMap: Map<EntityType, Entity[]>): string {
    if (!query.includes('{{fields}}')) {
      return query;
    }

    const fieldEntities = entityMap.get(EntityType.FIELD_NAME) || [];
    const fields = fieldEntities.length > 0 
      ? fieldEntities.map(e => e.normalizedValue).join(', ')
      : '*';

    return query.replace('{{fields}}', fields);
  }

  private replaceTable(query: string, entityMap: Map<EntityType, Entity[]>): string {
    if (!query.includes('{{table}}')) {
      return query;
    }

    const recordEntities = entityMap.get(EntityType.RECORD_TYPE) || [];
    if (recordEntities.length === 0) {
      throw new Error('No record type specified');
    }

    const recordType = recordEntities[0].normalizedValue;
    const tableName = this.tableMappings.get(recordType) || recordType;

    return query.replace('{{table}}', tableName);
  }

  private replaceWhere(query: string, entityMap: Map<EntityType, Entity[]>): string {
    if (!query.includes('{{where}}') && !query.includes('{{conditions}}')) {
      return query;
    }

    const conditions = this.buildWhereConditions(entityMap);
    const whereClause = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';

    return query
      .replace('{{where}}', whereClause)
      .replace('{{conditions}}', conditions.join(' AND '));
  }

  private replaceOrder(query: string, entityMap: Map<EntityType, Entity[]>): string {
    if (!query.includes('{{order}}')) {
      return query;
    }

    const sortEntities = entityMap.get(EntityType.SORT_ORDER) || [];
    if (sortEntities.length === 0) {
      return query.replace('{{order}}', '');
    }

    const orderBy = this.buildOrderByClause(sortEntities);
    return query.replace('{{order}}', orderBy);
  }

  private replaceLimit(query: string, entityMap: Map<EntityType, Entity[]>): string {
    if (!query.includes('{{limit}}')) {
      return query;
    }

    const limitEntities = entityMap.get(EntityType.LIMIT) || [];
    const numberEntities = entityMap.get(EntityType.NUMBER) || [];
    
    const limitValue = limitEntities.length > 0 
      ? limitEntities[0].normalizedValue
      : numberEntities.length > 0 
        ? numberEntities[0].normalizedValue
        : '';

    const limitClause = limitValue ? ` LIMIT ${limitValue}` : '';
    return query.replace('{{limit}}', limitClause);
  }

  private replaceAggregates(query: string, entityMap: Map<EntityType, Entity[]>): string {
    // Handle aggregate functions
    const aggregatePatterns = [
      { pattern: '{{aggregate_function}}', defaultValue: 'SUM' },
      { pattern: '{{field}}', entityType: EntityType.FIELD_NAME },
      { pattern: '{{alias}}', defaultValue: 'result' }
    ];

    aggregatePatterns.forEach(({ pattern, entityType, defaultValue }) => {
      if (query.includes(pattern)) {
        let replacement = defaultValue || '';
        
        if (entityType) {
          const entities = entityMap.get(entityType) || [];
          replacement = entities.length > 0 ? entities[0].normalizedValue : replacement;
        }
        
        query = query.replace(pattern, replacement);
      }
    });

    return query;
  }

  private replaceSearchConditions(query: string, entityMap: Map<EntityType, Entity[]>): string {
    if (!query.includes('{{search_conditions}}')) {
      return query;
    }

    const fieldValues = entityMap.get(EntityType.FIELD_VALUE) || [];
    const fieldNames = entityMap.get(EntityType.FIELD_NAME) || [];

    const conditions: string[] = [];

    if (fieldValues.length > 0 && fieldNames.length > 0) {
      fieldValues.forEach(value => {
        fieldNames.forEach(field => {
          conditions.push(`${field.normalizedValue} LIKE '%${value.normalizedValue}%'`);
        });
      });
    } else if (fieldValues.length > 0) {
      // Search in common text fields
      const defaultSearchFields = ['companyname', 'name', 'description', 'memo'];
      fieldValues.forEach(value => {
        const searchConditions = defaultSearchFields.map(field => 
          `${field} LIKE '%${value.normalizedValue}%'`
        );
        conditions.push(`(${searchConditions.join(' OR ')})`);
      });
    }

    return query.replace('{{search_conditions}}', conditions.join(' AND '));
  }

  private replaceDateConditions(query: string, entityMap: Map<EntityType, Entity[]>): string {
    if (!query.includes('{{date_conditions}}')) {
      return query;
    }

    const dateEntities = entityMap.get(EntityType.DATE) || [];
    const operators = entityMap.get(EntityType.OPERATOR) || [];

    if (dateEntities.length === 0) {
      return query.replace('{{date_conditions}}', '1=1');
    }

    const conditions: string[] = [];
    const dateField = 'trandate'; // Default date field

    if (dateEntities.length === 1) {
      const date = dateEntities[0];
      const operator = operators.find(op => ['equals', 'greater_than', 'less_than'].includes(op.normalizedValue));
      
      if (operator) {
        const sqlOperator = this.mapOperatorToSQL(operator.normalizedValue);
        conditions.push(`${dateField} ${sqlOperator} '${date.normalizedValue}'`);
      } else {
        conditions.push(`DATE(${dateField}) = DATE('${date.normalizedValue}')`);
      }
    } else if (dateEntities.length === 2) {
      // Date range
      const dates = dateEntities.sort((a, b) => a.normalizedValue.localeCompare(b.normalizedValue));
      conditions.push(`${dateField} BETWEEN '${dates[0].normalizedValue}' AND '${dates[1].normalizedValue}'`);
    }

    return query.replace('{{date_conditions}}', conditions.join(' AND '));
  }

  private buildWhereConditions(entityMap: Map<EntityType, Entity[]>): string[] {
    const conditions: string[] = [];
    
    const fieldNames = entityMap.get(EntityType.FIELD_NAME) || [];
    const fieldValues = entityMap.get(EntityType.FIELD_VALUE) || [];
    const operators = entityMap.get(EntityType.OPERATOR) || [];
    const numbers = entityMap.get(EntityType.NUMBER) || [];

    // Build field = value conditions
    fieldNames.forEach((field, index) => {
      if (index < fieldValues.length) {
        const operator = index < operators.length ? operators[index] : null;
        const sqlOperator = operator ? this.mapOperatorToSQL(operator.normalizedValue) : '=';
        const value = fieldValues[index].normalizedValue;
        
        conditions.push(`${field.normalizedValue} ${sqlOperator} '${value}'`);
      }
    });

    // Build numeric conditions
    numbers.forEach(num => {
      const operator = operators.find(op => 
        ['greater_than', 'less_than', 'greater_equal', 'less_equal'].includes(op.normalizedValue)
      );
      
      if (operator) {
        const sqlOperator = this.mapOperatorToSQL(operator.normalizedValue);
        const field = fieldNames.find(f => ['amount', 'total', 'quantity'].includes(f.normalizedValue.toLowerCase()));
        const fieldName = field ? field.normalizedValue : 'amount';
        
        conditions.push(`${fieldName} ${sqlOperator} ${num.normalizedValue}`);
      }
    });

    return conditions;
  }

  private buildOrderByClause(sortEntities: Entity[]): string {
    const orderClauses: string[] = [];

    sortEntities.forEach(entity => {
      const value = entity.normalizedValue.toLowerCase();
      
      if (value.includes('order by') || value.includes('sort by')) {
        const match = value.match(/(order by|sort by)\s+(\w+)\s*(asc|desc|ascending|descending)?/);
        if (match) {
          const field = match[2];
          const direction = match[3] ? (match[3].startsWith('desc') ? 'DESC' : 'ASC') : 'ASC';
          orderClauses.push(`${field} ${direction}`);
        }
      }
    });

    return orderClauses.length > 0 ? ` ORDER BY ${orderClauses.join(', ')}` : '';
  }

  private mapOperatorToSQL(operator: string): string {
    const mapping: Record<string, string> = {
      'equals': '=',
      'not_equals': '!=',
      'greater_than': '>',
      'less_than': '<',
      'greater_equal': '>=',
      'less_equal': '<=',
      'like': 'LIKE',
      'not_like': 'NOT LIKE',
      'in': 'IN',
      'not_in': 'NOT IN',
      'between': 'BETWEEN'
    };

    return mapping[operator] || '=';
  }

  private extractParameters(entities: EntityExtraction): Record<string, any> {
    const parameters: Record<string, any> = {};

    entities.entities.forEach((entity, index) => {
      switch (entity.type) {
        case EntityType.FIELD_VALUE:
          parameters[`value_${index}`] = entity.normalizedValue;
          break;
        case EntityType.DATE:
          parameters[`date_${index}`] = entity.normalizedValue;
          break;
        case EntityType.NUMBER:
          parameters[`number_${index}`] = parseFloat(entity.normalizedValue);
          break;
      }
    });

    return parameters;
  }

  private getRequiredFields(template: QueryTemplate, entities: EntityExtraction): string[] {
    const fields: string[] = [];

    // Add fields mentioned in entities
    entities.entities
      .filter(e => e.type === EntityType.FIELD_NAME)
      .forEach(e => fields.push(e.normalizedValue));

    // Add default fields if none specified
    if (fields.length === 0) {
      fields.push('id', 'companyname', 'email'); // Default customer fields
    }

    return fields;
  }

  private validateQuery(query: string, entities: EntityExtraction): string[] {
    const warnings: string[] = [];

    // Check for potential issues
    if (query.includes('WHERE') && !query.includes('LIMIT')) {
      warnings.push('Consider adding a LIMIT clause to prevent large result sets');
    }

    if (entities.confidence < 0.7) {
      warnings.push('Low entity confidence - query may not match your intent exactly');
    }

    if (entities.ambiguousTerms.length > 0) {
      warnings.push(`Ambiguous terms detected: ${entities.ambiguousTerms.join(', ')}`);
    }

    return warnings;
  }

  private cleanupQuery(query: string): string {
    return query
      .replace(/\s+/g, ' ')
      .replace(/\s*,\s*/g, ', ')
      .replace(/\(\s*/g, '(')
      .replace(/\s*\)/g, ')')
      .trim();
  }

  private createErrorResponse(message: string): QueryGeneration {
    return {
      suiteql: '',
      parameters: {},
      confidence: 0,
      template: 'error',
      requiredFields: [],
      warnings: [message]
    };
  }
}