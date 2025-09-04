/**
 * Text Preprocessing Utilities
 * Handles text normalization, tokenization, and preparation for NLP processing
 */

export class TextPreprocessor {
  private static readonly STOP_WORDS = new Set([
    'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from',
    'has', 'he', 'in', 'is', 'it', 'its', 'of', 'on', 'that', 'the',
    'to', 'was', 'will', 'with', 'would', 'could', 'should', 'can',
    'may', 'might', 'must', 'shall', 'have', 'had', 'been', 'being',
    'do', 'does', 'did', 'done', 'get', 'got', 'getting', 'give',
    'given', 'go', 'going', 'gone', 'make', 'making', 'made', 'take',
    'taking', 'taken', 'come', 'coming', 'came', 'see', 'seeing', 'seen',
    'know', 'knowing', 'known', 'think', 'thinking', 'thought', 'look',
    'looking', 'looked', 'use', 'using', 'used', 'work', 'working', 'worked'
  ]);

  private static readonly NETSUITE_SYNONYMS: Record<string, string[]> = {
    'customer': ['client', 'account', 'buyer', 'purchaser'],
    'vendor': ['supplier', 'provider', 'seller'],
    'invoice': ['bill', 'statement', 'receipt'],
    'item': ['product', 'sku', 'inventory', 'part'],
    'employee': ['staff', 'worker', 'personnel', 'team member'],
    'sales order': ['order', 'purchase', 'so'],
    'purchase order': ['po', 'requisition'],
    'transaction': ['record', 'entry', 'document'],
    'amount': ['total', 'sum', 'value', 'cost', 'price'],
    'date': ['when', 'time', 'timestamp'],
    'status': ['state', 'condition'],
    'name': ['title', 'label', 'description'],
    'show': ['list', 'display', 'get', 'find', 'search', 'retrieve'],
    'create': ['make', 'add', 'insert', 'new'],
    'update': ['change', 'modify', 'edit', 'alter'],
    'delete': ['remove', 'drop', 'eliminate'],
    'count': ['number', 'total', 'sum', 'how many']
  };

