import { AgentConfig, AgentType, AgentCapability } from '../types/agent.types.js';
import { BaseAgent } from '../agents/base-agent.js';

export interface RegistryStats {
  totalAgents: number;
  activeAgents: number;
  agentsByType: Record<AgentType, number>;
  averageLoadTime: number;
  totalCapabilities: number;
}

export class AgentRegistry {
  private agents: Map<string, BaseAgent> = new Map();
  private agentConfigs: Map<string, AgentConfig> = new Map();
  private capabilities: Map<string, AgentCapability[]> = new Map();
  private loadTimes: Map<string, number> = new Map();

  /**
   * Register a new agent
   */
  async registerAgent(agent: BaseAgent, config: AgentConfig): Promise<void> {
    const startTime = Date.now();
    
    try {
      // Validate agent configuration
      this.validateAgentConfig(config);
      
      // Check for duplicate IDs
      if (this.agents.has(config.id)) {
        throw new Error(`Agent with ID '${config.id}' already registered`);
      }

      // Initialize the agent
      await agent.initialize();
      
      // Store agent and configuration
      this.agents.set(config.id, agent);
      this.agentConfigs.set(config.id, config);
      this.capabilities.set(config.id, config.capabilities);
      
      const loadTime = Date.now() - startTime;
      this.loadTimes.set(config.id, loadTime);

      console.log(`Agent '${config.id}' registered successfully (${loadTime}ms)`);
    } catch (error) {
      console.error(`Failed to register agent '${config.id}':`, error);
      throw error;
    }
  }

  /**
   * Unregister an agent
   */
  async unregisterAgent(agentId: string): Promise<void> {
    try {
      const agent = this.agents.get(agentId);
      if (!agent) {
        throw new Error(`Agent '${agentId}' not found`);
      }

      // Cleanup agent resources
      if (typeof agent.cleanup === 'function') {
        await agent.cleanup();
      }

      // Remove from registry
      this.agents.delete(agentId);
      this.agentConfigs.delete(agentId);
      this.capabilities.delete(agentId);
      this.loadTimes.delete(agentId);

      console.log(`Agent '${agentId}' unregistered successfully`);
    } catch (error) {
      console.error(`Failed to unregister agent '${agentId}':`, error);
      throw error;
    }
  }

  /**
   * Get agent by ID
   */
  getAgent(agentId: string): BaseAgent | undefined {
    return this.agents.get(agentId);
  }

  /**
   * Get agent configuration
   */
  getAgentConfig(agentId: string): AgentConfig | undefined {
    return this.agentConfigs.get(agentId);
  }

  /**
   * Get all agents of a specific type
   */
  getAgentsByType(type: AgentType): BaseAgent[] {
    const agentsOfType: BaseAgent[] = [];
    
    for (const [agentId, config] of this.agentConfigs) {
      if (config.type === type && config.enabled) {
        const agent = this.agents.get(agentId);
        if (agent) {
          agentsOfType.push(agent);
        }
      }
    }
    
    return agentsOfType;
  }

  /**
   * Find agents by capability
   */
  findAgentsByCapability(capabilityName: string): BaseAgent[] {
    const matchingAgents: BaseAgent[] = [];
    
    for (const [agentId, capabilities] of this.capabilities) {
      const hasCapability = capabilities.some(cap => cap.name === capabilityName);
      
      if (hasCapability) {
        const config = this.agentConfigs.get(agentId);
        if (config?.enabled) {
          const agent = this.agents.get(agentId);
          if (agent) {
            matchingAgents.push(agent);
          }
        }
      }
    }
    
    return matchingAgents;
  }

  /**
   * Get best agent for a specific task
   */
  getBestAgentForTask(
    taskType: string, 
    inputType: string,
    minConfidence: number = 0.7
  ): BaseAgent | undefined {
    let bestAgent: BaseAgent | undefined;
    let bestScore = 0;

    for (const [agentId, capabilities] of this.capabilities) {
      const config = this.agentConfigs.get(agentId);
      
      if (!config?.enabled) continue;

      // Find matching capabilities
      const matchingCapabilities = capabilities.filter(cap => {
        return cap.inputTypes.includes(inputType) && 
               cap.confidence >= minConfidence;
      });

      if (matchingCapabilities.length === 0) continue;

      // Calculate score based on confidence and capability match
      const avgConfidence = matchingCapabilities.reduce(
        (sum, cap) => sum + cap.confidence, 0
      ) / matchingCapabilities.length;

      if (avgConfidence > bestScore) {
        bestScore = avgConfidence;
        bestAgent = this.agents.get(agentId);
      }
    }

    return bestAgent;
  }

  /**
   * Get all registered agent IDs
   */
  getAgentIds(): string[] {
    return Array.from(this.agents.keys());
  }

  /**
   * Get all active agent IDs
   */
  getActiveAgentIds(): string[] {
    const activeIds: string[] = [];
    
    for (const [agentId, config] of this.agentConfigs) {
      if (config.enabled) {
        activeIds.push(agentId);
      }
    }
    
    return activeIds;
  }

