/**
 * Response Formatter
 * Formats query results and system messages into natural language responses
 */

import { IntentType, ResponseTemplate, NLPResult } from '../types/nlp.js';

export class ResponseFormatter {
  private templates: Map<IntentType, ResponseTemplate>;
  private maxResultsInline: number;

  constructor(maxResultsInline: number = 10) {
    this.maxResultsInline = maxResultsInline;
    this.templates = new Map();
    this.initializeTemplates();
  }

  /**
   * Format a successful query response
   */
  formatQuerySuccess(nlpResult: NLPResult, queryResults: any[], executionTime?: number): string {
    const template = this.templates.get(nlpResult.intent.intent);
    if (!template) {
      return this.formatGenericSuccess(queryResults, executionTime);
    }

    const baseResponse = this.selectRandomTemplate(template.success);
    const formattedResults = this.formatResults(nlpResult.intent.intent, queryResults);
    const additionalInfo = this.formatAdditionalInfo(nlpResult, executionTime);

    return `${baseResponse}\n\n${formattedResults}${additionalInfo}`;
  }

  /**
   * Format an error response
   */
  formatError(nlpResult: NLPResult, error: string): string {
    const template = this.templates.get(nlpResult.intent.intent);
    if (!template) {
      return this.formatGenericError(error);
    }

    const baseResponse = this.selectRandomTemplate(template.error);
    const suggestions = this.formatSuggestions(template.suggestions);

    return `${baseResponse}\n\nError: ${error}${suggestions}`;
  }

  /**
   * Format help response
   */
  formatHelp(topic?: string): string {
    if (topic) {
      return this.formatTopicHelp(topic);
    }

    return `# NetSuite Query Assistant Help

I can help you query NetSuite data using natural language. Here are some things you can ask:

## Query Examples:
- "Show all customers"
- "List invoices from last month"
- "Count active employees"
- "Find customers containing 'Acme'"
- "Show top 10 sales orders by amount"

## Supported Record Types:
- Customers, Vendors, Employees
- Items, Invoices, Sales Orders, Purchase Orders
- Transactions, Contacts, Opportunities

## Supported Operations:
- **Query**: Show, list, display, get, find
- **Count**: Count, how many, number of
- **Search**: Search, find, contains, like
- **Filter**: Where, with, having specific conditions

## Tips:
- Be specific about what fields you want to see
- Use date ranges like "from last month" or "between Jan 1 and Dec 31"
- Include filtering conditions like "status = active"
- Ask for help on specific topics like "help with dates" or "help with customers"

Ask me anything about your NetSuite data!`;
  }

  /**
   * Format schema information
   */
  formatSchema(recordType: string, fields: string[]): string {
    return `# ${this.capitalizeFirstLetter(recordType)} Record Schema

Available fields for ${recordType} records:

${fields.map(field => `- **${field}**`).join('\n')}

## Usage Examples:
- "Show ${recordType} name and email"
- "List ${recordType} where status = active"
- "Count ${recordType} created this month"

You can use any of these field names in your queries.`;
  }

  /**
   * Format suggestions based on query intent
   */
  formatQuerySuggestions(nlpResult: NLPResult): string {
    const template = this.templates.get(nlpResult.intent.intent);
    if (!template || !nlpResult.suggestions?.length) {
      return '';
    }

    const suggestions = nlpResult.suggestions.slice(0, 3); // Limit to top 3
    return `\n\n**Suggestions:**\n${suggestions.map(s => `- ${s}`).join('\n')}`;
  }

  /**
   * Format query explanation
   */
  formatExplanation(nlpResult: NLPResult): string {
    const parts: string[] = [];

    // Intent explanation
    parts.push(`**Intent:** ${nlpResult.intent.intent} (${Math.round(nlpResult.intent.confidence * 100)}% confident)`);

    // Entities found
    if (nlpResult.entities.entities.length > 0) {
      parts.push(`**Entities found:**`);
      nlpResult.entities.entities.forEach(entity => {
        parts.push(`- ${entity.type}: "${entity.value}" → ${entity.normalizedValue}`);
      });
    }

    // Generated query
    if (nlpResult.query) {
      parts.push(`**Generated Query:**\n\`\`\`sql\n${nlpResult.query.suiteql}\n\`\`\``);
    }

    // Warnings
    if (nlpResult.query?.warnings?.length) {
      parts.push(`**Warnings:**\n${nlpResult.query.warnings.map(w => `- ${w}`).join('\n')}`);
    }

    return parts.join('\n\n');
  }

