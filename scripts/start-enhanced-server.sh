#!/bin/bash

# Enhanced NetSuite MCP Server Startup Script
# Provides easy startup with different configurations

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Default values
TRANSPORT="multi"
PORT="3000"
HOST="localhost"
ENV_FILE=".env"
LOG_LEVEL="info"

# Function to show usage
show_usage() {
    echo -e "${BLUE}Enhanced NetSuite MCP Server Startup Script${NC}"
    echo
    echo "Usage: $0 [options]"
    echo
    echo "Options:"
    echo "  -t, --transport TYPE    Transport type: stdio, http, websocket, multi (default: multi)"
    echo "  -p, --port PORT         Port number for HTTP/WebSocket (default: 3000)"
    echo "  -h, --host HOST         Host for HTTP/WebSocket (default: localhost)"
    echo "  -e, --env FILE          Environment file path (default: .env)"
    echo "  -l, --log-level LEVEL   Log level: debug, info, warn, error (default: info)"
    echo "  --no-agents             Disable agent system"
    echo "  --no-nlp                Disable NLP pipeline"
    echo "  --no-db                 Disable database persistence"
    echo "  --demo                  Run with demo configuration"
    echo "  --help                  Show this help message"
    echo
    echo "Examples:"
    echo "  $0                                    # Start with multi-transport"
    echo "  $0 -t http -p 8080                   # HTTP server on port 8080"
    echo "  $0 -t multi --demo                   # Multi-transport demo mode"
    echo "  $0 -t stdio                          # MCP stdio mode for Claude Desktop"
    echo
    exit 0
}

# Function to check prerequisites
check_prerequisites() {
    echo -e "${BLUE}Checking prerequisites...${NC}"
    
    # Check if Node.js is installed
    if ! command -v node &> /dev/null; then
        echo -e "${RED}Error: Node.js is not installed${NC}"
        exit 1
    fi
    
    # Check if TypeScript build exists
    if [ ! -d "dist" ]; then
        echo -e "${YELLOW}Warning: TypeScript build not found. Building...${NC}"
        npm run build
    fi
    
    # Check if main.js exists
    if [ ! -f "dist/main.js" ]; then
        echo -e "${RED}Error: dist/main.js not found. Run 'npm run build' first.${NC}"
        exit 1
    fi
    
    # Check environment file
    if [ ! -f "$ENV_FILE" ]; then
        echo -e "${YELLOW}Warning: Environment file $ENV_FILE not found${NC}"
        if [ -f ".env.example" ]; then
            echo -e "${YELLOW}Consider copying .env.example to $ENV_FILE${NC}"
        fi
    fi
    
    echo -e "${GREEN}Prerequisites check passed${NC}"
}

# Function to load environment variables
load_environment() {
    if [ -f "$ENV_FILE" ]; then
        echo -e "${BLUE}Loading environment from $ENV_FILE${NC}"
        set -o allexport
        source "$ENV_FILE"
        set +o allexport
    else
        echo -e "${YELLOW}No environment file found, using system environment${NC}"
    fi
}

