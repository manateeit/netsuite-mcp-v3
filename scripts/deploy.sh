#!/bin/bash

# NetSuite MCP Server v3 Deployment Script
# This script builds and deploys the NetSuite MCP server with Docker

set -e

# Configuration
IMAGE_NAME="netsuite-mcp-server"
VERSION=${1:-"latest"}
TRANSPORT_MODE=${2:-"multi"}
ENVIRONMENT=${3:-"production"}

echo "=========================================="
echo "NetSuite MCP Server v3 Deployment"
echo "=========================================="
echo "Image: $IMAGE_NAME:$VERSION"
echo "Transport Mode: $TRANSPORT_MODE"
echo "Environment: $ENVIRONMENT"
echo "=========================================="

# Function to check if Docker is running
check_docker() {
    if ! docker info > /dev/null 2>&1; then
        echo "❌ Docker is not running. Please start Docker and try again."
        exit 1
    fi
    echo "✅ Docker is running"
}

# Function to check required files
check_requirements() {
    echo "📋 Checking requirements..."
    
    if [ ! -f ".env" ]; then
        echo "❌ .env file not found. Please create it from .env.example"
        exit 1
    fi
    
    if [ ! -f "Dockerfile" ]; then
        echo "❌ Dockerfile not found"
        exit 1
    fi
    
    if [ ! -f "docker-compose.yml" ]; then
        echo "❌ docker-compose.yml not found"
        exit 1
    fi
    
    echo "✅ All required files present"
}

# Function to build Docker image
build_image() {
    echo "🔨 Building Docker image..."
    
    # Build base image
    docker build \
        --target production \
        --tag $IMAGE_NAME:$VERSION \
        --tag $IMAGE_NAME:latest \
        .
    
    # Build transport-specific images
    case $TRANSPORT_MODE in
        "stdio")
            docker build --target stdio-only --tag $IMAGE_NAME:stdio-$VERSION .
            ;;
        "http")
            docker build --target http-only --tag $IMAGE_NAME:http-$VERSION .
            ;;
        "websocket")
            docker build --target websocket-only --tag $IMAGE_NAME:websocket-$VERSION .
            ;;
        "multi")
            docker build --target multi-transport --tag $IMAGE_NAME:multi-$VERSION .
            ;;
        *)
            echo "❌ Invalid transport mode: $TRANSPORT_MODE"
            echo "Valid modes: stdio, http, websocket, multi"
            exit 1
            ;;
    esac
    
    echo "✅ Docker image built successfully"
}

# Function to run tests
run_tests() {
    echo "🧪 Running tests..."
    
    # Run tests in a temporary container
    docker run --rm \
        --volume $(pwd):/app \
        --workdir /app \
        node:20-alpine \
        sh -c "npm ci && npm test"
    
    echo "✅ Tests passed"
}

# Function to deploy with Docker Compose
deploy_compose() {
    echo "🚀 Deploying with Docker Compose..."
    
    # Stop existing containers
    docker-compose down --remove-orphans
    
    # Pull latest database and Redis images
    docker-compose pull postgres redis
    
    # Start services
    case $TRANSPORT_MODE in
        "http")
            docker-compose --profile http-only up -d
            ;;
        "websocket")
            docker-compose --profile websocket-only up -d
            ;;
        "multi")
            docker-compose up -d netsuite-mcp postgres redis
            ;;
        *)
            echo "❌ Docker Compose deployment not supported for $TRANSPORT_MODE mode"
            echo "Use 'docker run' for stdio mode"
            exit 1
            ;;
    esac
    
    echo "✅ Services deployed successfully"
}