  private initializeTemplates(): void {
    this.templates.set(IntentType.QUERY, {
      intent: IntentType.QUERY,
      success: [
        "Here are the results:",
        "Found the following records:",
        "Query completed successfully:",
        "Retrieved the data you requested:"
      ],
      error: [
        "I couldn't retrieve the data you requested.",
        "There was an issue with your query.",
        "Failed to fetch the records."
      ],
      suggestions: [
        "Try being more specific about which fields you want",
        "Check if the record type exists in NetSuite",
        "Consider adding filters to narrow down results"
      ],
      followUp: [
        "Would you like to see different fields?",
        "Do you want to filter these results further?",
        "Need help with a different query?"
      ]
    });

    this.templates.set(IntentType.COUNT, {
      intent: IntentType.COUNT,
      success: [
        "Count completed:",
        "Found this many records:",
        "Total count:",
        "Here's the count you requested:"
      ],
      error: [
        "I couldn't count the records.",
        "There was an issue counting the data.",
        "Count operation failed."
      ],
      suggestions: [
        "Try specifying the record type more clearly",
        "Check if the field names are correct",
        "Consider adding date ranges for better results"
      ],
      followUp: [
        "Would you like to see the actual records?",
        "Need a count with different criteria?",
        "Want to break this down by another field?"
      ]
    });

    this.templates.set(IntentType.SEARCH, {
      intent: IntentType.SEARCH,
      success: [
        "Search completed:",
        "Found matching records:",
        "Search results:",
        "Here's what I found:"
      ],
      error: [
        "Search failed to complete.",
        "I couldn't find any matching records.",
        "There was an issue with the search."
      ],
      suggestions: [
        "Try using different search terms",
        "Consider using partial matches",
        "Check spelling of search terms"
      ],
      followUp: [
        "Want to search for something else?",
        "Need to refine the search criteria?",
        "Would you like to see more details?"
      ]
    });

    this.templates.set(IntentType.HELP, {
      intent: IntentType.HELP,
      success: [
        "Here's the help information:",
        "I can assist you with:",
        "Available options:"
      ],
      error: [
        "I couldn't provide help on that topic.",
        "That help topic isn't available."
      ],
      suggestions: [
        "Try asking for general help",
        "Ask about specific record types",
        "Get help with query examples"
      ],
      followUp: [
        "Need help with something specific?",
        "Want to try a sample query?",
        "Any other questions?"
      ]
    });

    this.templates.set(IntentType.SCHEMA, {
      intent: IntentType.SCHEMA,
      success: [
        "Here's the schema information:",
        "Available fields and structure:",
        "Record schema details:"
      ],
      error: [
        "I couldn't retrieve the schema information.",
        "Schema details aren't available for that record type."
      ],
      suggestions: [
        "Try asking for a specific record type",
        "Check if the record type name is correct",
        "Ask for available record types"
      ],
      followUp: [
        "Want to see fields for another record type?",
        "Ready to try a query with these fields?",
        "Need examples using these fields?"
      ]
    });

    this.templates.set(IntentType.GREETING, {
      intent: IntentType.GREETING,
      success: [
        "Hello! I'm here to help you query NetSuite data.",
        "Hi there! What NetSuite information can I help you find?",
        "Greetings! Ready to explore your NetSuite data?"
      ],
      error: [],
      suggestions: [
        "Ask me to show records like customers or invoices",
        "Try counting records with specific criteria",
        "Search for records containing specific values"
      ],
      followUp: [
        "What would you like to query first?",
        "Need help getting started?",
        "Want to see some example queries?"
      ]
    });

    this.templates.set(IntentType.UNKNOWN, {
      intent: IntentType.UNKNOWN,
      success: [],
      error: [
        "I'm not sure what you're asking for.",
        "I couldn't understand that request.",
        "That doesn't match any query patterns I know."
      ],
      suggestions: [
        "Try asking to 'show' or 'list' specific records",
        "Ask for help to see available commands",
        "Be more specific about what data you want"
      ],
      followUp: [
        "Would you like to see some examples?",
        "Need help with query syntax?",
        "Want to try a different approach?"
      ]
    });
  }

  private formatResults(intent: IntentType, results: any[]): string {
    if (!results || results.length === 0) {
      return "No records found matching your criteria.";
    }

    switch (intent) {
      case IntentType.COUNT:
        return this.formatCountResults(results);
      case IntentType.QUERY:
      case IntentType.SEARCH:
        return this.formatTableResults(results);
      default:
        return this.formatGenericResults(results);
    }
  }

  private formatCountResults(results: any[]): string {
    if (results.length === 1 && typeof results[0].count !== 'undefined') {
      const count = results[0].count;
      return `**Total: ${count.toLocaleString()} record${count !== 1 ? 's' : ''}**`;
    }
    return `**Total: ${results.length.toLocaleString()} record${results.length !== 1 ? 's' : ''}**`;
  }

