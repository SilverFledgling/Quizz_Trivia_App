/**
 * VerifiedAI Generation - Main Orchestrator
 * The VerifiedAI Knowledge Generation Ecosystem
 * 
 * Main entry point that coordinates all stages:
 * - Stage 0: Smart Router (Analysis & Batch Planning)
 * - Stage 1: Deep-Dive Generator (CoT-based Generation)
 * - Stage 2: Tiered Verification (Quality Assurance)
 * - Stage 3: VerifiedAI Judge (Final Validation)
 * 
 * Plus Production Guardrails:
 * - Cache Layer (Redis/LocalStorage)
 * - Rate Limiter (p-limit)
 * - Circuit Breaker (Auto-pause)
 * - Fallback Service (Safe-Set)
 */

// Types
export * from './types';

// Config
export * from './config';

// Stages
export { SmartRouter, getSmartRouter } from './stages/smartRouter';
export { DeepDiveGenerator, getDeepDiveGenerator } from './stages/deepDiveGenerator';
export { TieredVerification, getTieredVerification } from './stages/tieredVerification';
export { VerifiedAIJudge, getVerifiedAIJudge } from './stages/verifiedAIJudge';

// Guardrails
export { CacheLayer, getCacheLayer } from './guardrails/cacheLayer';
export { RateLimiter, ExponentialBackoff, getRateLimiter, getExponentialBackoff } from './guardrails/rateLimiter';
export { CircuitBreaker, getCircuitBreaker } from './guardrails/circuitBreaker';
export { FallbackService, getFallbackService } from './guardrails/fallbackService';

// Import for orchestration (using VerifiedAI naming)
import {
    VerifiedAIConfig,
    VerifiedAIQuestion,
    VerifiedAIGenerationResponse,
    StreamingEvent,
    VerifiedAIServiceStats
} from './types';
import { DEFAULT_VERIFIEDAI_CONFIG } from './config';
import { getSmartRouter } from './stages/smartRouter';
import { getDeepDiveGenerator } from './stages/deepDiveGenerator';
import { getTieredVerification } from './stages/tieredVerification';
import { getVerifiedAIJudge } from './stages/verifiedAIJudge';
import { getCacheLayer } from './guardrails/cacheLayer';
import { getCircuitBreaker } from './guardrails/circuitBreaker';
import { getExponentialBackoff } from './guardrails/rateLimiter';
import { getFallbackService } from './guardrails/fallbackService';

// ============= MAIN ORCHESTRATOR CLASS =============

export class VerifiedAIService {
    private config: VerifiedAIConfig;
    private streamCallback?: (event: StreamingEvent) => void;

    constructor(config: Partial<VerifiedAIConfig> = {}) {
        this.config = { ...DEFAULT_VERIFIEDAI_CONFIG, ...config };
    }

    /**
     * Set streaming callback for real-time updates (SSE)
     */
    onStream(callback: (event: StreamingEvent) => void): void {
        this.streamCallback = callback;
        getDeepDiveGenerator().setStreamCallback(callback);
    }

    /**
     * Main generation method - orchestrates all stages
     */
    async generateQuestions(
        content: string,
        options: Partial<VerifiedAIConfig> = {}
    ): Promise<VerifiedAIGenerationResponse> {
        const config = { ...this.config, ...options };
        const startTime = Date.now();

        // Check circuit breaker
        const circuitBreaker = getCircuitBreaker();
        if (circuitBreaker.isOpen()) {
            return this.handleFallback('circuit_open', config);
        }

        // Check cache first
        if (config.enableCaching) {
            const cached = await this.checkCache(content, config);
            if (cached) {
                return cached;
            }
        }

        try {
            // Execute with circuit breaker protection
            const result = await circuitBreaker.execute(async () => {
                return await this.executeGenerationPipeline(content, config);
            });

            // Cache successful results
            if (config.enableCaching && result.success) {
                await this.cacheResults(content, config, result.questions);
            }

            // Calculate metadata
            const endTime = Date.now();
            result.metadata.averageLatency = (endTime - startTime) / result.questions.length;

            return result;
        } catch (error) {
            console.error('Supreme AI generation failed:', error);

            // Use exponential backoff for retries
            const backoff = getExponentialBackoff();
            try {
                const retryResult = await backoff.execute(
                    () => this.executeGenerationPipeline(content, config),
                    (err, attempt, delay) => {
                        console.log(`Retry attempt ${attempt} after ${delay}ms: ${err.message}`);
                    }
                );
                return retryResult;
            } catch (retryError) {
                // All retries failed, use fallback
                return this.handleFallback('api_error', config,
                    retryError instanceof Error ? retryError.message : 'Unknown error'
                );
            }
        }
    }

