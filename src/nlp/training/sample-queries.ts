/**
 * Sample Queries for Testing and Demonstration
 * Real-world examples of NetSuite queries in natural language
 */

export const SAMPLE_QUERIES = {
  // Basic queries for different record types
  customers: [
    "Show all customers",
    "List active customers",
    "Display customers with email addresses",
    "Find customers in California", 
    "Show customer names and phone numbers",
    "List customers created this year",
    "Display top 10 customers by sales",
    "Show customers with outstanding balances"
  ],

  vendors: [
    "List all vendors",
    "Show active vendors",
    "Find vendors containing 'Supply' in name",
    "Display vendor contact information",
    "List vendors with unpaid bills",
    "Show vendors created last month"
  ],

  invoices: [
    "Show all invoices",
    "List paid invoices",
    "Find invoices over $5000",
    "Show invoices from December 2023",
    "Display overdue invoices",
    "List invoices for customer Acme Corp",
    "Show invoice totals by month",
    "Find invoices with specific terms"
  ],

  items: [
    "List all inventory items",
    "Show items with low stock",
    "Find items containing 'widget'",
    "Display item prices and quantities",
    "List discontinued items",
    "Show items by category",
    "Find items created this quarter"
  ],

  employees: [
    "Show all employees",
    "List active employees",
    "Find employees in Sales department",
    "Display employee contact details",
    "Show employees hired this year",
    "List employees by location"
  ],

  orders: [
    "Show recent sales orders",
    "List pending purchase orders",
    "Find orders over $10000",
    "Display orders by customer",
    "Show orders from last week",
    "List unfulfilled orders"
  ],

  // Complex queries with multiple conditions
  complex: [
    "Show active customers with outstanding invoices over $1000",
    "List items where quantity on hand is less than reorder point",
    "Find invoices from Q4 2023 that are still unpaid",
    "Show employees in Sales department hired after January 1, 2023",
    "Display vendors with orders placed in the last 30 days",
    "List customers with more than 5 invoices this year",
    "Show items with zero quantity and non-zero cost",
    "Find transactions between $500 and $5000 from last month"
  ],

  // Aggregation and summary queries
  analytics: [
    "Count total number of customers",
    "Sum of all invoice amounts this year",
    "Average order value by customer",
    "Total sales by month",
    "Count of items by category",
    "Maximum invoice amount this quarter",
    "Minimum employee salary by department",
    "Count of overdue invoices by customer"
  ],

  // Search and filter queries
  search: [
    "Search for customers containing 'Corp' in name",
    "Find invoices with memo containing 'rush order'",
    "Look for items with description like 'premium'",
    "Search employees with 'manager' in title",
    "Find vendors with phone numbers containing 555",
    "Search for transactions with reference number",
    "Look for customers with email domain 'gmail.com'"
  ],

  // Date-based queries  
  temporal: [
    "Show invoices from today",
    "List orders from yesterday",
    "Find customers created last week",
    "Display transactions from last month",
    "Show items modified this quarter",
    "List employees hired last year",
    "Find invoices due tomorrow",
    "Show payments received this week"
  ],

  // Status and condition queries
  conditional: [
    "Show customers where status is active",
    "List invoices that are not paid",
    "Find items where quantity is greater than 100",
    "Display orders with status pending approval",
    "Show vendors that are not inactive",
    "List transactions where amount equals zero",
    "Find customers with credit limit over $50000"
  ],

  // Field-specific queries
  fields: [
    "Show customer ID and company name only",
    "List invoice number, date, and amount",
    "Display item name, quantity, and price",
    "Show employee name and department",
    "List vendor name and phone number",
    "Display order number and customer name",
    "Show transaction date and reference"
  ],

  // Sorting and limiting queries
  ordering: [
    "Show customers ordered by name",
    "List invoices sorted by amount descending",
    "Display items ordered by quantity ascending",
    "Show first 5 customers by creation date",
    "List last 10 orders by date",
    "Display top customers by sales volume",
    "Show newest employees first"
  ],

  // Error-prone queries (for testing)
  problematic: [
    "Show everything",
    "List all records",
    "Find stuff",
    "Display some data",
    "Show records with something",
    "List things from somewhere",
    "Find all the information"
  ],

  // Context-dependent queries
  contextual: [
    "Show them", // Requires previous context
    "List those from last month", // Needs entity reference
    "Count how many", // Needs record type context
    "Display their details", // Requires entity context
    "Show the active ones", // Needs record type context
    "List recent ones", // Needs context and time frame
    "Find the expensive ones" // Needs context and threshold
  ]
};

