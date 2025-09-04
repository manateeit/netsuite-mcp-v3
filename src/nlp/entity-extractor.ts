/**
 * Entity Extractor
 * Extracts and normalizes NetSuite-specific entities from natural language text
 */

import { Entity, EntityExtraction, EntityType, ConversationContext } from '../types/nlp.js';
import { TextPreprocessor } from '../utils/text-preprocessor.js';

export class EntityExtractor {
  private recordTypePatterns: Map<string, string[]>;
  private fieldNameMappings: Map<string, string>;
  private operatorPatterns: Map<string, string>;
  private confidenceThreshold: number;

  constructor(confidenceThreshold: number = 0.7) {
    this.confidenceThreshold = confidenceThreshold;
    this.recordTypePatterns = new Map();
    this.fieldNameMappings = new Map();
    this.operatorPatterns = new Map();
    this.initializePatterns();
  }

  /**
   * Extract entities from text
   */
  extract(text: string, context?: ConversationContext): EntityExtraction {
    const entities: Entity[] = [];
    const ambiguousTerms: string[] = [];
    
    const cleanText = TextPreprocessor.cleanQuery(text);
    const expandedText = TextPreprocessor.expandSynonyms(cleanText);
    
    // Extract different types of entities
    entities.push(...this.extractRecordTypes(expandedText));
    entities.push(...this.extractFieldNames(expandedText));
    entities.push(...this.extractFieldValues(expandedText));
    entities.push(...this.extractDates(expandedText));
    entities.push(...this.extractNumbers(expandedText));
    entities.push(...this.extractOperators(expandedText));
    entities.push(...this.extractSortAndLimit(expandedText));
    entities.push(...this.extractNamedEntities(expandedText));

    // Use context to resolve ambiguous entities
    if (context) {
      this.resolveWithContext(entities, context);
    }

    // Remove overlapping entities (keep the one with higher confidence)
    const filteredEntities = this.removeOverlaps(entities);
    
    // Calculate overall confidence
    const totalConfidence = filteredEntities.length > 0 
      ? filteredEntities.reduce((sum, e) => sum + e.confidence, 0) / filteredEntities.length
      : 0;

    return {
      entities: filteredEntities.sort((a, b) => a.position.start - b.position.start),
      confidence: totalConfidence,
      ambiguousTerms
    };
  }

  /**
   * Update field mappings from schema information
   */
  updateFieldMappings(schemaFields: Record<string, string[]>): void {
    for (const [recordType, fields] of Object.entries(schemaFields)) {
      fields.forEach(field => {
        // Map field name variations
        this.fieldNameMappings.set(field.toLowerCase(), field);
        
        // Add common variations
        const variations = this.generateFieldVariations(field);
        variations.forEach(variation => {
          this.fieldNameMappings.set(variation, field);
        });
      });
    }
  }

  private initializePatterns(): void {
    // NetSuite record type patterns
    this.recordTypePatterns.set('customer', ['customers?', 'clients?', 'accounts?', 'buyers?']);
    this.recordTypePatterns.set('vendor', ['vendors?', 'suppliers?', 'providers?']);
    this.recordTypePatterns.set('employee', ['employees?', 'staff', 'workers?', 'personnel']);
    this.recordTypePatterns.set('item', ['items?', 'products?', 'inventory', 'parts?', 'skus?']);
    this.recordTypePatterns.set('invoice', ['invoices?', 'bills?', 'statements?']);
    this.recordTypePatterns.set('salesorder', ['sales orders?', 'orders?', 'so']);
    this.recordTypePatterns.set('purchaseorder', ['purchase orders?', 'pos?', 'requisitions?']);
    this.recordTypePatterns.set('transaction', ['transactions?', 'records?', 'entries?']);
    this.recordTypePatterns.set('contact', ['contacts?']);
    this.recordTypePatterns.set('opportunity', ['opportunities', 'deals?', 'prospects?']);

    // Field name mappings (common NetSuite fields)
    const commonFields = [
      'id', 'internalid', 'name', 'companyname', 'email', 'phone', 'address',
      'amount', 'total', 'subtotal', 'tax', 'status', 'date', 'duedate',
      'created', 'modified', 'createdby', 'modifiedby', 'memo', 'description',
      'quantity', 'rate', 'price', 'cost', 'currency', 'subsidiary',
      'department', 'class', 'location', 'project', 'customer', 'vendor',
      'item', 'account', 'entity', 'type', 'subtype'
    ];

    commonFields.forEach(field => {
      this.fieldNameMappings.set(field, field);
    });

    // Operator patterns
    this.operatorPatterns = new Map();
    this.operatorPatterns.set('equals', 'is|equals|equal to|=|exactly');
    this.operatorPatterns.set('not_equals', 'is not|not equal|not equals|!=|<>|not');
    this.operatorPatterns.set('greater_than', 'greater than|more than|above|>|over');
    this.operatorPatterns.set('less_than', 'less than|below|under|<|fewer than');
    this.operatorPatterns.set('greater_equal', 'at least|greater than or equal|>=');
    this.operatorPatterns.set('less_equal', 'at most|less than or equal|<=|up to');
    this.operatorPatterns.set('like', 'contains|includes|like|matches|similar to');
    this.operatorPatterns.set('not_like', 'does not contain|not like|excludes');
    this.operatorPatterns.set('in', 'in|among|one of|within');
    this.operatorPatterns.set('not_in', 'not in|not among|not one of|excluding');
    this.operatorPatterns.set('between', 'between|from|to|range');
  }