    /**
     * Execute the full generation pipeline
     */
    private async executeGenerationPipeline(
        content: string,
        config: VerifiedAIConfig
    ): Promise<VerifiedAIGenerationResponse> {
        // Stage 0: Smart Router - Analyze and plan batches
        const smartRouter = getSmartRouter();
        const analyzerResult = await smartRouter.analyzeMasterPrefix(content, config);
        const batchPlanResult = smartRouter.createBatchPlans(analyzerResult, config);

        this.emitProgress('batch_start', {
            progress: { completed: 0, total: batchPlanResult.totalQuestions, percentage: 0 }
        });

        // Stage 1: Deep-Dive Generation
        const generator = getDeepDiveGenerator();
        const generationResults = await generator.generateBatches(
            content,
            batchPlanResult.plans,
            config
        );

        // Collect all generated questions
        let allQuestions = generationResults.flatMap(r => r.questions);

        // Stage 2: Tiered Verification
        const verification = getTieredVerification();
        const verifiedQuestions: VerifiedAIQuestion[] = [];
        const questionsToRetry: VerifiedAIQuestion[] = [];
        const flaggedQuestions: VerifiedAIQuestion[] = [];

        for (const result of generationResults) {
            if (result.batch.status === 'complete') {
                const verificationResult = await verification.verifyBatch(result.batch, content);

                // Collect verified questions
                for (const q of result.questions) {
                    const qResult = verificationResult.results.find(r => r.questionId === q.id);
                    if (qResult?.passed) {
                        verifiedQuestions.push(q);
                        this.emitProgress('question_verified', { question: q });
                    } else if (verificationResult.questionsToRetry.includes(q)) {
                        questionsToRetry.push(q);
                    } else if (verificationResult.flaggedForAdmin.includes(q)) {
                        flaggedQuestions.push(q);
                    }
                }
            }
        }

        // Stage 3: VerifiedAI Judge - Final validation
        const judge = getVerifiedAIJudge();
        const approvedQuestions: VerifiedAIQuestion[] = [];
        const warnings: string[] = [];

        // Create a mock batch for judging
        for (const question of verifiedQuestions) {
            const mockBatch = {
                id: question.generationMetadata.batchId,
                plan: batchPlanResult.plans[0],
                questions: [question],
                status: 'complete' as const,
                attempts: 1,
                errors: [],
            };

            const judgeResult = await judge.judgeBatch(mockBatch, content);
            approvedQuestions.push(...judgeResult.approvedQuestions);

            // Collect bundle warnings
            for (const warning of judgeResult.bundleWarnings) {
                warnings.push(warning.message);
            }
        }

        // Build response
        const response: VerifiedAIGenerationResponse = {
            success: approvedQuestions.length > 0,
            questions: approvedQuestions,
            metadata: {
                totalGenerated: allQuestions.length,
                fromCache: 0,
                fromFallback: 0,
                totalBatches: batchPlanResult.plans.length,
                averageLatency: 0, // Will be calculated after
                estimatedCost: batchPlanResult.estimatedCost,
            },
            warnings: warnings.length > 0 ? warnings : undefined,
        };

        if (flaggedQuestions.length > 0) {
            response.warnings = response.warnings || [];
            response.warnings.push(`${flaggedQuestions.length} questions flagged for Admin review`);
        }

        this.emitProgress('batch_complete', {
            progress: {
                completed: approvedQuestions.length,
                total: config.numQuestions,
                percentage: (approvedQuestions.length / config.numQuestions) * 100
            }
        });

        return response;
    }

    /**
     * Check cache for existing questions
     */
    private async checkCache(
        content: string,
        config: VerifiedAIConfig
    ): Promise<VerifiedAIGenerationResponse | null> {
        const cacheLayer = getCacheLayer();
        const cacheKey = cacheLayer.generateKey(content, {
            difficulty: config.difficulty,
            numQuestions: config.numQuestions,
            questionTypes: config.questionTypes,
        });

        const cached = await cacheLayer.get(cacheKey);
        if (cached && cached.length >= config.numQuestions) {
            return {
                success: true,
                questions: cached.slice(0, config.numQuestions),
                metadata: {
                    totalGenerated: cached.length,
                    fromCache: cached.length,
                    fromFallback: 0,
                    totalBatches: 0,
                    averageLatency: 0,
                    estimatedCost: 0,
                },
            };
        }

        return null;
    }

