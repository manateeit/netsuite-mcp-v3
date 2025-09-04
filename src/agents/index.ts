// Base Agent
export { BaseAgent, BaseAgentDependencies } from './base-agent.js';

// Concrete Agent Implementations
export { QueryAgent, QueryRequest, QueryResult } from './query-agent.js';
export { 
  SchemaAgent, 
  SchemaRequest, 
  SchemaInfo, 
  FieldInfo, 
  CustomFieldInfo,
  RelationshipInfo,
  SchemaSuggestion 
} from './schema-agent.js';
export { 
  ValidationAgent, 
  ValidationRequest, 
  ValidationResult,
  ValidationError,
  ValidationWarning,
  ValidationSuggestion 
} from './validation-agent.js';
export { 
  OrchestratorAgent, 
  OrchestrationRequest, 
  OrchestrationResult,
  OrchestrationStep 
} from './orchestrator-agent.js';

// Agent Factory
import { BaseAgent, BaseAgentDependencies } from './base-agent.js';
import { QueryAgent } from './query-agent.js';
import { SchemaAgent } from './schema-agent.js';
import { ValidationAgent } from './validation-agent.js';
import { OrchestratorAgent } from './orchestrator-agent.js';
import { AgentRegistry } from '../core/agent-registry.js';
import { AgentConfig, AgentType } from '../types/agent.types.js';

/**
 * Factory function to create agents based on type
 */
export function createAgent(
  config: AgentConfig,
  dependencies: BaseAgentDependencies & { agentRegistry?: AgentRegistry }
): BaseAgent {
  switch (config.type) {
    case 'query':
      return new QueryAgent(config, dependencies);
    case 'schema':
      return new SchemaAgent(config, dependencies);
    case 'validation':
      return new ValidationAgent(config, dependencies);
    case 'orchestrator':
      if (!dependencies.agentRegistry) {
        throw new Error('AgentRegistry required for OrchestratorAgent');
      }
      return new OrchestratorAgent(config, dependencies as BaseAgentDependencies & { agentRegistry: AgentRegistry });
    default:
      throw new Error(`Unknown agent type: ${config.type}`);
  }
}

/**
 * Create default configurations for each agent type
 */
export function createDefaultAgentConfig(type: AgentType, id: string): AgentConfig {
  const baseConfig = {
    id,
    type,
    enabled: true,
    timeout: 30000,
    maxRetries: 3,
    metadata: {}
  };

  switch (type) {
    case 'query':
      return {
        ...baseConfig,
        name: 'NetSuite Query Agent',
        description: 'Executes SuiteQL and REST API queries with intelligent type detection and caching',
        capabilities: [
          {
            name: 'execute_suiteql',
            description: 'Execute SuiteQL queries',
            inputTypes: ['string', 'object'],
            outputTypes: ['object'],
            confidence: 0.9
          },
          {
            name: 'execute_rest',
            description: 'Execute REST API operations',
            inputTypes: ['string', 'object'],
            outputTypes: ['object'],
            confidence: 0.85
          },
          {
            name: 'natural_language_query',
            description: 'Convert natural language to NetSuite queries',
            inputTypes: ['string'],
            outputTypes: ['object'],
            confidence: 0.7
          }
        ]
      };

    case 'schema':
      return {
        ...baseConfig,
        name: 'NetSuite Schema Agent',
        description: 'Provides schema information and metadata for NetSuite records',
        capabilities: [
          {
            name: 'discover_schema',
            description: 'Discover available record types and tables',
            inputTypes: ['string', 'object'],
            outputTypes: ['object'],
            confidence: 0.9
          },
          {
            name: 'describe_record',
            description: 'Get detailed schema information for specific records',
            inputTypes: ['string', 'object'],
            outputTypes: ['object'],
            confidence: 0.85
          },
          {
            name: 'suggest_fields',
            description: 'Suggest relevant fields based on context',
            inputTypes: ['string'],
            outputTypes: ['array'],
            confidence: 0.75
          }
        ]
      };

    case 'validation':
      return {
        ...baseConfig,
        name: 'NetSuite Validation Agent',
        description: 'Validates queries, data, and operations before execution',
        capabilities: [
          {
            name: 'validate_query',
            description: 'Validate SuiteQL queries for syntax and security',
            inputTypes: ['string'],
            outputTypes: ['object'],
            confidence: 0.95
          },
          {
            name: 'validate_data',
            description: 'Validate data against NetSuite record schemas',
            inputTypes: ['object'],
            outputTypes: ['object'],
            confidence: 0.9
          },
          {
            name: 'check_permissions',
            description: 'Validate user permissions for operations',
            inputTypes: ['object'],
            outputTypes: ['object'],
            confidence: 0.8
          }
        ]
      };

    case 'orchestrator':
      return {
        ...baseConfig,
        name: 'NetSuite Orchestrator Agent',
        description: 'Coordinates multiple agents to handle complex queries and workflows',
        capabilities: [
          {
            name: 'orchestrate_query',
            description: 'Orchestrate complex query workflows across multiple agents',
            inputTypes: ['string', 'object'],
            outputTypes: ['object'],
            confidence: 0.85
          },
          {
            name: 'workflow_management',
            description: 'Manage multi-step workflows and agent coordination',
            inputTypes: ['object'],
            outputTypes: ['object'],
            confidence: 0.8
          }
        ]
      };

    default:
      throw new Error(`Unknown agent type: ${type}`);
  }
}

/**
 * Bootstrap function to create and register a full set of agents
 */
export async function bootstrapAgents(
  dependencies: BaseAgentDependencies,
  agentRegistry: AgentRegistry
): Promise<void> {
  const agentTypes: AgentType[] = ['validation', 'schema', 'query', 'orchestrator'];
  
  for (const agentType of agentTypes) {
    const config = createDefaultAgentConfig(agentType, `${agentType}_agent`);
    const agent = createAgent(config, { ...dependencies, agentRegistry });
    
    await agentRegistry.registerAgent(agent, config);
  }
  
  console.log('All agents bootstrapped successfully');
}