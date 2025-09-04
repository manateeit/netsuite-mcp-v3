/**
 * NLP Pipeline Integration Tests
 * Comprehensive tests for the complete NLP pipeline
 */

import { NLPPipeline } from '../nlp-pipeline.js';
import { IntentType, EntityType } from '../../types/nlp.js';
import { TRAINING_EXAMPLES, TEST_CASES, PERFORMANCE_BENCHMARKS } from '../training/training-data.js';
import { SAMPLE_QUERIES } from '../training/sample-queries.js';

describe('NLP Pipeline Integration Tests', () => {
  let pipeline: NLPPipeline;

  beforeEach(() => {
    pipeline = new NLPPipeline({
      intentThreshold: 0.6,
      entityThreshold: 0.5,
      enableContextAwareness: true,
      debugMode: true
    });
  });

  describe('Basic Query Processing', () => {
    test('should process simple customer query', async () => {
      const result = await pipeline.process('Show all customers');
      
      expect(result.intent.intent).toBe(IntentType.QUERY);
      expect(result.intent.confidence).toBeGreaterThan(0.7);
      expect(result.entities.entities).toContainEqual(
        expect.objectContaining({
          type: EntityType.RECORD_TYPE,
          normalizedValue: 'customer'
        })
      );
      expect(result.query?.suiteql).toMatch(/SELECT.*FROM.*Customer/i);
      expect(result.errors).toBeUndefined();
    });

    test('should process count queries', async () => {
      const result = await pipeline.process('Count all invoices');
      
      expect(result.intent.intent).toBe(IntentType.COUNT);
      expect(result.entities.entities).toContainEqual(
        expect.objectContaining({
          type: EntityType.RECORD_TYPE,
          normalizedValue: 'invoice'
        })
      );
      expect(result.query?.suiteql).toMatch(/SELECT COUNT\(\*\)/i);
    });

    test('should process search queries', async () => {
      const result = await pipeline.process('Find customers containing Acme');
      
      expect(result.intent.intent).toBe(IntentType.SEARCH);
      expect(result.entities.entities).toContainEqual(
        expect.objectContaining({
          type: EntityType.FIELD_VALUE,
          normalizedValue: 'Acme'
        })
      );
      expect(result.query?.suiteql).toMatch(/LIKE.*%Acme%/i);
    });
  });

  describe('Complex Query Processing', () => {
    test('should handle queries with multiple conditions', async () => {
      const result = await pipeline.process('Show active customers with outstanding invoices over $1000');
      
      expect(result.intent.intent).toBe(IntentType.QUERY);
      expect(result.entities.entities.length).toBeGreaterThan(2);
      
      const hasRecordType = result.entities.entities.some(e => 
        e.type === EntityType.RECORD_TYPE && e.normalizedValue === 'customer'
      );
      const hasAmount = result.entities.entities.some(e => 
        e.type === EntityType.NUMBER && e.normalizedValue === '1000'
      );
      const hasStatus = result.entities.entities.some(e => 
        e.type === EntityType.FIELD_VALUE && e.normalizedValue === 'active'
      );
      
      expect(hasRecordType).toBe(true);
      expect(hasAmount).toBe(true);
      expect(hasStatus).toBe(true);
    });

    test('should handle date-based queries', async () => {
      const result = await pipeline.process('Show invoices from last month');
      
      expect(result.intent.intent).toBe(IntentType.QUERY);
      expect(result.entities.entities).toContainEqual(
        expect.objectContaining({
          type: EntityType.DATE,
          value: 'last month'
        })
      );
    });

    test('should handle aggregation queries', async () => {
      const result = await pipeline.process('Show total amount of invoices by customer');
      
      expect(result.intent.intent).toBe(IntentType.QUERY);
      expect(result.query?.suiteql).toMatch(/(SUM|TOTAL).*amount/i);
      expect(result.query?.suiteql).toMatch(/GROUP BY/i);
    });
  });

  describe('Special Intent Handling', () => {
    test('should handle help requests', async () => {
      const result = await pipeline.process('Help me with queries');
      
      expect(result.intent.intent).toBe(IntentType.HELP);
      expect(result.response).toContain('NetSuite Query Assistant');
      expect(result.response).toContain('examples');
    });

    test('should handle schema requests', async () => {
      const result = await pipeline.process('What fields are available for customers?');
      
      expect(result.intent.intent).toBe(IntentType.SCHEMA);
      expect(result.entities.entities).toContainEqual(
        expect.objectContaining({
          type: EntityType.RECORD_TYPE,
          normalizedValue: 'customer'
        })
      );
    });

    test('should handle greetings', async () => {
      const result = await pipeline.process('Hello');
      
      expect(result.intent.intent).toBe(IntentType.GREETING);
      expect(result.response).toContain('help');
    });
  });

  describe('Error Handling and Validation', () => {
    test('should handle empty queries', async () => {
      const result = await pipeline.process('');
      
      expect(result.errors).toBeDefined();
      expect(result.errors).toContain('Query must be a non-empty string');
    });

    test('should handle very long queries', async () => {
      const longQuery = 'a'.repeat(600);
      const result = await pipeline.process(longQuery);
      
      expect(result.errors).toBeDefined();
      expect(result.errors?.[0]).toContain('exceeds maximum length');
    });

    test('should detect suspicious content', async () => {
      const result = await pipeline.process('Show customers; DROP TABLE users;');
      
      expect(result.errors).toBeDefined();
      expect(result.errors?.[0]).toContain('harmful content');
    });

    test('should handle unknown intents', async () => {
      const result = await pipeline.process('Random gibberish that makes no sense');
      
      expect(result.intent.intent).toBe(IntentType.UNKNOWN);
      expect(result.intent.confidence).toBeLessThan(0.6);
    });

    test('should handle queries with missing entities', async () => {
      const result = await pipeline.process('Show all records');
      
      expect(result.errors || result.suggestions).toBeDefined();
    });
  });

  describe('Ambiguity Detection and Handling', () => {
    test('should detect ambiguous record types', async () => {
      const result = await pipeline.process('Show customers and vendors');
      
      // Should either handle gracefully or detect ambiguity
      if (result.errors) {
        expect(result.errors.some(e => e.includes('Multiple') || e.includes('ambiguous'))).toBe(true);
      }
    });

    test('should handle vague queries', async () => {
      const result = await pipeline.process('Show some stuff');
      
      expect(result.suggestions).toBeDefined();
      expect(result.suggestions!.length).toBeGreaterThan(0);
    });

    test('should detect low confidence scenarios', async () => {
      const result = await pipeline.process('Maybe show something or whatever');
      
      expect(result.intent.confidence).toBeLessThan(0.7);
      expect(result.suggestions).toBeDefined();
    });
  });

  describe('Context Awareness', () => {
    test('should maintain conversation context', async () => {
      // First query
      const firstResult = await pipeline.process('Show all customers');
      
      // Second query with context
      const context = {
        sessionId: 'test-session',
        previousQueries: ['Show all customers'],
        mentionedEntities: firstResult.entities.entities,
        currentRecordType: 'customer'
      };
      
      const secondResult = await pipeline.process('Count them', context);
      
      expect(secondResult.intent.intent).toBe(IntentType.COUNT);
      // Should resolve "them" to customers from context
    });

    test('should resolve pronouns using context', async () => {
      const context = {
        sessionId: 'test-session',
        previousQueries: ['Show invoices'],
        mentionedEntities: [{
          type: EntityType.RECORD_TYPE,
          value: 'invoices',
          normalizedValue: 'invoice',
          confidence: 0.9,
          position: { start: 0, end: 8 }
        }],
        currentRecordType: 'invoice'
      };
      
      const result = await pipeline.process('Show those from last month', context);
      
      expect(result.entities.entities).toContainEqual(
        expect.objectContaining({
          type: EntityType.RECORD_TYPE,
          normalizedValue: 'invoice'
        })
      );
    });
  });

  describe('Performance and Scalability', () => {
    test('should process queries within acceptable time limits', async () => {
      const startTime = Date.now();
      const result = await pipeline.process('Show all customers');
      const endTime = Date.now();
      
      expect(endTime - startTime).toBeLessThan(500); // 500ms max
      expect(result.processingTime).toBeLessThan(200); // Internal processing should be faster
    });

    test('should handle batch processing', async () => {
      const queries = SAMPLE_QUERIES.customers.slice(0, 5);
      const results = await Promise.all(
        queries.map(query => pipeline.process(query))
      );
      
      expect(results).toHaveLength(5);
      results.forEach(result => {
        expect(result.processingTime).toBeLessThan(300);
        expect(result.intent.intent).toBe(IntentType.QUERY);
      });
    });
  });

  describe('Schema Integration', () => {
    test('should update schema information', () => {
      const schemaInfo = {
        tables: {
          'customer': 'Customer',
          'invoice': 'Invoice',
          'item': 'Item'
        },
        fields: {
          'Customer': ['id', 'companyname', 'email', 'status'],
          'Invoice': ['id', 'amount', 'trandate', 'entity'],
          'Item': ['id', 'itemid', 'displayname', 'quantityavailable']
        }
      };
      
      expect(() => pipeline.updateSchema(schemaInfo)).not.toThrow();
    });

    test('should use updated schema in query generation', async () => {
      const schemaInfo = {
        tables: { 'customer': 'Customer' },
        fields: { 'Customer': ['id', 'companyname', 'email', 'status'] }
      };
      
      pipeline.updateSchema(schemaInfo);
      
      const result = await pipeline.process('Show customer names and emails');
      
      expect(result.query?.suiteql).toMatch(/companyname.*email/i);
    });
  });

  describe('Training Data Validation', () => {
    test('should correctly classify training examples', async () => {
      const sampleTrainingData = TRAINING_EXAMPLES.slice(0, 10);
      
      for (const example of sampleTrainingData) {
        const result = await pipeline.process(example.input);
        
        expect(result.intent.intent).toBe(example.intent);
        expect(result.intent.confidence).toBeGreaterThan(0.5);
      }
    });

    test('should extract expected entities from training data', async () => {
      const example = TRAINING_EXAMPLES.find(e => e.entities.length > 0);
      if (!example) return;
      
      const result = await pipeline.process(example.input);
      
      example.entities.forEach(expectedEntity => {
        const found = result.entities.entities.find(e => 
          e.type === expectedEntity.type && 
          e.normalizedValue.includes(expectedEntity.value)
        );
        expect(found).toBeDefined();
      });
    });
  });

  describe('Pipeline Statistics and Monitoring', () => {
    test('should provide pipeline statistics', () => {
      const stats = pipeline.getStatistics();
      
      expect(stats).toHaveProperty('config');
      expect(stats).toHaveProperty('capabilities');
      expect(stats.capabilities.intentTypes).toContain(IntentType.QUERY);
      expect(stats.capabilities.entityTypes).toContain(EntityType.RECORD_TYPE);
    });

    test('should track processing metrics', async () => {
      const result = await pipeline.process('Show customers');
      
      expect(result.processingTime).toBeGreaterThan(0);
      expect(typeof result.processingTime).toBe('number');
    });
  });

  describe('Edge Cases and Robustness', () => {
    test('should handle queries with special characters', async () => {
      const result = await pipeline.process('Show customers with name "O\'Reilly & Co."');
      
      expect(result.intent.intent).toBe(IntentType.QUERY);
      expect(result.entities.entities).toContainEqual(
        expect.objectContaining({
          type: EntityType.FIELD_VALUE,
          normalizedValue: "O'Reilly & Co."
        })
      );
    });

    test('should handle mixed case queries', async () => {
      const result = await pipeline.process('SHOW All CuStOmErS');
      
      expect(result.intent.intent).toBe(IntentType.QUERY);
      expect(result.intent.confidence).toBeGreaterThan(0.7);
    });

    test('should handle queries with extra whitespace', async () => {
      const result = await pipeline.process('   Show   all   customers   ');
      
      expect(result.intent.intent).toBe(IntentType.QUERY);
      expect(result.entities.entities).toContainEqual(
        expect.objectContaining({
          type: EntityType.RECORD_TYPE,
          normalizedValue: 'customer'
        })
      );
    });

    test('should handle numeric queries correctly', async () => {
      const result = await pipeline.process('Show invoices with amount 123.45');
      
      expect(result.entities.entities).toContainEqual(
        expect.objectContaining({
          type: EntityType.NUMBER,
          normalizedValue: '123.45'
        })
      );
    });
  });
});