# Function to validate NetSuite configuration
validate_netsuite_config() {
    echo -e "${BLUE}Validating NetSuite configuration...${NC}"
    
    local missing_vars=()
    
    if [ -z "$NETSUITE_ACCOUNT_ID" ]; then
        missing_vars+=("NETSUITE_ACCOUNT_ID")
    fi
    
    if [ -z "$NETSUITE_CONSUMER_KEY" ]; then
        missing_vars+=("NETSUITE_CONSUMER_KEY")
    fi
    
    if [ -z "$NETSUITE_CONSUMER_SECRET" ]; then
        missing_vars+=("NETSUITE_CONSUMER_SECRET")
    fi
    
    if [ -z "$NETSUITE_TOKEN_ID" ]; then
        missing_vars+=("NETSUITE_TOKEN_ID")
    fi
    
    if [ -z "$NETSUITE_TOKEN_SECRET" ]; then
        missing_vars+=("NETSUITE_TOKEN_SECRET")
    fi
    
    if [ ${#missing_vars[@]} -ne 0 ]; then
        echo -e "${RED}Error: Missing required NetSuite environment variables:${NC}"
        for var in "${missing_vars[@]}"; do
            echo -e "${RED}  - $var${NC}"
        done
        echo -e "${YELLOW}Please set these variables in $ENV_FILE or your environment${NC}"
        exit 1
    fi
    
    echo -e "${GREEN}NetSuite configuration is valid${NC}"
}

# Function to show server info
show_server_info() {
    echo -e "${GREEN}🚀 Starting Enhanced NetSuite MCP Server${NC}"
    echo -e "${BLUE}Configuration:${NC}"
    echo -e "  Transport: $TRANSPORT"
    echo -e "  Port: $PORT"
    echo -e "  Host: $HOST"
    echo -e "  Log Level: $LOG_LEVEL"
    echo -e "  Environment File: $ENV_FILE"
    echo -e "  Node Version: $(node --version)"
    echo -e "  NetSuite Account: ${NETSUITE_ACCOUNT_ID:-'Not configured'}"
    echo
}

# Function to show access information
show_access_info() {
    case $TRANSPORT in
        "stdio")
            echo -e "${GREEN}📡 MCP Server running on stdio transport${NC}"
            echo -e "Use with Claude Desktop or other MCP clients"
            ;;
        "http")
            echo -e "${GREEN}📡 HTTP Server running on http://${HOST}:${PORT}${NC}"
            echo -e "API Endpoints:"
            echo -e "  Health Check: http://${HOST}:${PORT}/health"
            echo -e "  Status: http://${HOST}:${PORT}/status"
            echo -e "  Agents: http://${HOST}:${PORT}/api/agents"
            ;;
        "websocket")
            echo -e "${GREEN}📡 WebSocket Server running on ws://${HOST}:${PORT}${NC}"
            echo -e "Connect using Socket.IO client"
            ;;
        "multi")
            echo -e "${GREEN}📡 Multi-transport server running:${NC}"
            echo -e "  HTTP API: http://${HOST}:${PORT}"
            echo -e "  WebSocket: ws://${HOST}:$((PORT + 1))"
            echo -e "  stdio: Available for MCP clients"
            ;;
    esac
}

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        -t|--transport)
            TRANSPORT="$2"
            shift 2
            ;;
        -p|--port)
            PORT="$2"
            shift 2
            ;;
        -h|--host)
            HOST="$2"
            shift 2
            ;;
        -e|--env)
            ENV_FILE="$2"
            shift 2
            ;;
        -l|--log-level)
            LOG_LEVEL="$2"
            shift 2
            ;;
        --no-agents)
            NO_AGENTS="true"
            shift
            ;;
        --no-nlp)
            NO_NLP="true"
            shift
            ;;
        --no-db)
            NO_DB="true"
            shift
            ;;
        --demo)
            DEMO_MODE="true"
            shift
            ;;
        --help)
            show_usage
            ;;
        *)
            echo -e "${RED}Unknown option: $1${NC}"
            show_usage
            ;;
    esac
done

# Validate transport type
if [[ ! "$TRANSPORT" =~ ^(stdio|http|websocket|multi)$ ]]; then
    echo -e "${RED}Error: Invalid transport type '$TRANSPORT'${NC}"
    echo -e "Valid options: stdio, http, websocket, multi"
    exit 1
fi

# Main execution
main() {
    echo -e "${BLUE}Enhanced NetSuite MCP Server v3.0${NC}"
    echo
    
    # Check prerequisites
    check_prerequisites
    
    # Load environment
    load_environment
    
    # Set log level
    export LOG_LEVEL="$LOG_LEVEL"
    
    # Validate NetSuite config (unless in demo mode)
    if [ "$DEMO_MODE" != "true" ]; then
        validate_netsuite_config
    else
        echo -e "${YELLOW}Demo mode: Skipping NetSuite configuration validation${NC}"
        # Set demo environment variables
        export NETSUITE_ACCOUNT_ID="demo-account"
        export NETSUITE_CONSUMER_KEY="demo-key"
        export NETSUITE_CONSUMER_SECRET="demo-secret"
        export NETSUITE_TOKEN_ID="demo-token"
        export NETSUITE_TOKEN_SECRET="demo-token-secret"
    fi
    
    # Show server info
    show_server_info
    
    # Build command line arguments
    ARGS=(
        "--transport" "$TRANSPORT"
        "--port" "$PORT"
        "--host" "$HOST"
    )
    
    if [ "$NO_AGENTS" = "true" ]; then
        ARGS+=("--no-agents")
    fi
    
    if [ "$NO_NLP" = "true" ]; then
        ARGS+=("--no-nlp")
    fi
    
    if [ -n "$DATABASE_URL" ] && [ "$NO_DB" != "true" ]; then
        ARGS+=("--database-url" "$DATABASE_URL")
    fi
    
    # Show access info
    show_access_info
    echo
    
    # Start the server
    echo -e "${GREEN}Starting server...${NC}"
    node dist/main.js "${ARGS[@]}"
}

# Handle Ctrl+C gracefully
trap 'echo -e "\n${YELLOW}Shutting down server...${NC}"; exit 0' INT

# Run main function
main