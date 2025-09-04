# Multi-stage build for NetSuite MCP Server v3
FROM node:20-alpine AS base

# Install system dependencies
RUN apk add --no-cache \
    ca-certificates \
    tzdata \
    && update-ca-certificates

# Set timezone to UTC
ENV TZ=UTC

# Create app directory
WORKDIR /app

# Copy package files
COPY package*.json ./
COPY tsconfig.json ./

# Install dependencies
RUN npm ci --only=production --silent

# Development stage
FROM base AS development

# Install development dependencies
RUN npm ci --silent

# Copy source code
COPY . .

# Expose ports
EXPOSE 3000 3001 8080

# Command for development
CMD ["npm", "run", "dev"]

# Build stage
FROM base AS builder

# Install all dependencies (including dev)
RUN npm ci --silent

# Copy source code
COPY . .

# Build the application
RUN npm run build

# Production stage
FROM node:20-alpine AS production

# Install system dependencies for production
RUN apk add --no-cache \
    ca-certificates \
    tzdata \
    dumb-init \
    && update-ca-certificates

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S netsuite -u 1001

# Set timezone
ENV TZ=UTC

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install production dependencies only
RUN npm ci --only=production --silent && \
    npm cache clean --force

# Copy built application from builder stage
COPY --from=builder /app/dist ./dist/
COPY --from=builder /app/config ./config/

# Create logs directory and set permissions
RUN mkdir -p logs && \
    chown -R netsuite:nodejs /app

# Switch to non-root user
USER netsuite

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD node -e "require('http').get('http://localhost:3000/health', (res) => { process.exit(res.statusCode === 200 ? 0 : 1) })" || exit 1

# Expose ports
EXPOSE 3000 3001 8080

# Use dumb-init for proper signal handling
ENTRYPOINT ["dumb-init", "--"]

# Default command
CMD ["node", "dist/main.js"]

# Multi-transport stage for specific transport modes
FROM production AS stdio-only
ENV TRANSPORT_MODE=stdio
CMD ["node", "dist/simple-enhanced-server.js", "--transport", "stdio"]

FROM production AS http-only
ENV TRANSPORT_MODE=http
EXPOSE 3000
CMD ["node", "dist/simple-enhanced-server.js", "--transport", "http", "--port", "3000"]

FROM production AS websocket-only  
ENV TRANSPORT_MODE=websocket
EXPOSE 3001
CMD ["node", "dist/simple-enhanced-server.js", "--transport", "websocket", "--port", "3001"]

FROM production AS multi-transport
ENV TRANSPORT_MODE=multi
EXPOSE 3000 3001 8080
CMD ["node", "dist/simple-enhanced-server.js", "--transport", "multi", "--port", "3000"]