/**
 * Training Data for NLP Pipeline
 * Sample data and structures for training and testing the NLP components
 */

import { TrainingExample, IntentType, EntityType } from '../../types/nlp.js';

export const TRAINING_EXAMPLES: TrainingExample[] = [
  // QUERY intent examples
  {
    input: "Show all customers",
    intent: IntentType.QUERY,
    entities: [
      { type: EntityType.RECORD_TYPE, value: "customers", start: 9, end: 18 }
    ],
    expectedQuery: "SELECT * FROM Customer",
    metadata: { complexity: "simple", pattern: "show_all" }
  },
  {
    input: "List active customers with email addresses",
    intent: IntentType.QUERY,
    entities: [
      { type: EntityType.RECORD_TYPE, value: "customers", start: 12, end: 21 },
      { type: EntityType.FIELD_NAME, value: "email", start: 27, end: 32 },
      { type: EntityType.FIELD_VALUE, value: "active", start: 5, end: 11 }
    ],
    expectedQuery: "SELECT companyname, email FROM Customer WHERE status = 'active'",
    metadata: { complexity: "medium", pattern: "filtered_query" }
  },
  {
    input: "Show invoices where amount is greater than 1000",
    intent: IntentType.QUERY,
    entities: [
      { type: EntityType.RECORD_TYPE, value: "invoices", start: 5, end: 13 },
      { type: EntityType.FIELD_NAME, value: "amount", start: 20, end: 26 },
      { type: EntityType.OPERATOR, value: "greater than", start: 30, end: 42 },
      { type: EntityType.NUMBER, value: "1000", start: 43, end: 47 }
    ],
    expectedQuery: "SELECT * FROM Invoice WHERE amount > 1000",
    metadata: { complexity: "medium", pattern: "numeric_filter" }
  },

  // COUNT intent examples
  {
    input: "Count all customers",
    intent: IntentType.COUNT,
    entities: [
      { type: EntityType.RECORD_TYPE, value: "customers", start: 10, end: 19 }
    ],
    expectedQuery: "SELECT COUNT(*) as count FROM Customer",
    metadata: { complexity: "simple", pattern: "count_all" }
  },
  {
    input: "How many active invoices are there?",
    intent: IntentType.COUNT,
    entities: [
      { type: EntityType.RECORD_TYPE, value: "invoices", start: 16, end: 24 },
      { type: EntityType.FIELD_VALUE, value: "active", start: 9, end: 15 }
    ],
    expectedQuery: "SELECT COUNT(*) as count FROM Invoice WHERE status = 'active'",
    metadata: { complexity: "medium", pattern: "count_filtered" }
  },

  // SEARCH intent examples
  {
    input: "Find customers containing 'Acme'",
    intent: IntentType.SEARCH,
    entities: [
      { type: EntityType.RECORD_TYPE, value: "customers", start: 5, end: 14 },
      { type: EntityType.OPERATOR, value: "containing", start: 15, end: 25 },
      { type: EntityType.FIELD_VALUE, value: "Acme", start: 27, end: 31 }
    ],
    expectedQuery: "SELECT * FROM Customer WHERE companyname LIKE '%Acme%'",
    metadata: { complexity: "medium", pattern: "text_search" }
  },
  {
    input: "Search for items like 'widget'",
    intent: IntentType.SEARCH,
    entities: [
      { type: EntityType.RECORD_TYPE, value: "items", start: 11, end: 16 },
      { type: EntityType.OPERATOR, value: "like", start: 17, end: 21 },
      { type: EntityType.FIELD_VALUE, value: "widget", start: 23, end: 29 }
    ],
    expectedQuery: "SELECT * FROM Item WHERE itemid LIKE '%widget%'",
    metadata: { complexity: "medium", pattern: "item_search" }
  },

  // Date-based queries
  {
    input: "Show invoices from last month",
    intent: IntentType.QUERY,
    entities: [
      { type: EntityType.RECORD_TYPE, value: "invoices", start: 5, end: 13 },
      { type: EntityType.DATE, value: "last month", start: 19, end: 29 }
    ],
    expectedQuery: "SELECT * FROM Invoice WHERE EXTRACT(MONTH FROM trandate) = EXTRACT(MONTH FROM CURRENT_DATE - INTERVAL '1' MONTH)",
    metadata: { complexity: "complex", pattern: "date_filter" }
  },

  // Complex queries with multiple conditions
  {
    input: "List customers where status is active and created this year",
    intent: IntentType.QUERY,
    entities: [
      { type: EntityType.RECORD_TYPE, value: "customers", start: 5, end: 14 },
      { type: EntityType.FIELD_NAME, value: "status", start: 21, end: 27 },
      { type: EntityType.OPERATOR, value: "is", start: 28, end: 30 },
      { type: EntityType.FIELD_VALUE, value: "active", start: 31, end: 37 },
      { type: EntityType.DATE, value: "this year", start: 50, end: 59 }
    ],
    expectedQuery: "SELECT * FROM Customer WHERE status = 'active' AND EXTRACT(YEAR FROM datecreated) = EXTRACT(YEAR FROM CURRENT_DATE)",
    metadata: { complexity: "complex", pattern: "multiple_conditions" }
  },

  // Aggregation queries
  {
    input: "Show total amount of invoices by customer",
    intent: IntentType.QUERY,
    entities: [
      { type: EntityType.FIELD_NAME, value: "amount", start: 11, end: 17 },
      { type: EntityType.RECORD_TYPE, value: "invoices", start: 21, end: 29 },
      { type: EntityType.RECORD_TYPE, value: "customer", start: 33, end: 41 }
    ],
    expectedQuery: "SELECT entity, SUM(amount) as total FROM Invoice GROUP BY entity",
    metadata: { complexity: "complex", pattern: "aggregation" }
  },

  // HELP intent examples
  {
    input: "Help me with queries",
    intent: IntentType.HELP,
    entities: [],
    metadata: { complexity: "simple", pattern: "general_help" }
  },
  {
    input: "How do I search for customers?",
    intent: IntentType.HELP,
    entities: [
      { type: EntityType.RECORD_TYPE, value: "customers", start: 20, end: 29 }
    ],
    metadata: { complexity: "simple", pattern: "specific_help" }
  },

  // SCHEMA intent examples
  {
    input: "What fields are available for customers?",
    intent: IntentType.SCHEMA,
    entities: [
      { type: EntityType.RECORD_TYPE, value: "customers", start: 30, end: 39 }
    ],
    metadata: { complexity: "simple", pattern: "field_inquiry" }
  },

  // Greeting examples
  {
    input: "Hello",
    intent: IntentType.GREETING,
    entities: [],
    metadata: { complexity: "simple", pattern: "greeting" }
  },
  {
    input: "Thanks for your help",
    intent: IntentType.GREETING,
    entities: [],
    metadata: { complexity: "simple", pattern: "thanks" }
  },

  // Edge cases and complex scenarios
  {
    input: "Show me the top 5 customers by total invoice amount from Q1 2023",
    intent: IntentType.QUERY,
    entities: [
      { type: EntityType.RECORD_TYPE, value: "customers", start: 16, end: 25 },
      { type: EntityType.LIMIT, value: "5", start: 12, end: 13 },
      { type: EntityType.FIELD_NAME, value: "amount", start: 43, end: 49 },
      { type: EntityType.DATE, value: "Q1 2023", start: 55, end: 62 }
    ],
    expectedQuery: "SELECT c.companyname, SUM(i.amount) as total FROM Customer c JOIN Invoice i ON c.id = i.entity WHERE EXTRACT(QUARTER FROM i.trandate) = 1 AND EXTRACT(YEAR FROM i.trandate) = 2023 GROUP BY c.id, c.companyname ORDER BY total DESC LIMIT 5",
    metadata: { complexity: "very_complex", pattern: "top_n_with_join" }
  }
];