    /**
     * Cache generated questions
     */
    private async cacheResults(
        content: string,
        config: VerifiedAIConfig,
        questions: VerifiedAIQuestion[]
    ): Promise<void> {
        const cacheLayer = getCacheLayer();
        const cacheKey = cacheLayer.generateKey(content, {
            difficulty: config.difficulty,
            numQuestions: config.numQuestions,
            questionTypes: config.questionTypes,
        });

        await cacheLayer.set(cacheKey, questions);
    }

    /**
     * Handle fallback when generation fails
     */
    private handleFallback(
        reason: 'api_error' | 'rate_limit' | 'verification_fail' | 'circuit_open',
        config: VerifiedAIConfig,
        errorMessage?: string
    ): VerifiedAIGenerationResponse {
        const fallbackService = getFallbackService();
        const fallbackResult = fallbackService.triggerFallback(
            reason,
            config.numQuestions,
            config.difficulty
        );

        this.emitProgress('fallback', {
            error: fallbackResult.message,
        });

        // Convert to VerifiedAIQuestion format
        const fallbackQuestions: VerifiedAIQuestion[] = fallbackResult.questions.map(q => ({
            ...q,
            dualCitation: {
                answerCitation: { page: 0, line: 0, text: 'Safe-Set question' },
                explanationCitation: { page: 0, line: 0, text: 'Safe-Set question' },
            },
            essenceExplanation: q.explanation || '',
            evidenceAnchor: '',
            generationMetadata: {
                batchId: 'fallback',
                focalPointId: 'fallback',
                stage: 'judged' as const,
                tier: config.difficulty === 'mixed' ? 'medium' : config.difficulty as 'easy' | 'medium' | 'hard',
                retryCount: 0,
            },
        }));

        return {
            success: true,
            questions: fallbackQuestions,
            metadata: {
                totalGenerated: fallbackQuestions.length,
                fromCache: 0,
                fromFallback: fallbackQuestions.length,
                totalBatches: 0,
                averageLatency: 0,
                estimatedCost: 0,
            },
            warnings: [fallbackResult.message],
            errors: errorMessage ? [errorMessage] : undefined,
        };
    }

    /**
     * Emit streaming event
     */
    private emitProgress(
        type: StreamingEvent['type'],
        data: Partial<StreamingEvent['data']>
    ): void {
        if (this.streamCallback) {
            this.streamCallback({
                type,
                data: data as StreamingEvent['data'],
                timestamp: new Date(),
            });
        }
    }

    /**
     * Get service statistics
     */
    getStats(): VerifiedAIServiceStats {
        return {
            circuitBreaker: getCircuitBreaker().getStats(),
            fallback: getFallbackService().getStats(),
        };
    }
}

// ============= SINGLETON EXPORT =============

let verifiedAIServiceInstance: VerifiedAIService | null = null;

export function getVerifiedAIService(config?: Partial<VerifiedAIConfig>): VerifiedAIService {
    if (!verifiedAIServiceInstance) {
        verifiedAIServiceInstance = new VerifiedAIService(config);
    }
    return verifiedAIServiceInstance;
}

// ============= SIMPLE WRAPPER FOR UI =============

/**
 * Simple function to generate questions using VerifiedAI
 * Use this in UI components
 */
export async function generateVerifiedAIQuestions(
    content: string,
    options: {
        numQuestions?: number;
        difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
        questionTypes?: ('multiple' | 'boolean' | 'short_answer' | 'checkbox')[];
        onProgress?: (event: StreamingEvent) => void;
    } = {}
): Promise<VerifiedAIGenerationResponse> {
    const service = getVerifiedAIService();

    if (options.onProgress) {
        service.onStream(options.onProgress);
    }

    return service.generateQuestions(content, {
        numQuestions: options.numQuestions || 10,
        difficulty: options.difficulty || 'mixed',
        questionTypes: options.questionTypes || ['multiple'],
    });
}

export default VerifiedAIService;
