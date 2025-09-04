-- NetSuite MCP Chatbot Database Schema
-- PostgreSQL Database Setup

-- Create database (run as superuser)
-- CREATE DATABASE netsuite_chatbot;
-- \c netsuite_chatbot;

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Core conversation and session management
CREATE TABLE conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR(255) NOT NULL,
    session_id VARCHAR(255) UNIQUE NOT NULL,
    title VARCHAR(255),
    status VARCHAR(50) DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    metadata JSONB DEFAULT '{}'
);

-- Create indexes for conversations
CREATE INDEX idx_conversations_user_id ON conversations(user_id);
CREATE INDEX idx_conversations_session_id ON conversations(session_id);
CREATE INDEX idx_conversations_status ON conversations(status);
CREATE INDEX idx_conversations_created_at ON conversations(created_at DESC);

-- Messages table for conversation history
CREATE TABLE messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
    role VARCHAR(50) NOT NULL CHECK (role IN ('user', 'assistant', 'agent', 'system')),
    content TEXT NOT NULL,
    message_type VARCHAR(50) DEFAULT 'text' CHECK (message_type IN ('text', 'query', 'result', 'error', 'clarification')),
    agent_id VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    metadata JSONB DEFAULT '{}',
    parent_message_id UUID REFERENCES messages(id)
);

-- Create indexes for messages
CREATE INDEX idx_messages_conversation_id ON messages(conversation_id);
CREATE INDEX idx_messages_role ON messages(role);
CREATE INDEX idx_messages_created_at ON messages(created_at DESC);
CREATE INDEX idx_messages_message_type ON messages(message_type);

-- Query execution and performance tracking
CREATE TABLE query_executions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID REFERENCES conversations(id),
    message_id UUID REFERENCES messages(id),
    original_message TEXT NOT NULL,
    processed_intent JSONB,
    generated_query TEXT NOT NULL,
    query_type VARCHAR(50) DEFAULT 'suiteql' CHECK (query_type IN ('suiteql', 'rest', 'hybrid')),
    execution_time_ms INTEGER,
    result_count INTEGER,
    success BOOLEAN DEFAULT TRUE,
    error_message TEXT,
    confidence_score DECIMAL(3,2),
    cached_result_id UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for query_executions
CREATE INDEX idx_query_executions_conversation_id ON query_executions(conversation_id);
CREATE INDEX idx_query_executions_success ON query_executions(success);
CREATE INDEX idx_query_executions_query_type ON query_executions(query_type);
CREATE INDEX idx_query_executions_execution_time ON query_executions(execution_time_ms);

-- NetSuite schema and metadata caching
CREATE TABLE netsuite_schema_cache (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    record_type VARCHAR(100) NOT NULL,
    fields JSONB NOT NULL,
    relationships JSONB DEFAULT '[]',
    custom_fields JSONB DEFAULT '[]',
    permissions JSONB DEFAULT '{}',
    last_updated TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    version INTEGER DEFAULT 1
);

-- Create unique index for schema cache
CREATE UNIQUE INDEX idx_netsuite_schema_record_type ON netsuite_schema_cache(record_type);
CREATE INDEX idx_netsuite_schema_last_updated ON netsuite_schema_cache(last_updated DESC);

-- User preferences and personalization
CREATE TABLE user_preferences (
    user_id VARCHAR(255) PRIMARY KEY,
    default_limit INTEGER DEFAULT 100 CHECK (default_limit > 0 AND default_limit <= 1000),
    preferred_date_format VARCHAR(50) DEFAULT 'YYYY-MM-DD',
    timezone VARCHAR(100) DEFAULT 'UTC',
    favorite_queries JSONB DEFAULT '[]',
    notification_settings JSONB DEFAULT '{}',
    language VARCHAR(10) DEFAULT 'en',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Agent performance and analytics
CREATE TABLE agent_interactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id VARCHAR(100) NOT NULL,
    interaction_type VARCHAR(50) NOT NULL,
    conversation_id UUID REFERENCES conversations(id),
    processing_time_ms INTEGER,
    success BOOLEAN DEFAULT TRUE,
    confidence_score DECIMAL(3,2),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    metadata JSONB DEFAULT '{}'
);

-- Create indexes for agent_interactions
CREATE INDEX idx_agent_interactions_agent_id ON agent_interactions(agent_id);
CREATE INDEX idx_agent_interactions_interaction_type ON agent_interactions(interaction_type);
CREATE INDEX idx_agent_interactions_created_at ON agent_interactions(created_at DESC);

-- Query result caching
CREATE TABLE query_cache (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    query_hash VARCHAR(64) UNIQUE NOT NULL,
    query_text TEXT NOT NULL,
    result_data JSONB,
    result_count INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    expires_at TIMESTAMP WITH TIME ZONE,
    hit_count INTEGER DEFAULT 0
);