/**
 * Test cases for validating NLP pipeline components
 */
export const TEST_CASES = {
  intentClassification: [
    { input: "Show all customers", expectedIntent: IntentType.QUERY, minConfidence: 0.8 },
    { input: "Count invoices", expectedIntent: IntentType.COUNT, minConfidence: 0.8 },
    { input: "Search for items", expectedIntent: IntentType.SEARCH, minConfidence: 0.8 },
    { input: "Help with queries", expectedIntent: IntentType.HELP, minConfidence: 0.8 },
    { input: "What fields exist", expectedIntent: IntentType.SCHEMA, minConfidence: 0.7 }
  ],

  entityExtraction: [
    {
      input: "Show customers with active status",
      expectedEntities: [
        { type: EntityType.RECORD_TYPE, value: "customers" },
        { type: EntityType.FIELD_VALUE, value: "active" }
      ]
    },
    {
      input: "Count invoices where amount > 1000",
      expectedEntities: [
        { type: EntityType.RECORD_TYPE, value: "invoices" },
        { type: EntityType.FIELD_NAME, value: "amount" },
        { type: EntityType.OPERATOR, value: "greater than" },
        { type: EntityType.NUMBER, value: "1000" }
      ]
    }
  ],

  queryGeneration: [
    {
      input: "Show all customers",
      expectedPattern: /SELECT .* FROM Customer/i
    },
    {
      input: "Count active invoices", 
      expectedPattern: /SELECT COUNT\(\*\).*FROM Invoice.*WHERE.*active/i
    }
  ]
};

