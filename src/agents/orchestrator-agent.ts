import { BaseAgent, BaseAgentDependencies } from './base-agent.js';
import { AgentRegistry } from '../core/agent-registry.js';
import {
  AgentMessage,
  AgentResponse,
  AgentConfig,
  QueryExecution
} from '../types/agent.types.js';

export interface OrchestrationRequest {
  query: string;
  sessionId: string;
  userId?: string;
  preferences?: {
    preferredQueryType?: 'suiteql' | 'rest' | 'auto';
    includeSchema?: boolean;
    validateQuery?: boolean;
    maxResults?: number;
    timeout?: number;
  };
  context?: Record<string, any>;
}

export interface OrchestrationResult {
  executionId: string;
  steps: OrchestrationStep[];
  finalResult: any;
  totalExecutionTime: number;
  confidence: number;
  metadata: {
    agentsUsed: string[];
    queryType: string;
    resultCount: number;
    cacheHit?: boolean;
  };
}

export interface OrchestrationStep {
  stepId: string;
  agentId: string;
  agentType: string;
  description: string;
  startTime: number;
  endTime?: number;
  duration?: number;
  input: any;
  output?: any;
  success: boolean;
  error?: string;
}

interface WorkflowPlan {
  steps: PlannedStep[];
  estimatedDuration: number;
  requiredAgents: string[];
}

interface PlannedStep {
  stepId: string;
  agentType: 'query' | 'schema' | 'validation' | 'orchestrator';
  operation: string;
  input: any;
  dependencies: string[];
  estimatedDuration: number;
}

export class OrchestratorAgent extends BaseAgent {
  private readonly agentRegistry: AgentRegistry;
  private readonly activeOrchestrations: Map<string, OrchestrationResult> = new Map();
  private readonly maxConcurrentOrchestrations = 10;

  constructor(
    config: AgentConfig,
    dependencies: BaseAgentDependencies & { agentRegistry: AgentRegistry }
  ) {
    super(config, dependencies);
    this.agentRegistry = dependencies.agentRegistry;
  }

  protected async doInitialize(): Promise<void> {
    console.log('Initializing OrchestratorAgent...');
    
    // Verify other agents are available
    const requiredAgentTypes: Array<'query' | 'schema' | 'validation'> = ['query', 'schema', 'validation'];
    
    for (const agentType of requiredAgentTypes) {
      const agents = this.agentRegistry.getAgentsByType(agentType);
      if (agents.length === 0) {
        console.warn(`No ${agentType} agents found - some features may be limited`);
      }
    }
    
    console.log('OrchestratorAgent initialized successfully');
  }

  protected async doProcessMessage(message: AgentMessage): Promise<AgentResponse> {
    try {
      // Check concurrent orchestrations limit
      if (this.activeOrchestrations.size >= this.maxConcurrentOrchestrations) {
        throw new Error('Maximum concurrent orchestrations reached. Please try again later.');
      }
      
      const request = this.parseOrchestrationRequest(message);
      const result = await this.orchestrateQuery(request);
      
      return this.createResponse('orchestration_result', result, true, result.confidence);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      
      return this.createResponse('orchestration_error', {
        error: errorMessage,
        sessionId: message.sessionId
      }, false);
    }
  }

  protected async doHealthCheck(): Promise<boolean> {
    try {
      // Check that required agents are available
      const queryAgents = this.agentRegistry.getAgentsByType('query');
      return queryAgents.length > 0;
    } catch (error) {
      console.error('OrchestratorAgent health check failed:', error);
      return false;
    }
  }

  protected async doCleanup(): Promise<void> {
    // Cancel any active orchestrations
    this.activeOrchestrations.clear();
    console.log('OrchestratorAgent cleaned up');
  }