-- Create indexes for query_cache
CREATE INDEX idx_query_cache_query_hash ON query_cache(query_hash);
CREATE INDEX idx_query_cache_expires_at ON query_cache(expires_at);
CREATE INDEX idx_query_cache_hit_count ON query_cache(hit_count DESC);

-- Entity extraction and NLP training data
CREATE TABLE extracted_entities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id UUID REFERENCES messages(id),
    entity_type VARCHAR(100) NOT NULL,
    entity_value TEXT NOT NULL,
    confidence_score DECIMAL(3,2),
    start_position INTEGER,
    end_position INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for extracted_entities
CREATE INDEX idx_extracted_entities_message_id ON extracted_entities(message_id);
CREATE INDEX idx_extracted_entities_entity_type ON extracted_entities(entity_type);
CREATE INDEX idx_extracted_entities_confidence ON extracted_entities(confidence_score DESC);

-- System configuration and feature flags
CREATE TABLE system_config (
    key VARCHAR(255) PRIMARY KEY,
    value JSONB NOT NULL,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Insert default configuration
INSERT INTO system_config (key, value, description) VALUES
    ('nlp_confidence_threshold', '0.7', 'Minimum confidence score for NLP processing'),
    ('query_cache_ttl_seconds', '3600', 'Time to live for cached query results'),
    ('max_conversation_length', '100', 'Maximum number of messages per conversation'),
    ('rate_limit_per_minute', '60', 'Rate limit for API requests per minute'),
    ('enable_query_caching', 'true', 'Enable/disable query result caching'),
    ('enable_schema_caching', 'true', 'Enable/disable NetSuite schema caching'),
    ('log_level', '"info"', 'Application log level'),
    ('maintenance_mode', 'false', 'Enable maintenance mode');

-- Create update trigger for timestamps
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Apply update triggers
CREATE TRIGGER update_conversations_updated_at BEFORE UPDATE ON conversations
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_user_preferences_updated_at BEFORE UPDATE ON user_preferences
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_system_config_updated_at BEFORE UPDATE ON system_config
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Create views for analytics
CREATE VIEW conversation_analytics AS
SELECT 
    DATE_TRUNC('day', c.created_at) as date,
    COUNT(*) as total_conversations,
    COUNT(DISTINCT c.user_id) as unique_users,
    AVG(m.message_count) as avg_messages_per_conversation,
    AVG(qe.execution_time_ms) as avg_query_time_ms,
    COUNT(CASE WHEN qe.success = true THEN 1 END) as successful_queries,
    COUNT(CASE WHEN qe.success = false THEN 1 END) as failed_queries
FROM conversations c
LEFT JOIN (
    SELECT conversation_id, COUNT(*) as message_count
    FROM messages
    GROUP BY conversation_id
) m ON c.id = m.conversation_id
LEFT JOIN query_executions qe ON c.id = qe.conversation_id
GROUP BY DATE_TRUNC('day', c.created_at)
ORDER BY date DESC;

CREATE VIEW agent_performance AS
SELECT 
    agent_id,
    interaction_type,
    COUNT(*) as total_interactions,
    AVG(processing_time_ms) as avg_processing_time,
    AVG(confidence_score) as avg_confidence,
    COUNT(CASE WHEN success = true THEN 1 END) * 100.0 / COUNT(*) as success_rate
FROM agent_interactions
WHERE created_at >= NOW() - INTERVAL '30 days'
GROUP BY agent_id, interaction_type
ORDER BY agent_id, interaction_type;

-- Cleanup procedures
CREATE OR REPLACE FUNCTION cleanup_old_data()
RETURNS void AS $$
BEGIN
    -- Delete conversations older than 1 year
    DELETE FROM conversations 
    WHERE created_at < NOW() - INTERVAL '1 year' 
    AND status = 'archived';
    
    -- Delete expired cache entries
    DELETE FROM query_cache 
    WHERE expires_at < NOW();
    
    -- Archive old conversations
    UPDATE conversations 
    SET status = 'archived' 
    WHERE created_at < NOW() - INTERVAL '6 months' 
    AND status = 'completed';
END;
$$ LANGUAGE plpgsql;

-- Create indexes on JSONB columns for performance
CREATE INDEX idx_messages_metadata_gin ON messages USING GIN (metadata);
CREATE INDEX idx_query_executions_intent_gin ON query_executions USING GIN (processed_intent);
CREATE INDEX idx_user_preferences_queries_gin ON user_preferences USING GIN (favorite_queries);
CREATE INDEX idx_netsuite_schema_fields_gin ON netsuite_schema_cache USING GIN (fields);
CREATE INDEX idx_system_config_value_gin ON system_config USING GIN (value);

COMMIT;