  private formatTableResults(results: any[]): string {
    if (results.length === 0) {
      return "No records found.";
    }

    // If too many results, show first few and summary
    if (results.length > this.maxResultsInline) {
      const preview = results.slice(0, this.maxResultsInline);
      const formatted = this.createResultsTable(preview);
      return `${formatted}\n\n*Showing ${this.maxResultsInline} of ${results.length} total results*`;
    }

    return this.createResultsTable(results);
  }

  private formatGenericResults(results: any[]): string {
    return this.formatTableResults(results);
  }

  private createResultsTable(results: any[]): string {
    if (results.length === 0) return "No results to display.";

    // Get all unique keys from results
    const allKeys = new Set<string>();
    results.forEach(result => {
      Object.keys(result).forEach(key => allKeys.add(key));
    });

    const keys = Array.from(allKeys).sort();
    
    // Create header
    const header = `| ${keys.join(' | ')} |`;
    const separator = `| ${keys.map(() => '---').join(' | ')} |`;
    
    // Create rows
    const rows = results.map(result => {
      const values = keys.map(key => {
        const value = result[key];
        if (value === null || value === undefined) return '';
        if (typeof value === 'object') return JSON.stringify(value);
        return String(value);
      });
      return `| ${values.join(' | ')} |`;
    });

    return [header, separator, ...rows].join('\n');
  }

  private formatAdditionalInfo(nlpResult: NLPResult, executionTime?: number): string {
    const parts: string[] = [];

    // Execution time
    if (executionTime) {
      parts.push(`\n*Query executed in ${executionTime}ms*`);
    }

    // Confidence info
    if (nlpResult.intent.confidence < 0.8) {
      parts.push(`\n*Confidence: ${Math.round(nlpResult.intent.confidence * 100)}% - Results may not match your exact intent*`);
    }

    // Warnings
    if (nlpResult.query?.warnings?.length) {
      parts.push(`\n**Warnings:**\n${nlpResult.query.warnings.map(w => `- ${w}`).join('\n')}`);
    }

    return parts.join('');
  }

  private formatSuggestions(suggestions: string[]): string {
    if (!suggestions.length) return '';
    
    return `\n\n**Try these instead:**\n${suggestions.slice(0, 3).map(s => `- ${s}`).join('\n')}`;
  }

  private formatGenericSuccess(results: any[], executionTime?: number): string {
    const count = results.length;
    const timeInfo = executionTime ? ` in ${executionTime}ms` : '';
    
    return `Found ${count} record${count !== 1 ? 's' : ''}${timeInfo}:\n\n${this.formatTableResults(results)}`;
  }

  private formatGenericError(error: string): string {
    return `I encountered an error while processing your request:\n\n${error}\n\nPlease try rephrasing your query or ask for help.`;
  }

  private formatTopicHelp(topic: string): string {
    const helpTopics: Record<string, string> = {
      'dates': `# Date Query Help

You can use various date formats and expressions:

**Absolute dates:**
- "2023-12-31"
- "December 31, 2023" 
- "12/31/2023"

**Relative dates:**
- "today", "yesterday", "tomorrow"
- "last week", "this month", "next quarter"
- "last 30 days", "past year"

**Date ranges:**
- "between 2023-01-01 and 2023-12-31"
- "from last month to today"
- "during Q1 2023"

**Examples:**
- "Show invoices from last month"
- "List customers created after 2023-01-01"
- "Count orders between yesterday and today"`,

      'customers': `# Customer Query Help

**Available fields:** id, companyname, email, phone, status, datecreated, subsidiary

**Examples:**
- "Show all customers"
- "List customers where status = active"
- "Find customers containing 'Acme'"
- "Count customers created this year"
- "Show customer name and email for active customers"`,

      'filters': `# Filter Query Help

**Operators:**
- equals: "status is active", "type = invoice"
- not equals: "status is not closed", "amount != 0"  
- greater/less: "amount > 1000", "quantity < 10"
- contains: "name contains 'Corp'", "description like 'test'"
- ranges: "amount between 100 and 1000"

**Examples:**
- "Show invoices where amount > 1000"
- "List customers with status not closed"
- "Find items containing 'widget' in description"`
    };

    return helpTopics[topic.toLowerCase()] || this.formatHelp();
  }

  private selectRandomTemplate(templates: string[]): string {
    if (templates.length === 0) return '';
    const index = Math.floor(Math.random() * templates.length);
    return templates[index];
  }

  private capitalizeFirstLetter(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }
}