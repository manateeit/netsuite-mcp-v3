#!/bin/bash

# Test script for NetSuite MCP server

# Check if .env file exists
if [ ! -f ".env" ]; then
  echo "ERROR: .env file not found!"
  echo "Please create a .env file with your NetSuite credentials:"
  echo ""
  echo "NETSUITE_ACCOUNT_ID=your_account_id"
  echo "NETSUITE_CONSUMER_KEY=your_consumer_key"
  echo "NETSUITE_CONSUMER_SECRET=your_consumer_secret"
  echo "NETSUITE_TOKEN_ID=your_token_id"
  echo "NETSUITE_TOKEN_SECRET=your_token_secret"
  exit 1
fi

# Load environment variables
export $(cat .env | xargs)

# Build if needed
if [ ! -d "dist" ]; then
  echo "Building TypeScript files..."
  npm run build
fi

echo "Starting NetSuite MCP server for testing..."
echo ""
echo "You can test with these commands:"
echo '1. List tools: {"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
echo '2. Test connection: {"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"test_connection","arguments":{}}}'
echo '3. Discover schema: {"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"discover_schema","arguments":{}}}'
echo ""
echo "Starting server..."
echo ""

node dist/netsuite-local-server.js