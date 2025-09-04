/**
 * NLP Pipeline
 * Main orchestration class that coordinates all NLP components
 * Provides comprehensive error handling for ambiguous queries
 */

import { IntentClassifier } from './intent-classifier.js';
import { EntityExtractor } from './entity-extractor.js';
import { QueryGenerator } from './query-generator.js';
import { ResponseFormatter } from './response-formatter.js';
import {
  NLPResult,
  NLPConfig,
  ConversationContext,
  IntentType,
  EntityType
} from '../types/nlp.js';
import { logger } from '../utils/logger.js';

export class NLPPipeline {
  private intentClassifier: IntentClassifier;
  private entityExtractor: EntityExtractor;
  private queryGenerator: QueryGenerator;
  private responseFormatter: ResponseFormatter;
  private config: NLPConfig;
  private context: ConversationContext | null = null;

  constructor(config?: Partial<NLPConfig>) {
    this.config = {
      intentThreshold: 0.6,
      entityThreshold: 0.5,
      maxQueryLength: 500,
      enableContextAwareness: true,
      debugMode: false,
      ...config
    };

    this.intentClassifier = new IntentClassifier(this.config.intentThreshold);
    this.entityExtractor = new EntityExtractor(this.config.entityThreshold);
    this.queryGenerator = new QueryGenerator();
    this.responseFormatter = new ResponseFormatter();

    logger.info('NLP Pipeline initialized', { config: this.config });
  }

  /**
   * Process a natural language query through the complete pipeline
   */
  async process(query: string, context?: ConversationContext): Promise<NLPResult> {
    const startTime = Date.now();
    
    try {
      // Input validation
      this.validateInput(query);
      
      // Update context if provided
      if (context) {
        this.context = context;
      }

      // Step 1: Classify intent
      const intent = this.intentClassifier.classify(query);
      logger.debug('Intent classified', { intent: intent.intent, confidence: intent.confidence });

      // Step 2: Extract entities
      const entities = this.entityExtractor.extract(query, this.context || undefined);
      logger.debug('Entities extracted', { count: entities.entities.length, confidence: entities.confidence });

      // Step 3: Handle special intents (help, schema, greeting)
      if (this.isSpecialIntent(intent.intent)) {
        return this.handleSpecialIntent(query, intent, entities, Date.now() - startTime);
      }

      // Step 4: Validate extracted information
      const validationResult = this.validateExtractedInfo(intent, entities);
      if (!validationResult.isValid) {
        return this.createErrorResult(query, intent, entities, validationResult.errors, Date.now() - startTime);
      }

      // Step 5: Generate query (if applicable)
      let queryGeneration;
      if (this.requiresQueryGeneration(intent.intent)) {
        queryGeneration = this.queryGenerator.generate(intent, entities, query);
        logger.debug('Query generated', { 
          query: queryGeneration.suiteql, 
          confidence: queryGeneration.confidence,
          warnings: queryGeneration.warnings
        });
      }

      // Step 6: Handle ambiguous queries
      const ambiguityCheck = this.checkForAmbiguity(intent, entities, queryGeneration);
      if (ambiguityCheck.isAmbiguous) {
        return this.handleAmbiguousQuery(query, intent, entities, ambiguityCheck, Date.now() - startTime);
      }

      // Step 7: Update conversation context
      if (this.config.enableContextAwareness) {
        this.updateContext(query, intent, entities);
      }

      // Step 8: Create successful result
      const processingTime = Date.now() - startTime;
      const result: NLPResult = {
        originalQuery: query,
        intent,
        entities,
        query: queryGeneration,
        response: this.generateSuccessResponse(intent, entities, queryGeneration),
        suggestions: this.generateSuggestions(intent, entities),
        processingTime
      };

      logger.info('Query processed successfully', {
        intent: intent.intent,
        entityCount: entities.entities.length,
        processingTime,
        hasQuery: !!queryGeneration
      });

      return result;

    } catch (error) {
      const processingTime = Date.now() - startTime;
      logger.error('Pipeline processing failed', { error: error instanceof Error ? error.message : 'Unknown error', query, processingTime });
      
      return this.createErrorResult(
        query,
        { intent: IntentType.UNKNOWN, confidence: 0, patterns: [] },
        { entities: [], confidence: 0, ambiguousTerms: [] },
        [error instanceof Error ? error.message : 'Unknown processing error'],
        processingTime
      );
    }
  }

  /**
   * Update schema information for entity extraction and query generation
   */
  updateSchema(schemaInfo: { fields: Record<string, string[]>, tables: Record<string, string> }): void {
    this.entityExtractor.updateFieldMappings(schemaInfo.fields);
    this.queryGenerator.updateMappings(schemaInfo);
    logger.info('Schema information updated', { 
      tableCount: Object.keys(schemaInfo.tables).length,
      fieldCount: Object.values(schemaInfo.fields).flat().length 
    });
  }