  private extractRecordTypes(text: string): Entity[] {
    const entities: Entity[] = [];
    
    for (const [recordType, patterns] of this.recordTypePatterns.entries()) {
      for (const pattern of patterns) {
        const regex = new RegExp(`\\b${this.escapeRegex(pattern)}\\b`, 'gi');
        let match;
        
        while ((match = regex.exec(text)) !== null) {
          entities.push({
            type: EntityType.RECORD_TYPE,
            value: match[0],
            normalizedValue: recordType,
            confidence: 0.9,
            position: {
              start: match.index,
              end: match.index + match[0].length
            },
            metadata: { patterns: [pattern] }
          });
        }
      }
    }
    
    return entities;
  }

  private extractFieldNames(text: string): Entity[] {
    const entities: Entity[] = [];
    
    for (const [variation, fieldName] of this.fieldNameMappings.entries()) {
      const regex = new RegExp(`\\b${this.escapeRegex(variation)}\\b`, 'gi');
      let match;
      
      while ((match = regex.exec(text)) !== null) {
        entities.push({
          type: EntityType.FIELD_NAME,
          value: match[0],
          normalizedValue: fieldName,
          confidence: 0.8,
          position: {
            start: match.index,
            end: match.index + match[0].length
          }
        });
      }
    }
    
    return entities;
  }

