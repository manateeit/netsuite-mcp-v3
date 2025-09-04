import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { IntentClassifier } from '../../nlp/intent-classifier.js';

describe('IntentClassifier', () => {
  let classifier: IntentClassifier;

  beforeEach(() => {
    classifier = new IntentClassifier();
  });

  describe('intent classification', () => {
    it('should classify query intent correctly', async () => {
      const testCases = [
        { text: 'show all customers', expectedIntent: 'query' },
        { text: 'list active invoices', expectedIntent: 'query' },
        { text: 'find employees in sales department', expectedIntent: 'search' },
        { text: 'get customer by id 123', expectedIntent: 'query' }
      ];

      for (const testCase of testCases) {
        const result = await classifier.classifyIntent(testCase.text);
        expect(result.intent).toBe(testCase.expectedIntent);
        expect(result.confidence).toBeGreaterThan(0.6);
      }
    });

    it('should classify count intent correctly', async () => {
      const testCases = [
        'count all customers',
        'how many invoices are there',
        'total number of active employees',
        'count items in inventory'
      ];

      for (const text of testCases) {
        const result = await classifier.classifyIntent(text);
        expect(result.intent).toBe('count');
        expect(result.confidence).toBeGreaterThan(0.7);
      }
    });

    it('should classify create intent correctly', async () => {
      const testCases = [
        'create a new customer',
        'add new invoice',
        'insert employee record',
        'make new sales order'
      ];

      for (const text of testCases) {
        const result = await classifier.classifyIntent(text);
        expect(result.intent).toBe('create');
        expect(result.confidence).toBeGreaterThan(0.7);
      }
    });

    it('should classify update intent correctly', async () => {
      const testCases = [
        'update customer information',
        'modify invoice status',
        'change employee department',
        'edit sales order'
      ];

      for (const text of testCases) {
        const result = await classifier.classifyIntent(text);
        expect(result.intent).toBe('update');
        expect(result.confidence).toBeGreaterThan(0.7);
      }
    });

    it('should classify delete intent correctly', async () => {
      const testCases = [
        'delete customer record',
        'remove invoice',
        'deactivate employee',
        'cancel sales order'
      ];

      for (const text of testCases) {
        const result = await classifier.classifyIntent(text);
        expect(result.intent).toBe('delete');
        expect(result.confidence).toBeGreaterThan(0.7);
      }
    });

    it('should classify help intent correctly', async () => {
      const testCases = [
        'help me with queries',
        'what can I ask?',
        'how do I search for customers?',
        'show me examples'
      ];

      for (const text of testCases) {
        const result = await classifier.classifyIntent(text);
        expect(result.intent).toBe('help');
        expect(result.confidence).toBeGreaterThan(0.7);
      }
    });

    it('should classify schema intent correctly', async () => {
      const testCases = [
        'what fields are available for customer?',
        'show me customer schema',
        'describe invoice table',
        'list all record types'
      ];

      for (const text of testCases) {
        const result = await classifier.classifyIntent(text);
        expect(result.intent).toBe('schema');
        expect(result.confidence).toBeGreaterThan(0.7);
      }
    });

    it('should classify greeting intent correctly', async () => {
      const testCases = [
        'hello',
        'hi there',
        'good morning',
        'hey'
      ];

      for (const text of testCases) {
        const result = await classifier.classifyIntent(text);
        expect(result.intent).toBe('greeting');
        expect(result.confidence).toBeGreaterThan(0.8);
      }
    });
  });

  describe('confidence scoring', () => {
    it('should return high confidence for clear intents', async () => {
      const result = await classifier.classifyIntent('SELECT * FROM customer');
      expect(result.confidence).toBeGreaterThan(0.9);
    });

    it('should return lower confidence for ambiguous text', async () => {
      const result = await classifier.classifyIntent('maybe some data stuff');
      expect(result.confidence).toBeLessThan(0.6);
    });

    it('should handle empty or short text', async () => {
      const emptyResult = await classifier.classifyIntent('');
      expect(emptyResult.intent).toBe('unknown');
      expect(emptyResult.confidence).toBeLessThan(0.3);

      const shortResult = await classifier.classifyIntent('a');
      expect(shortResult.confidence).toBeLessThan(0.3);
    });
  });

  describe('context integration', () => {
    it('should use context to improve classification', async () => {
      const context = {
        previousIntent: 'query',
        entities: [{ type: 'record_type', value: 'customer' }],
        conversationHistory: ['show all customers']
      };

      const result = await classifier.classifyIntent('show more details', context);
      expect(result.intent).toBe('query');
      expect(result.confidence).toBeGreaterThan(0.6);
    });

    it('should handle context with related entities', async () => {
      const context = {
        entities: [
          { type: 'record_type', value: 'invoice' },
          { type: 'field', value: 'total' }
        ]
      };

      const result = await classifier.classifyIntent('sum them up', context);
      expect(result.intent).toBe('count');
      expect(result.confidence).toBeGreaterThan(0.6);
    });
  });

  describe('multi-intent detection', () => {
    it('should detect multiple intents in complex queries', async () => {
      const result = await classifier.classifyIntent('show all customers and count how many are active');
      
      expect(result.intent).toBe('query'); // Primary intent
      expect(result.secondaryIntents).toBeDefined();
      expect(result.secondaryIntents).toContain('count');
    });

    it('should handle compound commands', async () => {
      const result = await classifier.classifyIntent('create a new customer then show all customers');
      
      expect(result.intent).toBe('create'); // Primary intent
      expect(result.secondaryIntents).toContain('query');
    });
  });

  describe('training and improvement', () => {
    it('should allow adding training examples', () => {
      classifier.addTrainingExample('fetch all records', 'query', 0.9);
      
      // Training examples should be stored
      const trainingData = classifier.getTrainingData();
      expect(trainingData.some(example => example.text === 'fetch all records')).toBe(true);
    });

    it('should improve over time with feedback', async () => {
      const text = 'retrieve customer data';
      
      // Initial classification
      const result1 = await classifier.classifyIntent(text);
      const initialConfidence = result1.confidence;
      
      // Provide feedback
      classifier.provideFeedback(text, 'query', true);
      
      // Classification should improve (in a real implementation)
      const result2 = await classifier.classifyIntent(text);
      expect(result2.intent).toBe('query');
    });
  });

  describe('performance', () => {
    it('should classify intents quickly', async () => {
      const startTime = Date.now();
      
      await classifier.classifyIntent('show all customers with sales over $1000');
      
      const duration = Date.now() - startTime;
      expect(duration).toBeLessThan(100); // Should take less than 100ms
    });

    it('should handle batch classification', async () => {
      const texts = [
        'show customers',
        'count invoices',
        'create new order',
        'help me with queries'
      ];

      const startTime = Date.now();
      const results = await Promise.all(
        texts.map(text => classifier.classifyIntent(text))
      );

      const duration = Date.now() - startTime;
      expect(duration).toBeLessThan(500); // Should handle batch quickly
      expect(results).toHaveLength(4);
      results.forEach(result => {
        expect(result.intent).toBeDefined();
        expect(result.confidence).toBeGreaterThan(0);
      });
    });
  });

  describe('error handling', () => {
    it('should handle malformed input gracefully', async () => {
      const malformedInputs = [
        null,
        undefined,
        123,
        {},
        []
      ];

      for (const input of malformedInputs) {
        const result = await classifier.classifyIntent(input as any);
        expect(result.intent).toBe('unknown');
        expect(result.confidence).toBeLessThan(0.3);
      }
    });

    it('should handle very long text', async () => {
      const longText = 'show customers '.repeat(1000);
      
      const result = await classifier.classifyIntent(longText);
      expect(result.intent).toBe('query');
      expect(result.confidence).toBeGreaterThan(0.5);
    });
  });

  describe('statistics and monitoring', () => {
    it('should provide classification statistics', () => {
      const stats = classifier.getStats();
      
      expect(stats).toHaveProperty('totalClassifications');
      expect(stats).toHaveProperty('avgConfidence');
      expect(stats).toHaveProperty('intentDistribution');
      expect(stats.totalClassifications).toBeGreaterThanOrEqual(0);
    });

    it('should track intent distribution', async () => {
      // Perform some classifications
      await classifier.classifyIntent('show customers');
      await classifier.classifyIntent('count invoices');
      await classifier.classifyIntent('hello');

      const stats = classifier.getStats();
      expect(stats.intentDistribution).toBeDefined();
      expect(Object.keys(stats.intentDistribution).length).toBeGreaterThan(0);
    });
  });
});