  /**
   * Get pipeline statistics and performance metrics
   */
  getStatistics(): any {
    return {
      config: this.config,
      context: this.context ? {
        sessionId: this.context.sessionId,
        previousQueries: this.context.previousQueries.length,
        mentionedEntities: this.context.mentionedEntities.length
      } : null,
      capabilities: {
        intentTypes: Object.values(IntentType),
        entityTypes: Object.values(EntityType)
      }
    };
  }

  private validateInput(query: string): void {
    if (!query || typeof query !== 'string') {
      throw new Error('Query must be a non-empty string');
    }

    if (query.trim().length === 0) {
      throw new Error('Query cannot be empty or only whitespace');
    }

    if (query.length > this.config.maxQueryLength) {
      throw new Error(`Query exceeds maximum length of ${this.config.maxQueryLength} characters`);
    }

    // Check for potential SQL injection patterns
    const suspiciousPatterns = [
      /;\s*(drop|delete|truncate|alter)\s/i,
      /union\s+select/i,
      /--\s*$/,
      /\/\*.*\*\//
    ];

    for (const pattern of suspiciousPatterns) {
      if (pattern.test(query)) {
        throw new Error('Query contains potentially harmful content');
      }
    }
  }

  private validateExtractedInfo(intent: any, entities: any): { isValid: boolean; errors: string[] } {
    const errors: string[] = [];

    // Check intent confidence
    if (intent.confidence < this.config.intentThreshold) {
      errors.push(`Low intent confidence (${Math.round(intent.confidence * 100)}%). Query may be unclear.`);
    }

    // Check entity confidence
    if (entities.confidence < this.config.entityThreshold && entities.entities.length > 0) {
      errors.push(`Low entity confidence (${Math.round(entities.confidence * 100)}%). Entity extraction may be inaccurate.`);
    }

    // Check for required entities based on intent
    const requiredEntities = this.getRequiredEntitiesForIntent(intent.intent);
    const extractedEntityTypes = entities.entities.map((e: any) => e.type);
    
    const missingEntities = requiredEntities.filter(required => 
      !extractedEntityTypes.includes(required)
    );

    if (missingEntities.length > 0) {
      errors.push(`Missing required entities: ${missingEntities.join(', ')}`);
    }

    // Check for ambiguous terms
    if (entities.ambiguousTerms.length > 0) {
      errors.push(`Ambiguous terms detected: ${entities.ambiguousTerms.join(', ')}`);
    }

    return {
      isValid: errors.length === 0 || intent.confidence > 0.8, // Allow high-confidence intents to proceed
      errors
    };
  }

  private checkForAmbiguity(intent: any, entities: any, query: any): { isAmbiguous: boolean; reasons: string[]; suggestions: string[] } {
    const reasons: string[] = [];
    const suggestions: string[] = [];

    // Multiple high-confidence intents
    if (intent.confidence < 0.8 && intent.confidence > 0.4) {
      reasons.push('Multiple possible interpretations of your request');
      suggestions.push('Try being more specific about what you want to do');
    }

    // Competing entity interpretations
    const entityTypeGroups = new Map<string, any[]>();
    entities.entities.forEach((entity: any) => {
      const type = entity.type;
      if (!entityTypeGroups.has(type)) {
        entityTypeGroups.set(type, []);
      }
      entityTypeGroups.get(type)!.push(entity);
    });

    // Check for conflicting entities
    for (const [type, entityGroup] of entityTypeGroups.entries()) {
      if (entityGroup.length > 1 && type === EntityType.RECORD_TYPE) {
        reasons.push('Multiple record types mentioned');
        suggestions.push('Specify which record type you want to query');
      }
    }

    // Vague field references
    const hasVagueFieldReferences = entities.entities.some((entity: any) => 
      entity.type === EntityType.FIELD_VALUE && entity.confidence < 0.6
    );

    if (hasVagueFieldReferences) {
      reasons.push('Unclear field references');
      suggestions.push('Be more specific about which fields to search or filter by');
    }

    // Query generation warnings
    if (query?.warnings?.length > 0) {
      reasons.push(...query.warnings);
    }

    // Low overall confidence
    const overallConfidence = (intent.confidence + entities.confidence) / 2;
    if (overallConfidence < 0.6) {
      reasons.push('Low overall confidence in query interpretation');
      suggestions.push('Try rephrasing your query with more specific terms');
    }

    return {
      isAmbiguous: reasons.length > 0,
      reasons,
      suggestions
    };
  }

  private handleAmbiguousQuery(query: string, intent: any, entities: any, ambiguity: any, processingTime: number): NLPResult {
    logger.warn('Ambiguous query detected', {
      query,
      intent: intent.intent,
      reasons: ambiguity.reasons
    });

    const response = `I understand you want to ${intent.intent}, but your query could be interpreted in multiple ways:\n\n` +
      `**Issues detected:**\n${ambiguity.reasons.map((r: string) => `- ${r}`).join('\n')}\n\n` +
      `**Suggestions:**\n${ambiguity.suggestions.map((s: string) => `- ${s}`).join('\n')}\n\n` +
      `Please rephrase your query to be more specific.`;

    return {
      originalQuery: query,
      intent,
      entities,
      response,
      suggestions: ambiguity.suggestions,
      errors: ambiguity.reasons,
      processingTime
    };
  }

