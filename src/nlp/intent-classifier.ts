/**
 * Intent Classifier
 * Recognizes user intents from natural language queries using pattern matching
 */

import { IntentClassification, IntentType, TrainingExample } from '../types/nlp.js';
import { TextPreprocessor } from '../utils/text-preprocessor.js';

export class IntentClassifier {
  private intentPatterns: Map<IntentType, PatternRule[]>;
  private trainingData: TrainingExample[];
  private confidenceThreshold: number;

  constructor(confidenceThreshold: number = 0.6) {
    this.confidenceThreshold = confidenceThreshold;
    this.intentPatterns = new Map();
    this.trainingData = [];
    this.initializePatterns();
  }

  /**
   * Classify intent from natural language text
   */
  classify(text: string): IntentClassification {
    const cleanText = TextPreprocessor.cleanQuery(text);
    const expandedText = TextPreprocessor.expandSynonyms(cleanText);
    const keywords = TextPreprocessor.extractKeywords(expandedText);
    
    const scores = this.calculateIntentScores(expandedText, keywords);
    const bestIntent = this.getBestIntent(scores);
    
    return {
      intent: bestIntent.intent,
      confidence: bestIntent.score,
      patterns: bestIntent.matchedPatterns,
      metadata: {
        originalText: text,
        cleanText,
        expandedText,
        keywords,
        allScores: scores
      }
    };
  }

  /**
   * Add training examples to improve classification
   */
  addTrainingData(examples: TrainingExample[]): void {
    this.trainingData.push(...examples);
    this.updatePatternsFromTraining();
  }

  /**
   * Get classification confidence statistics
   */
  getClassificationStats(text: string): Record<IntentType, number> {
    const cleanText = TextPreprocessor.cleanQuery(text);
    const expandedText = TextPreprocessor.expandSynonyms(cleanText);
    const keywords = TextPreprocessor.extractKeywords(expandedText);
    
    return this.calculateIntentScores(expandedText, keywords);
  }

  private initializePatterns(): void {
    this.intentPatterns.set(IntentType.QUERY, [
      { pattern: /\b(show|list|display|get|find|search|retrieve)\b/i, weight: 0.8 },
      { pattern: /\b(what|where|which|how many)\b/i, weight: 0.7 },
      { pattern: /\b(customers?|vendors?|invoices?|items?|employees?)\b/i, weight: 0.6 },
      { pattern: /\b(from|in|with|having|where)\b/i, weight: 0.5 },
      { pattern: /\?$/, weight: 0.4 }
    ]);

    this.intentPatterns.set(IntentType.CREATE, [
      { pattern: /\b(create|make|add|insert|new)\b/i, weight: 0.9 },
      { pattern: /\b(record|entry|item|customer|vendor|invoice)\b/i, weight: 0.6 },
      { pattern: /\bwith\s+(name|amount|date|status)\b/i, weight: 0.5 }
    ]);

    this.intentPatterns.set(IntentType.UPDATE, [
      { pattern: /\b(update|change|modify|edit|alter|set)\b/i, weight: 0.9 },
      { pattern: /\b(to|from|with|as)\b/i, weight: 0.5 },
      { pattern: /\b(status|amount|date|name|description)\b/i, weight: 0.6 }
    ]);

    this.intentPatterns.set(IntentType.DELETE, [
      { pattern: /\b(delete|remove|drop|eliminate|cancel)\b/i, weight: 0.9 },
      { pattern: /\b(record|entry|item|customer|vendor)\b/i, weight: 0.6 }
    ]);

    this.intentPatterns.set(IntentType.COUNT, [
      { pattern: /\b(count|how many|number of|total)\b/i, weight: 0.9 },
      { pattern: /\b(customers?|vendors?|invoices?|items?|employees?)\b/i, weight: 0.7 },
      { pattern: /\b(in|during|from|to)\b/i, weight: 0.4 }
    ]);

    this.intentPatterns.set(IntentType.SEARCH, [
      { pattern: /\b(search|find|look for|locate)\b/i, weight: 0.8 },
      { pattern: /\b(contains|includes|matches|like)\b/i, weight: 0.6 },
      { pattern: /\b(name|description|email|phone)\b/i, weight: 0.5 }
    ]);

    this.intentPatterns.set(IntentType.HELP, [
      { pattern: /\b(help|assist|support|guide|explain)\b/i, weight: 0.9 },
      { pattern: /\b(how|what|can you|could you)\b/i, weight: 0.6 },
      { pattern: /\b(do|use|work|function)\b/i, weight: 0.5 }
    ]);

    this.intentPatterns.set(IntentType.SCHEMA, [
      { pattern: /\b(schema|structure|fields|columns|tables)\b/i, weight: 0.9 },
      { pattern: /\b(what fields|available fields|record types)\b/i, weight: 0.8 },
      { pattern: /\b(describe|show structure|metadata)\b/i, weight: 0.7 }
    ]);

    this.intentPatterns.set(IntentType.CONTEXT, [
      { pattern: /\b(context|remember|previous|last|before)\b/i, weight: 0.8 },
      { pattern: /\b(session|conversation|history)\b/i, weight: 0.7 },
      { pattern: /\b(that|those|they|it)\b/i, weight: 0.5 }
    ]);

    this.intentPatterns.set(IntentType.GREETING, [
      { pattern: /\b(hi|hello|hey|good morning|good afternoon|good evening)\b/i, weight: 0.9 },
      { pattern: /\b(thanks|thank you|bye|goodbye|see you)\b/i, weight: 0.8 }
    ]);
  }