  private extractFieldValues(text: string): Entity[] {
    const entities: Entity[] = [];
    
    // Extract quoted strings as field values
    const quotedPattern = /(["'])((?:(?!\1)[^\\]|\\.)*)(\1)/g;
    let match;
    
    while ((match = quotedPattern.exec(text)) !== null) {
      entities.push({
        type: EntityType.FIELD_VALUE,
        value: match[0],
        normalizedValue: match[2], // The content without quotes
        confidence: 0.9,
        position: {
          start: match.index,
          end: match.index + match[0].length
        },
        metadata: { quoted: true }
      });
    }
    
    return entities;
  }

  private extractDates(text: string): Entity[] {
    const dateExtractions = TextPreprocessor.extractDates(text);
    
    return dateExtractions.map(date => ({
      type: EntityType.DATE,
      value: date.value,
      normalizedValue: date.normalized,
      confidence: 0.85,
      position: {
        start: date.start,
        end: date.end
      }
    }));
  }

  private extractNumbers(text: string): Entity[] {
    const numberExtractions = TextPreprocessor.extractNumbers(text);
    
    return numberExtractions.map(num => ({
      type: EntityType.NUMBER,
      value: num.value,
      normalizedValue: num.normalized.toString(),
      confidence: 0.9,
      position: {
        start: num.start,
        end: num.end
      }
    }));
  }

  private extractOperators(text: string): Entity[] {
    const entities: Entity[] = [];
    
    for (const [operator, patternStr] of this.operatorPatterns.entries()) {
      const patterns = patternStr.split('|');
      for (const pattern of patterns) {
        const regex = new RegExp(`\\b${this.escapeRegex(pattern.trim())}\\b`, 'gi');
        let match;
        
        while ((match = regex.exec(text)) !== null) {
          entities.push({
            type: EntityType.OPERATOR,
            value: match[0],
            normalizedValue: operator,
            confidence: 0.8,
            position: {
              start: match.index,
              end: match.index + match[0].length
            }
          });
        }
      }
    }
    
    return entities;
  }

  private extractSortAndLimit(text: string): Entity[] {
    const entities: Entity[] = [];
    
    // Sort order patterns
    const sortPatterns = [
      { pattern: /\b(order by|sort by|sorted by)\s+(\w+)\s*(asc|ascending|desc|descending)?\b/gi, type: EntityType.SORT_ORDER },
      { pattern: /\b(first|last|top|bottom)\s+(\d+)\b/gi, type: EntityType.LIMIT },
      { pattern: /\blimit\s+(\d+)\b/gi, type: EntityType.LIMIT }
    ];
    
    for (const { pattern, type } of sortPatterns) {
      let match;
      while ((match = pattern.exec(text)) !== null) {
        entities.push({
          type,
          value: match[0],
          normalizedValue: match[0].toLowerCase(),
          confidence: 0.8,
          position: {
            start: match.index,
            end: match.index + match[0].length
          }
        });
      }
    }
    
    return entities;
  }

  private extractNamedEntities(text: string): Entity[] {
    const entities: Entity[] = [];
    
    // Extract potential customer/vendor/employee names
    // This is a simplified approach - in production, you might want to use
    // NetSuite API to validate against actual records
    
    const namePatterns = [
      { pattern: /\b[A-Z][a-z]+ [A-Z][a-z]+\b/g, type: EntityType.CUSTOMER }, // Full names
      { pattern: /\b[A-Z][a-zA-Z]*\s+(Inc|LLC|Corp|Corporation|Company|Ltd)\b/g, type: EntityType.CUSTOMER }, // Company names
      { pattern: /\b\w+@\w+\.\w+\b/g, type: EntityType.FIELD_VALUE } // Email addresses
    ];
    
    for (const { pattern, type } of namePatterns) {
      let match;
      while ((match = pattern.exec(text)) !== null) {
        entities.push({
          type,
          value: match[0],
          normalizedValue: match[0],
          confidence: 0.6, // Lower confidence for inferred entities
          position: {
            start: match.index,
            end: match.index + match[0].length
          },
          metadata: { inferred: true }
        });
      }
    }
    
    return entities;
  }

  private resolveWithContext(entities: Entity[], context: ConversationContext): void {
    // Use conversation context to improve entity resolution
    if (context.currentRecordType) {
      entities.forEach(entity => {
        if (entity.type === EntityType.RECORD_TYPE && entity.confidence < 0.8) {
          // Boost confidence if it matches the current context
          if (entity.normalizedValue === context.currentRecordType) {
            entity.confidence = Math.min(entity.confidence + 0.2, 1.0);
          }
        }
      });
    }
    
    // Resolve pronouns and references using previous entities
    context.mentionedEntities.forEach(contextEntity => {
      entities.forEach(entity => {
        if (entity.value.toLowerCase() === 'it' || 
            entity.value.toLowerCase() === 'that' || 
            entity.value.toLowerCase() === 'them') {
          entity.type = contextEntity.type;
          entity.normalizedValue = contextEntity.normalizedValue;
          entity.confidence = Math.min(contextEntity.confidence - 0.1, entity.confidence);
          entity.metadata = { ...entity.metadata, resolvedFromContext: true };
        }
      });
    });
  }

  private removeOverlaps(entities: Entity[]): Entity[] {
    const filtered: Entity[] = [];
    
    entities.sort((a, b) => a.position.start - b.position.start);
    
    for (const entity of entities) {
      const overlapping = filtered.find(existing => 
        this.entitiesOverlap(entity, existing)
      );
      
      if (overlapping) {
        // Keep the one with higher confidence
        if (entity.confidence > overlapping.confidence) {
          const index = filtered.indexOf(overlapping);
          filtered[index] = entity;
        }
        // If same confidence, keep the longer entity
        else if (entity.confidence === overlapping.confidence) {
          const entityLength = entity.position.end - entity.position.start;
          const overlappingLength = overlapping.position.end - overlapping.position.start;
          if (entityLength > overlappingLength) {
            const index = filtered.indexOf(overlapping);
            filtered[index] = entity;
          }
        }
      } else {
        filtered.push(entity);
      }
    }
    
    return filtered;
  }

  private entitiesOverlap(a: Entity, b: Entity): boolean {
    return !(a.position.end <= b.position.start || b.position.end <= a.position.start);
  }

  private generateFieldVariations(fieldName: string): string[] {
    const variations: string[] = [];
    const lower = fieldName.toLowerCase();
    
    // Add common variations
    variations.push(lower);
    variations.push(lower.replace(/_/g, ' '));
    variations.push(lower.replace(/ /g, '_'));
    
    // Add common field name patterns
    if (lower.endsWith('name')) {
      variations.push(lower.replace('name', ''));
    }
    if (lower.endsWith('id')) {
      variations.push(lower.replace('id', ''));
    }
    if (lower.startsWith('is') || lower.startsWith('has')) {
      variations.push(lower.substring(2));
    }
    
    return variations.filter(v => v.length > 0);
  }

  private escapeRegex(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}