  private handleSpecialIntent(query: string, intent: any, entities: any, processingTime: number): NLPResult {
    let response: string;

    switch (intent.intent) {
      case IntentType.HELP:
        const helpTopic = entities.entities.find((e: any) => e.type === EntityType.RECORD_TYPE)?.normalizedValue;
        response = this.responseFormatter.formatHelp(helpTopic);
        break;

      case IntentType.GREETING:
        response = 'Hello! I\'m here to help you query NetSuite data. What would you like to find?';
        break;

      case IntentType.SCHEMA:
        const recordType = entities.entities.find((e: any) => e.type === EntityType.RECORD_TYPE)?.normalizedValue;
        if (recordType) {
          // This would typically fetch from schema service
          response = this.responseFormatter.formatSchema(recordType, ['id', 'name', 'email', 'status']);
        } else {
          response = 'Please specify which record type you want to see fields for (e.g., "what fields exist for customers")';
        }
        break;

      default:
        response = this.responseFormatter.formatHelp();
    }

    return {
      originalQuery: query,
      intent,
      entities,
      response,
      processingTime
    };
  }

  private createErrorResult(query: string, intent: any, entities: any, errors: string[], processingTime: number): NLPResult {
    const response = `I encountered issues processing your query:\n\n${errors.map(e => `- ${e}`).join('\n')}\n\nPlease try rephrasing your query or ask for help.`;

    return {
      originalQuery: query,
      intent,
      entities,
      response,
      errors,
      suggestions: this.generateErrorSuggestions(errors),
      processingTime
    };
  }

  private isSpecialIntent(intent: IntentType): boolean {
    return [IntentType.HELP, IntentType.GREETING, IntentType.SCHEMA].includes(intent);
  }

  private requiresQueryGeneration(intent: IntentType): boolean {
    return [IntentType.QUERY, IntentType.COUNT, IntentType.SEARCH].includes(intent);
  }

  private getRequiredEntitiesForIntent(intent: IntentType): EntityType[] {
    switch (intent) {
      case IntentType.QUERY:
      case IntentType.COUNT:
      case IntentType.SEARCH:
        return [EntityType.RECORD_TYPE];
      case IntentType.SCHEMA:
        return [EntityType.RECORD_TYPE];
      default:
        return [];
    }
  }

  private updateContext(query: string, intent: any, entities: any): void {
    if (!this.context) {
      this.context = {
        previousQueries: [],
        mentionedEntities: [],
        sessionId: this.generateSessionId()
      };
    }

    // Add to query history
    this.context.previousQueries.push(query);
    if (this.context.previousQueries.length > 10) {
      this.context.previousQueries.shift(); // Keep last 10 queries
    }

    // Update mentioned entities
    entities.entities.forEach((entity: any) => {
      if (entity.confidence > 0.7) {
        this.context!.mentionedEntities.push(entity);
      }
    });

    // Keep only recent entities (last 20)
    if (this.context.mentionedEntities.length > 20) {
      this.context.mentionedEntities = this.context.mentionedEntities.slice(-20);
    }

    // Set current record type if applicable
    const recordEntity = entities.entities.find((e: any) => e.type === EntityType.RECORD_TYPE);
    if (recordEntity) {
      this.context.currentRecordType = recordEntity.normalizedValue;
    }
  }

  private generateSuccessResponse(intent: any, entities: any, query: any): string {
    if (query) {
      return `I'll execute this query for you:\n\n\`\`\`sql\n${query.suiteql}\n\`\`\`\n\nConfidence: ${Math.round(intent.confidence * 100)}%`;
    } else {
      return `I understand you want to ${intent.intent}. How can I help you with that?`;
    }
  }

  private generateSuggestions(intent: any, entities: any): string[] {
    const suggestions: string[] = [];

    // Intent-based suggestions
    switch (intent.intent) {
      case IntentType.QUERY:
        suggestions.push('Add filters to narrow down results');
        suggestions.push('Specify which fields you want to see');
        break;
      case IntentType.COUNT:
        suggestions.push('Add conditions to count specific subsets');
        break;
      case IntentType.SEARCH:
        suggestions.push('Try different search terms');
        suggestions.push('Use partial matches for better results');
        break;
    }

    // Entity-based suggestions
    if (entities.entities.length === 0) {
      suggestions.push('Be more specific about what records to query');
    }

    return suggestions.slice(0, 3); // Limit to 3 suggestions
  }

  private generateErrorSuggestions(errors: string[]): string[] {
    const suggestions: string[] = [];

    errors.forEach(error => {
      if (error.includes('confidence')) {
        suggestions.push('Try using more specific terms');
      }
      if (error.includes('entities')) {
        suggestions.push('Specify the record type you want to query');
      }
      if (error.includes('ambiguous')) {
        suggestions.push('Clarify which specific field or value you mean');
      }
    });

    return suggestions;
  }

  private generateSessionId(): string {
    return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}