  private calculateIntentScores(text: string, keywords: string[]): Record<IntentType, number> {
    const scores: Record<IntentType, number> = {} as Record<IntentType, number>;
    
    // Initialize all intents with zero score
    Object.values(IntentType).forEach(intent => {
      scores[intent] = 0;
    });

    // Calculate scores for each intent
    for (const [intent, patterns] of this.intentPatterns.entries()) {
      let intentScore = 0;
      const matchedPatterns: string[] = [];

      for (const rule of patterns) {
        const matches = text.match(rule.pattern);
        if (matches) {
          intentScore += rule.weight;
          matchedPatterns.push(rule.pattern.source);
        }
      }

      // Boost score based on keyword relevance
      const keywordBoost = this.calculateKeywordBoost(intent, keywords);
      intentScore += keywordBoost;

      // Normalize score
      scores[intent] = Math.min(intentScore, 1.0);
    }

    return scores;
  }

  private calculateKeywordBoost(intent: IntentType, keywords: string[]): number {
    const intentKeywords: Record<IntentType, string[]> = {
      [IntentType.QUERY]: ['show', 'list', 'display', 'get', 'find', 'search', 'what', 'where', 'which'],
      [IntentType.CREATE]: ['create', 'make', 'add', 'insert', 'new'],
      [IntentType.UPDATE]: ['update', 'change', 'modify', 'edit', 'alter', 'set'],
      [IntentType.DELETE]: ['delete', 'remove', 'drop', 'eliminate', 'cancel'],
      [IntentType.COUNT]: ['count', 'many', 'number', 'total'],
      [IntentType.SEARCH]: ['search', 'find', 'look', 'locate', 'contains', 'like'],
      [IntentType.HELP]: ['help', 'assist', 'support', 'guide', 'explain', 'how'],
      [IntentType.SCHEMA]: ['schema', 'structure', 'fields', 'columns', 'tables', 'describe'],
      [IntentType.CONTEXT]: ['context', 'remember', 'previous', 'last', 'before', 'that'],
      [IntentType.GREETING]: ['hi', 'hello', 'hey', 'thanks', 'thank', 'bye', 'goodbye'],
      [IntentType.UNKNOWN]: []
    };

    const relevantKeywords = intentKeywords[intent] || [];
    const matches = keywords.filter(keyword => 
      relevantKeywords.some(ik => keyword.includes(ik) || ik.includes(keyword))
    );

    return matches.length * 0.1; // Small boost per matching keyword
  }

  private getBestIntent(scores: Record<IntentType, number>): {intent: IntentType, score: number, matchedPatterns: string[]} {
    let bestIntent = IntentType.UNKNOWN;
    let bestScore = 0;
    let matchedPatterns: string[] = [];

    for (const [intent, score] of Object.entries(scores)) {
      if (score > bestScore && score >= this.confidenceThreshold) {
        bestIntent = intent as IntentType;
        bestScore = score;
      }
    }

    // Get patterns that contributed to the best intent
    if (bestIntent !== IntentType.UNKNOWN) {
      const patterns = this.intentPatterns.get(bestIntent);
      if (patterns) {
        matchedPatterns = patterns
          .filter(rule => rule.pattern.test(String(scores)))
          .map(rule => rule.pattern.source);
      }
    }

    return {
      intent: bestIntent,
      score: bestScore,
      matchedPatterns
    };
  }

  private updatePatternsFromTraining(): void {
    // This would be where we could use training data to improve patterns
    // For now, we'll keep the static patterns but this method provides
    // a hook for future machine learning improvements
    
    const intentCounts: Record<IntentType, number> = {} as Record<IntentType, number>;
    
    // Count training examples per intent
    this.trainingData.forEach(example => {
      intentCounts[example.intent] = (intentCounts[example.intent] || 0) + 1;
    });

    // Could adjust pattern weights based on training data frequency
    // This is a simplified approach - in a full ML system, we'd train
    // more sophisticated models here
  }
}

interface PatternRule {
  pattern: RegExp;
  weight: number;
}