  /**
   * Enable/disable an agent
   */
  setAgentEnabled(agentId: string, enabled: boolean): void {
    const config = this.agentConfigs.get(agentId);
    if (!config) {
      throw new Error(`Agent '${agentId}' not found`);
    }
    
    config.enabled = enabled;
    console.log(`Agent '${agentId}' ${enabled ? 'enabled' : 'disabled'}`);
  }

  /**
   * Update agent configuration
   */
  updateAgentConfig(agentId: string, updates: Partial<AgentConfig>): void {
    const config = this.agentConfigs.get(agentId);
    if (!config) {
      throw new Error(`Agent '${agentId}' not found`);
    }

    // Validate updates
    const updatedConfig = { ...config, ...updates };
    this.validateAgentConfig(updatedConfig);

    // Apply updates
    this.agentConfigs.set(agentId, updatedConfig);
    
    // Update capabilities if changed
    if (updates.capabilities) {
      this.capabilities.set(agentId, updates.capabilities);
    }

    console.log(`Agent '${agentId}' configuration updated`);
  }

  /**
   * Get registry statistics
   */
  getStats(): RegistryStats {
    const agentsByType: Record<AgentType, number> = {
      query: 0,
      schema: 0,
      validation: 0,
      orchestrator: 0
    };

    let activeCount = 0;
    let totalCapabilities = 0;

    for (const [agentId, config] of this.agentConfigs) {
      agentsByType[config.type]++;
      
      if (config.enabled) {
        activeCount++;
      }

      const capabilities = this.capabilities.get(agentId);
      if (capabilities) {
        totalCapabilities += capabilities.length;
      }
    }

    const loadTimes = Array.from(this.loadTimes.values());
    const averageLoadTime = loadTimes.length > 0 
      ? loadTimes.reduce((sum, time) => sum + time, 0) / loadTimes.length 
      : 0;

    return {
      totalAgents: this.agents.size,
      activeAgents: activeCount,
      agentsByType,
      averageLoadTime,
      totalCapabilities
    };
  }

  /**
   * Health check for all agents
   */
  async healthCheck(): Promise<Record<string, boolean>> {
    const healthStatus: Record<string, boolean> = {};
    
    for (const [agentId, agent] of this.agents) {
      try {
        // Check if agent has health check method
        if (typeof agent.healthCheck === 'function') {
          healthStatus[agentId] = await agent.healthCheck();
        } else {
          // Basic health check - agent exists and is enabled
          const config = this.agentConfigs.get(agentId);
          healthStatus[agentId] = config?.enabled || false;
        }
      } catch (error) {
        console.error(`Health check failed for agent '${agentId}':`, error);
        healthStatus[agentId] = false;
      }
    }
    
    return healthStatus;
  }

  /**
   * Get all registered agents
   */
  getRegisteredAgents(): BaseAgent[] {
    return Array.from(this.agents.values());
  }

  /**
   * Get all active agents (alias for compatibility)
   */
  getActiveAgents(): BaseAgent[] {
    const activeAgents: BaseAgent[] = [];
    
    for (const [agentId, config] of this.agentConfigs) {
      if (config.enabled) {
        const agent = this.agents.get(agentId);
        if (agent) {
          activeAgents.push(agent);
        }
      }
    }
    
    return activeAgents;
  }

  /**
   * Shutdown the registry (alias for cleanup)
   */
  async shutdown(): Promise<void> {
    await this.cleanup();
  }

  /**
   * Cleanup all agents
   */
  async cleanup(): Promise<void> {
    const cleanupPromises: Promise<void>[] = [];
    
    for (const [agentId, agent] of this.agents) {
      if (typeof agent.cleanup === 'function') {
        cleanupPromises.push(
          agent.cleanup().catch(error => {
            console.error(`Cleanup failed for agent '${agentId}':`, error);
          })
        );
      }
    }
    
    await Promise.all(cleanupPromises);
    
    // Clear all maps
    this.agents.clear();
    this.agentConfigs.clear();
    this.capabilities.clear();
    this.loadTimes.clear();
    
    console.log('Agent registry cleaned up');
  }

  private validateAgentConfig(config: AgentConfig): void {
    if (!config.id || typeof config.id !== 'string') {
      throw new Error('Agent ID must be a non-empty string');
    }

    if (!config.type || !['query', 'schema', 'validation', 'orchestrator'].includes(config.type)) {
      throw new Error('Agent type must be one of: query, schema, validation, orchestrator');
    }

    if (!config.name || typeof config.name !== 'string') {
      throw new Error('Agent name must be a non-empty string');
    }

    if (!Array.isArray(config.capabilities)) {
      throw new Error('Agent capabilities must be an array');
    }

    if (typeof config.timeout !== 'number' || config.timeout <= 0) {
      throw new Error('Agent timeout must be a positive number');
    }

    if (typeof config.maxRetries !== 'number' || config.maxRetries < 0) {
      throw new Error('Agent maxRetries must be a non-negative number');
    }
  }
}