/**
 * Query variations for testing synonym handling
 */
export const QUERY_VARIATIONS = {
  synonyms: {
    "Show customers": [
      "Display customers",
      "List customers", 
      "Get customers",
      "Retrieve customers",
      "Find customers"
    ],
    "Count invoices": [
      "How many invoices",
      "Number of invoices",
      "Total invoices",
      "Invoice count"
    ],
    "Active status": [
      "Status is active",
      "Status equals active",
      "Status = active",
      "Where active"
    ]
  },

  entity_variations: {
    "customers": ["customer", "clients", "client", "accounts", "account"],
    "vendors": ["vendor", "suppliers", "supplier", "providers", "provider"],
    "invoices": ["invoice", "bills", "bill", "statements", "statement"],
    "items": ["item", "products", "product", "inventory", "parts", "part"],
    "employees": ["employee", "staff", "workers", "worker", "personnel"]
  },

  field_variations: {
    "company name": ["name", "companyname", "company_name", "business name"],
    "email address": ["email", "email_address", "e-mail", "electronic mail"],
    "phone number": ["phone", "telephone", "phone_number", "tel"],
    "creation date": ["created", "date_created", "created_date", "datecreated"]
  }
};

/**
 * Performance test queries (ordered by expected complexity)
 */
export const PERFORMANCE_QUERIES = {
  simple: [
    "Show customers",
    "List items", 
    "Count invoices",
    "Display vendors"
  ],

  medium: [
    "Show active customers",
    "List items with quantity over 10",
    "Count paid invoices",
    "Find vendors containing 'Corp'"
  ],

  complex: [
    "Show customers with outstanding invoices over $1000",
    "List top 10 items by sales volume this year",
    "Count invoices by customer and month",
    "Find average order value by sales rep"
  ],

  very_complex: [
    "Show customers with more than 5 invoices totaling over $10000 created in the last 6 months, ordered by total amount",
    "List items where quantity on hand is below reorder point and there are pending purchase orders, grouped by vendor",
    "Find the monthly revenue trend for the top 20 customers over the past year, including invoice count and average order value"
  ]
};

/**
 * Expected response examples for different query types
 */
export const EXPECTED_RESPONSES = {
  successful_query: `Here are the results:

| id | companyname | email | status |
| --- | --- | --- | --- |
| 123 | Acme Corp | contact@acme.com | active |
| 124 | Beta Inc | info@beta.com | active |
| 125 | Gamma LLC | sales@gamma.com | active |

*Query executed in 45ms*`,

  count_result: `Count completed:

**Total: 1,234 records**

*Query executed in 23ms*`,

  search_result: `Search results:

| id | companyname | email |
| --- | --- | --- |
| 126 | Acme Industries | sales@acme-ind.com |
| 127 | Acme Services | support@acme-svc.com |

*Showing 2 of 2 total results*
*Query executed in 67ms*`,

  error_response: `I encountered an error while processing your request:

Unknown field name 'invalidfield' for record type 'customer'

**Try these instead:**
- Check available fields with "what fields exist for customers"
- Use common fields like 'name', 'email', or 'status'
- Ask for help with "help with customer fields"`,

  help_response: `# NetSuite Query Assistant Help

I can help you query NetSuite data using natural language. Here are some things you can ask:

## Query Examples:
- "Show all customers"
- "List invoices from last month" 
- "Count active employees"
- "Find customers containing 'Acme'"

## Supported Record Types:
- Customers, Vendors, Employees
- Items, Invoices, Sales Orders
- Transactions, Contacts

Ask me anything about your NetSuite data!`
};