  /**
   * Orchestrate a complete query workflow
   */
  private async orchestrateQuery(request: OrchestrationRequest): Promise<OrchestrationResult> {
    const executionId = `orch_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const startTime = Date.now();
    
    const result: OrchestrationResult = {
      executionId,
      steps: [],
      finalResult: null,
      totalExecutionTime: 0,
      confidence: 0,
      metadata: {
        agentsUsed: [],
        queryType: 'unknown',
        resultCount: 0
      }
    };
    
    // Store active orchestration
    this.activeOrchestrations.set(executionId, result);
    
    try {
      // Step 1: Create workflow plan
      const plan = await this.createWorkflowPlan(request);
      
      // Step 2: Execute workflow steps
      await this.executeWorkflowPlan(plan, request, result);
      
      // Step 3: Finalize result
      result.totalExecutionTime = Date.now() - startTime;
      result.confidence = this.calculateOverallConfidence(result.steps);
      
      return result;
    } catch (error) {
      // Add error step
      result.steps.push({
        stepId: `error_${Date.now()}`,
        agentId: this.config.id,
        agentType: 'orchestrator',
        description: 'Orchestration failed',
        startTime: Date.now(),
        endTime: Date.now(),
        duration: 0,
        input: request,
        success: false,
        error: error instanceof Error ? error.message : String(error)
      });
      
      result.totalExecutionTime = Date.now() - startTime;
      throw error;
    } finally {
      // Clean up
      setTimeout(() => {
        this.activeOrchestrations.delete(executionId);
      }, 300000); // Keep for 5 minutes for debugging
    }
  }

  /**
   * Create a workflow plan based on the request
   */
  private async createWorkflowPlan(request: OrchestrationRequest): Promise<WorkflowPlan> {
    const steps: PlannedStep[] = [];
    const requiredAgents: string[] = [];
    let estimatedDuration = 0;
    
    // Always validate if requested
    if (request.preferences?.validateQuery !== false) {
      steps.push({
        stepId: 'validation',
        agentType: 'validation',
        operation: 'validateQuery',
        input: {
          type: 'query',
          target: request.query,
          context: {
            sessionId: request.sessionId,
            userId: request.userId
          }
        },
        dependencies: [],
        estimatedDuration: 500
      });
      requiredAgents.push('validation');
      estimatedDuration += 500;
    }
    
    // Get schema information if requested or if query seems to need it
    if (request.preferences?.includeSchema || this.queryNeedsSchemaInfo(request.query)) {
      steps.push({
        stepId: 'schema',
        agentType: 'schema',
        operation: 'suggestSchema',
        input: {
          type: 'suggest',
          target: request.query
        },
        dependencies: [],
        estimatedDuration: 1000
      });
      requiredAgents.push('schema');
      estimatedDuration += 1000;
    }
    
    // Execute the actual query
    steps.push({
      stepId: 'query',
      agentType: 'query',
      operation: 'executeQuery',
      input: {
        query: request.query,
        type: request.preferences?.preferredQueryType || 'auto',
        limit: request.preferences?.maxResults,
        cacheKey: this.generateCacheKey(request)
      },
      dependencies: request.preferences?.validateQuery !== false ? ['validation'] : [],
      estimatedDuration: 3000
    });
    requiredAgents.push('query');
    estimatedDuration += 3000;
    
    return {
      steps,
      estimatedDuration,
      requiredAgents: [...new Set(requiredAgents)]
    };
  }

  /**
   * Execute the workflow plan
   */
  private async executeWorkflowPlan(
    plan: WorkflowPlan,
    request: OrchestrationRequest,
    result: OrchestrationResult
  ): Promise<void> {
    const executionContext = new Map<string, any>();
    
    // Execute steps in dependency order
    for (const plannedStep of plan.steps) {
      // Check if dependencies are met
      const dependenciesMet = plannedStep.dependencies.every(dep => 
        result.steps.some(step => step.stepId === dep && step.success)
      );
      
      if (!dependenciesMet) {
        throw new Error(`Dependencies not met for step ${plannedStep.stepId}`);
      }
      
      // Execute the step
      const stepResult = await this.executeWorkflowStep(plannedStep, executionContext);
      result.steps.push(stepResult);
      
      // Store step result in context for future steps
      executionContext.set(plannedStep.stepId, stepResult.output);
      
      // Update metadata
      if (!result.metadata.agentsUsed.includes(stepResult.agentId)) {
        result.metadata.agentsUsed.push(stepResult.agentId);
      }
      
      // If this is the query step, store the final result
      if (plannedStep.stepId === 'query' && stepResult.success) {
        result.finalResult = stepResult.output;
        result.metadata.queryType = stepResult.output?.result?.queryType || 'unknown';
        result.metadata.resultCount = stepResult.output?.result?.data?.length || 0;
        result.metadata.cacheHit = stepResult.output?.cacheHit;
      }
      
      // Stop execution if a critical step fails
      if (!stepResult.success && this.isCriticalStep(plannedStep.stepId)) {
        throw new Error(`Critical step ${plannedStep.stepId} failed: ${stepResult.error}`);
      }
    }
  }

  /**
   * Execute a single workflow step
   */
  private async executeWorkflowStep(
    plannedStep: PlannedStep,
    context: Map<string, any>
  ): Promise<OrchestrationStep> {
    const startTime = Date.now();
    
    const step: OrchestrationStep = {
      stepId: plannedStep.stepId,
      agentId: '',
      agentType: plannedStep.agentType,
      description: `${plannedStep.operation} via ${plannedStep.agentType} agent`,
      startTime,
      input: plannedStep.input,
      success: false
    };
    
    try {
      // Find appropriate agent
      const agent = this.agentRegistry.getBestAgentForTask(
        plannedStep.operation,
        typeof plannedStep.input === 'string' ? 'string' : 'object',
        0.7
      );
      
      if (!agent) {
        throw new Error(`No suitable ${plannedStep.agentType} agent found`);
      }
      
      step.agentId = agent.getStats().agentId;
      
      // Create agent message
      const agentMessage: AgentMessage = {
        id: `msg_${plannedStep.stepId}_${Date.now()}`,
        type: plannedStep.operation,
        content: plannedStep.input,
        sessionId: 'orchestration',
        timestamp: Date.now()
      };
      
      // Execute step with timeout
      const timeout = plannedStep.estimatedDuration * 2; // 2x estimated duration as timeout
      const response = await agent.processMessage(agentMessage, timeout);
      
      step.output = response.data;
      step.success = response.success;
      step.error = response.error;
      
    } catch (error) {
      step.success = false;
      step.error = error instanceof Error ? error.message : String(error);
    }
    
    step.endTime = Date.now();
    step.duration = step.endTime - step.startTime;
    
    return step;
  }

  /**
   * Calculate overall confidence based on step results
   */
  private calculateOverallConfidence(steps: OrchestrationStep[]): number {
    if (steps.length === 0) return 0;
    
    let totalConfidence = 0;
    let weightedSteps = 0;
    
    for (const step of steps) {
      if (step.success) {
        const weight = this.getStepWeight(step.stepId);
        totalConfidence += weight;
        weightedSteps += weight;
      }
    }
    
    return weightedSteps > 0 ? totalConfidence / weightedSteps : 0;
  }

  /**
   * Get step weight for confidence calculation
   */
  private getStepWeight(stepId: string): number {
    const weights: Record<string, number> = {
      validation: 0.7,
      schema: 0.8,
      query: 1.0
    };
    
    return weights[stepId] || 0.5;
  }

  /**
   * Check if a step is critical (failure should stop execution)
   */
  private isCriticalStep(stepId: string): boolean {
    const criticalSteps = new Set(['query']);
    return criticalSteps.has(stepId);
  }

  /**
   * Determine if query needs schema information
   */
  private queryNeedsSchemaInfo(query: string): boolean {
    const indicators = [
      'what fields',
      'what columns',
      'describe',
      'schema',
      'table structure',
      'available fields'
    ];
    
    const lowerQuery = query.toLowerCase();
    return indicators.some(indicator => lowerQuery.includes(indicator));
  }

  /**
   * Generate cache key for query
   */
  private generateCacheKey(request: OrchestrationRequest): string {
    const keyParts = [
      request.query,
      request.preferences?.preferredQueryType || 'auto',
      request.preferences?.maxResults || 'default'
    ];
    
    return `cache_${Buffer.from(keyParts.join('|')).toString('base64').slice(0, 16)}`;
  }

  /**
   * Parse orchestration request from message
   */
  private parseOrchestrationRequest(message: AgentMessage): OrchestrationRequest {
    const content = message.content;
    
    if (typeof content === 'string') {
      return {
        query: content,
        sessionId: message.sessionId,
        userId: message.userId
      };
    }
    
    if (typeof content === 'object' && content !== null) {
      return {
        query: content.query || '',
        sessionId: message.sessionId,
        userId: message.userId,
        preferences: {
          preferredQueryType: content.preferredQueryType,
          includeSchema: content.includeSchema,
          validateQuery: content.validateQuery,
          maxResults: content.maxResults,
          timeout: content.timeout
        },
        context: content.context
      };
    }
    
    throw new Error('Invalid orchestration request format');
  }

  /**
   * Get orchestration status
   */
  getOrchestrationStatus(executionId: string): OrchestrationResult | undefined {
    return this.activeOrchestrations.get(executionId);
  }

  /**
   * Get all active orchestrations
   */
  getActiveOrchestrations(): OrchestrationResult[] {
    return Array.from(this.activeOrchestrations.values());
  }

  /**
   * Cancel an orchestration
   */
  cancelOrchestration(executionId: string): boolean {
    return this.activeOrchestrations.delete(executionId);
  }

  /**
   * Get orchestration statistics
   */
  getOrchestrationStats() {
    const active = this.activeOrchestrations.size;
    const totalSteps = Array.from(this.activeOrchestrations.values())
      .reduce((total, orch) => total + orch.steps.length, 0);
    
    return {
      activeOrchestrations: active,
      maxConcurrent: this.maxConcurrentOrchestrations,
      totalSteps,
      agentTypes: ['query', 'schema', 'validation'],
      averageStepsPerOrchestration: active > 0 ? totalSteps / active : 0
    };
  }
}