# Function to deploy single container
deploy_single() {
    echo "🚀 Deploying single container..."
    
    # Stop existing container
    docker stop netsuite-mcp-$TRANSPORT_MODE 2>/dev/null || true
    docker rm netsuite-mcp-$TRANSPORT_MODE 2>/dev/null || true
    
    # Run new container
    case $TRANSPORT_MODE in
        "stdio")
            docker run -d \
                --name netsuite-mcp-stdio \
                --env-file .env \
                --restart unless-stopped \
                $IMAGE_NAME:stdio-$VERSION
            ;;
        "http")
            docker run -d \
                --name netsuite-mcp-http \
                --env-file .env \
                -p 3000:3000 \
                --restart unless-stopped \
                $IMAGE_NAME:http-$VERSION
            ;;
        "websocket")
            docker run -d \
                --name netsuite-mcp-websocket \
                --env-file .env \
                -p 3001:3001 \
                --restart unless-stopped \
                $IMAGE_NAME:websocket-$VERSION
            ;;
        "multi")
            docker run -d \
                --name netsuite-mcp-multi \
                --env-file .env \
                -p 3000:3000 \
                -p 3001:3001 \
                -p 8080:8080 \
                --restart unless-stopped \
                $IMAGE_NAME:multi-$VERSION
            ;;
    esac
    
    echo "✅ Container deployed successfully"
}

# Function to show deployment status
show_status() {
    echo ""
    echo "📊 Deployment Status"
    echo "===================="
    
    if command -v docker-compose > /dev/null && [ -f "docker-compose.yml" ]; then
        docker-compose ps
    else
        docker ps --filter "name=netsuite-mcp"
    fi
    
    echo ""
    echo "🔗 Available Endpoints:"
    
    case $TRANSPORT_MODE in
        "http")
            echo "  • HTTP API: http://localhost:3000"
            echo "  • Health Check: http://localhost:3000/health"
            ;;
        "websocket")
            echo "  • WebSocket: ws://localhost:3001"
            ;;
        "multi")
            echo "  • HTTP API: http://localhost:3000"
            echo "  • WebSocket: ws://localhost:3001"
            echo "  • MCP HTTP: http://localhost:8080"
            echo "  • Health Check: http://localhost:3000/health"
            ;;
        "stdio")
            echo "  • MCP stdio transport (use with Claude Desktop)"
            ;;
    esac
}

# Function to show logs
show_logs() {
    echo ""
    echo "📄 Recent Logs:"
    echo "==============="
    
    if command -v docker-compose > /dev/null; then
        docker-compose logs --tail=20 netsuite-mcp
    else
        docker logs --tail=20 netsuite-mcp-$TRANSPORT_MODE
    fi
}

# Main execution
main() {
    check_docker
    check_requirements
    
    # Skip tests in development
    if [ "$ENVIRONMENT" != "development" ]; then
        run_tests
    fi
    
    build_image
    
    # Choose deployment method
    if [ "$TRANSPORT_MODE" = "multi" ] && command -v docker-compose > /dev/null; then
        deploy_compose
    else
        deploy_single
    fi
    
    # Wait for services to start
    echo "⏳ Waiting for services to start..."
    sleep 10
    
    show_status
    
    # Show logs only if requested
    if [ "$4" = "--logs" ]; then
        show_logs
    fi
    
    echo ""
    echo "🎉 Deployment completed successfully!"
    echo ""
    echo "Next steps:"
    echo "  • Check health: curl http://localhost:3000/health"
    echo "  • View logs: docker logs netsuite-mcp-$TRANSPORT_MODE"
    echo "  • Stop services: docker-compose down"
}

# Help function
show_help() {
    echo "Usage: $0 [version] [transport_mode] [environment] [--logs]"
    echo ""
    echo "Arguments:"
    echo "  version       Docker image version (default: latest)"
    echo "  transport_mode Transport mode: stdio|http|websocket|multi (default: multi)"
    echo "  environment   Environment: development|production (default: production)"
    echo "  --logs        Show logs after deployment"
    echo ""
    echo "Examples:"
    echo "  $0                                    # Deploy latest version with multi transport"
    echo "  $0 v1.0.0 http production           # Deploy specific version with HTTP transport"
    echo "  $0 latest websocket development --logs  # Deploy with WebSocket and show logs"
    echo ""
    echo "Transport Modes:"
    echo "  stdio     - MCP stdio transport only"
    echo "  http      - HTTP REST API only"
    echo "  websocket - WebSocket real-time only"
    echo "  multi     - All transports (recommended)"
}

# Check for help flag
if [ "$1" = "--help" ] || [ "$1" = "-h" ]; then
    show_help
    exit 0
fi

# Run main function
main