/**
 * Performance benchmarks for different query types
 */
export const PERFORMANCE_BENCHMARKS = {
  simple_queries: {
    description: "Basic SELECT queries without conditions",
    examples: ["Show customers", "List items", "Display invoices"],
    expectedProcessingTime: 50, // milliseconds
    expectedConfidence: 0.9
  },
  
  filtered_queries: {
    description: "Queries with WHERE conditions",
    examples: ["Show active customers", "List items where quantity > 10"],
    expectedProcessingTime: 100,
    expectedConfidence: 0.8
  },
  
  complex_queries: {
    description: "Queries with joins, aggregations, and multiple conditions",
    examples: ["Show top customers by sales amount", "Count invoices by month"],
    expectedProcessingTime: 200,
    expectedConfidence: 0.7
  },
  
  ambiguous_queries: {
    description: "Queries that might have multiple interpretations",
    examples: ["Show orders", "List all records", "Find everything"],
    expectedProcessingTime: 150,
    expectedConfidence: 0.6
  }
};

/**
 * Common query patterns and their templates
 */
export const QUERY_PATTERNS = {
  // Basic patterns
  show_all: {
    patterns: ["show all {record}", "list {record}", "display {record}"],
    template: "SELECT * FROM {table}",
    confidence: 0.9
  },
  
  count_all: {
    patterns: ["count {record}", "how many {record}", "number of {record}"],
    template: "SELECT COUNT(*) as count FROM {table}",
    confidence: 0.9
  },
  
  // Filtered patterns
  filtered_query: {
    patterns: [
      "show {record} where {field} {operator} {value}",
      "list {record} with {field} {value}",
      "find {record} having {field} {operator} {value}"
    ],
    template: "SELECT * FROM {table} WHERE {field} {operator} '{value}'",
    confidence: 0.8
  },
  
  // Search patterns
  text_search: {
    patterns: [
      "find {record} containing {value}",
      "search {record} like {value}",
      "show {record} with {value} in name"
    ],
    template: "SELECT * FROM {table} WHERE companyname LIKE '%{value}%'",
    confidence: 0.8
  },
  
  // Date patterns
  date_range: {
    patterns: [
      "show {record} from {date}",
      "list {record} between {date1} and {date2}",
      "find {record} created {date}"
    ],
    template: "SELECT * FROM {table} WHERE trandate >= '{date}'",
    confidence: 0.7
  },
  
  // Aggregation patterns
  aggregation: {
    patterns: [
      "total {field} of {record}",
      "sum of {field} for {record}",
      "average {field} by {record}"
    ],
    template: "SELECT SUM({field}) as total FROM {table}",
    confidence: 0.7
  }
};

/**
 * Error scenarios for testing error handling
 */
export const ERROR_SCENARIOS = [
  {
    input: "",
    expectedError: "Empty query provided",
    errorType: "validation_error"
  },
  {
    input: "Show records from nonexistent table",
    expectedError: "Unknown record type",
    errorType: "schema_error"
  },
  {
    input: "List customers where invalidfield = value",
    expectedError: "Unknown field name",
    errorType: "field_error"
  },
  {
    input: "Random words that make no sense",
    expectedError: "Could not understand query intent",
    errorType: "intent_error"
  },
  {
    input: "Show customers where amount > not_a_number",
    expectedError: "Invalid numeric value",
    errorType: "type_error"
  }
];

/**
 * Context-aware query examples
 */
export const CONTEXT_EXAMPLES = [
  {
    previousQuery: "Show all customers",
    currentQuery: "Count them",
    expectedResolution: "Count customers",
    contextType: "pronoun_resolution"
  },
  {
    previousQuery: "List active invoices",
    currentQuery: "Show those from last month",
    expectedResolution: "Show active invoices from last month", 
    contextType: "reference_resolution"
  },
  {
    previousQuery: "Find customer named Acme Corp",
    currentQuery: "Show their invoices",
    expectedResolution: "Show invoices for Acme Corp",
    contextType: "entity_carryover"
  }
];