  private static readonly DATE_PATTERNS = [
    /\b(today|yesterday|tomorrow)\b/gi,
    /\b(last|this|next)\s+(week|month|quarter|year)\b/gi,
    /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g,
    /\b\d{4}-\d{2}-\d{2}\b/g,
    /\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2},?\s+\d{4}\b/gi,
    /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\s+\d{1,2},?\s+\d{4}\b/gi
  ];

  private static readonly NUMBER_PATTERNS = [
    /\b\d{1,3}(,\d{3})*(\.\d+)?\b/g,
    /\$\s*\d{1,3}(,\d{3})*(\.\d+)?\b/g,
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion)\b/gi
  ];

  /**
   * Normalize text for processing
   */
  static normalize(text: string): string {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^\w\s\-\']/g, ' ') // Keep alphanumeric, spaces, hyphens, apostrophes
      .replace(/\s+/g, ' '); // Collapse multiple spaces
  }

  /**
   * Tokenize text into words
   */
  static tokenize(text: string): string[] {
    const normalized = this.normalize(text);
    return normalized.split(/\s+/).filter(token => token.length > 0);
  }

  /**
   * Remove stop words from tokens
   */
  static removeStopWords(tokens: string[]): string[] {
    return tokens.filter(token => !this.STOP_WORDS.has(token));
  }

  /**
   * Extract meaningful keywords from text
   */
  static extractKeywords(text: string): string[] {
    const tokens = this.tokenize(text);
    const keywords = this.removeStopWords(tokens);
    
    // Remove very short words (likely not meaningful)
    return keywords.filter(word => word.length > 2);
  }

  /**
   * Expand synonyms to standard NetSuite terms
   */
  static expandSynonyms(text: string): string {
    let expanded = text.toLowerCase();
    
    for (const [standard, synonyms] of Object.entries(this.NETSUITE_SYNONYMS)) {
      for (const synonym of synonyms) {
        const regex = new RegExp(`\\b${synonym}\\b`, 'gi');
        expanded = expanded.replace(regex, standard);
      }
    }
    
    return expanded;
  }

  /**
   * Identify and normalize date expressions
   */
  static extractDates(text: string): Array<{value: string, start: number, end: number, normalized: string}> {
    const dates: Array<{value: string, start: number, end: number, normalized: string}> = [];
    
    for (const pattern of this.DATE_PATTERNS) {
      let match;
      pattern.lastIndex = 0; // Reset regex state
      
      while ((match = pattern.exec(text)) !== null) {
        const value = match[0];
        const normalized = this.normalizeDateExpression(value);
        
        dates.push({
          value,
          start: match.index,
          end: match.index + value.length,
          normalized
        });
      }
    }
    
    return dates.sort((a, b) => a.start - b.start);
  }

  /**
   * Extract and normalize numbers
   */
  static extractNumbers(text: string): Array<{value: string, start: number, end: number, normalized: number}> {
    const numbers: Array<{value: string, start: number, end: number, normalized: number}> = [];
    
    for (const pattern of this.NUMBER_PATTERNS) {
      let match;
      pattern.lastIndex = 0;
      
      while ((match = pattern.exec(text)) !== null) {
        const value = match[0];
        const normalized = this.normalizeNumber(value);
        
        if (!isNaN(normalized)) {
          numbers.push({
            value,
            start: match.index,
            end: match.index + value.length,
            normalized
          });
        }
      }
    }
    
    return numbers.sort((a, b) => a.start - b.start);
  }

  /**
   * Calculate similarity between two strings using Jaccard index
   */
  static calculateSimilarity(str1: string, str2: string): number {
    const tokens1 = new Set(this.tokenize(str1));
    const tokens2 = new Set(this.tokenize(str2));
    
    const intersection = new Set([...tokens1].filter(x => tokens2.has(x)));
    const union = new Set([...tokens1, ...tokens2]);
    
    return union.size === 0 ? 0 : intersection.size / union.size;
  }

  /**
   * Find the most similar string from a list
   */
  static findMostSimilar(target: string, candidates: string[]): {value: string, similarity: number} | null {
    if (candidates.length === 0) return null;
    
    let bestMatch = candidates[0];
    let bestSimilarity = this.calculateSimilarity(target, bestMatch);
    
    for (let i = 1; i < candidates.length; i++) {
      const similarity = this.calculateSimilarity(target, candidates[i]);
      if (similarity > bestSimilarity) {
        bestSimilarity = similarity;
        bestMatch = candidates[i];
      }
    }
    
    return {
      value: bestMatch,
      similarity: bestSimilarity
    };
  }

  /**
   * Clean query text for processing
   */
  static cleanQuery(query: string): string {
    return query
      .replace(/^\s*(please\s+)?(can\s+you\s+)?(could\s+you\s+)?(would\s+you\s+)?/i, '')
      .replace(/\?+$/, '')
      .trim();
  }

  private static normalizeDateExpression(dateStr: string): string {
    const lower = dateStr.toLowerCase();
    const now = new Date();
    
    switch (lower) {
      case 'today':
        return now.toISOString().split('T')[0];
      case 'yesterday':
        const yesterday = new Date(now);
        yesterday.setDate(yesterday.getDate() - 1);
        return yesterday.toISOString().split('T')[0];
      case 'tomorrow':
        const tomorrow = new Date(now);
        tomorrow.setDate(tomorrow.getDate() + 1);
        return tomorrow.toISOString().split('T')[0];
      default:
        // Try to parse as a standard date
        const parsed = new Date(dateStr);
        return isNaN(parsed.getTime()) ? dateStr : parsed.toISOString().split('T')[0];
    }
  }

  private static normalizeNumber(numStr: string): number {
    // Remove currency symbols and commas
    const cleaned = numStr.replace(/[\$,]/g, '');
    
    // Handle word numbers (simplified)
    const wordNumbers: Record<string, number> = {
      'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5,
      'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10,
      'eleven': 11, 'twelve': 12, 'thirteen': 13, 'fourteen': 14, 'fifteen': 15,
      'sixteen': 16, 'seventeen': 17, 'eighteen': 18, 'nineteen': 19, 'twenty': 20,
      'thirty': 30, 'forty': 40, 'fifty': 50, 'sixty': 60, 'seventy': 70,
      'eighty': 80, 'ninety': 90, 'hundred': 100, 'thousand': 1000,
      'million': 1000000, 'billion': 1000000000
    };
    
    const lower = cleaned.toLowerCase();
    if (wordNumbers[lower]) {
      return wordNumbers[lower];
    }
    
    return parseFloat(cleaned);
  }
}