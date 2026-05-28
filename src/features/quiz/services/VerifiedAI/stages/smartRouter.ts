/**
 * Stage 0: Smart Router & Analyzer
 * Dynamic Analyzer for The Supreme Knowledge Generation Ecosystem
 * 
 * Responsibilities:
 * - Scan Master Prefix for relational mapping
 * - Apply 20% overlap for Zero-Loss chunking
 * - Identify Focal Points per batch
 * - Dynamic batch sizing based on difficulty
 */

import {
    FocalPoint,
    BatchPlan,
    DifficultyLevel,
    SupremeConfig
} from '../types';
import {
    GEMINI_MODELS,
    TOKEN_BUDGETS,
    BATCH_SETTINGS
} from '../config';

// ============= TYPES =============

interface AnalyzerResult {
    focalPoints: FocalPoint[];
    relationalMap: Record<string, string[]>;
    totalPages: number;
    totalTokens: number;
}

interface BatchPlanResult {
    plans: BatchPlan[];
    totalQuestions: number;
    estimatedDuration: number; // seconds
    estimatedCost: number; // USD
}

// ============= SMART ROUTER CLASS =============

export class SmartRouter {
    // Note: Vertex AI integration will be added in Cloud Functions
    // For browser use, we rely on Firebase Functions to proxy AI calls

    constructor() {
        // No-op constructor - AI calls go through Firebase Functions
    }

    /**
     * Analyze Master Prefix and create focal points with 20% overlap
     */
    async analyzeMasterPrefix(
        masterPrefixContent: string,
        config: SupremeConfig
    ): Promise<AnalyzerResult> {
        const totalTokens = this.estimateTokens(masterPrefixContent);
        const totalPages = Math.ceil(totalTokens / TOKEN_BUDGETS.FOCAL_POINT_TOKENS * 10); // Rough estimate

        // Create focal points with 20% overlap
        const focalPoints = this.createFocalPointsWithOverlap(
            masterPrefixContent,
            config.overlapPercentage
        );

        // Build relational map (which focal points are related)
        const relationalMap = this.buildRelationalMap(focalPoints);

        return {
            focalPoints,
            relationalMap,
            totalPages,
            totalTokens,
        };
    }

    /**
     * Create focal points with overlap for Zero-Loss extraction
     */
    private createFocalPointsWithOverlap(
        content: string,
        overlapPercentage: number
    ): FocalPoint[] {
        const focalPoints: FocalPoint[] = [];
        const totalTokens = this.estimateTokens(content);
        const chunkSize = TOKEN_BUDGETS.FOCAL_POINT_TOKENS;
        const overlapSize = Math.floor(chunkSize * overlapPercentage);

        let currentStart = 0;
        let pageNumber = 1;
        let fpIndex = 0;

        while (currentStart < totalTokens) {
            const endToken = Math.min(currentStart + chunkSize, totalTokens);
            const startPage = pageNumber;
            const endPage = Math.min(pageNumber + 30, Math.ceil(totalTokens / 800)); // ~800 tokens/page

            const fp: FocalPoint = {
                id: `fp_${fpIndex}`,
                startPage,
                endPage,
                startToken: currentStart,
                endToken: endToken,
                overlapStart: Math.max(0, currentStart - overlapSize),
                overlapEnd: Math.min(totalTokens, endToken + overlapSize),
                contentHash: this.hashContent(content.slice(currentStart, endToken)),
                topics: [], // Will be extracted by AI
            };

            focalPoints.push(fp);

            // Move to next chunk, subtracting overlap to maintain 20% overlap
            currentStart = endToken - overlapSize;
            pageNumber = endPage;
            fpIndex++;
        }

        return focalPoints;
    }

    /**
     * Build relational map between focal points
     */
    private buildRelationalMap(focalPoints: FocalPoint[]): Record<string, string[]> {
        const map: Record<string, string[]> = {};

        for (let i = 0; i < focalPoints.length; i++) {
            const current = focalPoints[i];
            const related: string[] = [];

            // Adjacent focal points are related (due to overlap)
            if (i > 0) related.push(focalPoints[i - 1].id);
            if (i < focalPoints.length - 1) related.push(focalPoints[i + 1].id);

            map[current.id] = related;
        }

        return map;
    }

    /**
     * Create batch plans based on difficulty and question count
     */
    createBatchPlans(
        analyzerResult: AnalyzerResult,
        config: SupremeConfig
    ): BatchPlanResult {
        const plans: BatchPlan[] = [];
        const { numQuestions, difficulty } = config;

        // Determine batch size based on difficulty
        const batchSize = this.getBatchSize(difficulty);
        const model = this.getModelForDifficulty(difficulty);

        // Calculate number of batches needed
        const numBatches = Math.ceil(numQuestions / batchSize);

        // Distribute questions across focal points
        let questionsRemaining = numQuestions;
        let fpIndex = 0;

        for (let i = 0; i < numBatches; i++) {
            const questionsInBatch = Math.min(batchSize, questionsRemaining);
            const focalPoint = analyzerResult.focalPoints[fpIndex % analyzerResult.focalPoints.length];

            const plan: BatchPlan = {
                id: `batch_${Date.now()}_${i}`,
                difficulty,
                batchSize: questionsInBatch,
                focalPoint,
                model,
                questionCount: questionsInBatch,
                estimatedTokens: TOKEN_BUDGETS.BATCH_TOKENS[difficulty] || 7000,
            };

            plans.push(plan);
            questionsRemaining -= questionsInBatch;
            fpIndex++;
        }

        // Calculate estimates
        const estimatedDuration = this.estimateDuration(plans);
        const estimatedCost = this.estimateCost(plans);

        return {
            plans,
            totalQuestions: numQuestions,
            estimatedDuration,
            estimatedCost,
        };
    }

    /**
     * Get batch size for difficulty level
     */
    private getBatchSize(difficulty: DifficultyLevel): number {
        switch (difficulty) {
            case 'easy':
                return BATCH_SETTINGS.SIZES.easy; // 10
            case 'medium':
                return BATCH_SETTINGS.SIZES.medium; // 5
            case 'hard':
                return BATCH_SETTINGS.SIZES.hard; // 3
            case 'mixed':
                return BATCH_SETTINGS.SIZES.medium; // 5 for mixed
            default:
                return BATCH_SETTINGS.SIZES.medium;
        }
    }

    /**
     * Get model configuration for difficulty
     */
    private getModelForDifficulty(difficulty: DifficultyLevel): BatchPlan['model'] {
        switch (difficulty) {
            case 'easy':
                return {
                    name: GEMINI_MODELS.GENERATOR_EASY,
                    thinkingLevel: 'low',
                };
            case 'medium':
                return {
                    name: GEMINI_MODELS.GENERATOR_MEDIUM,
                    thinkingLevel: 'medium',
                };
            case 'hard':
                return {
                    name: GEMINI_MODELS.GENERATOR_HARD,
                    thinkingLevel: 'high',
                };
            case 'mixed':
                return {
                    name: GEMINI_MODELS.GENERATOR_MEDIUM,
                    thinkingLevel: 'medium',
                };
            default:
                return {
                    name: GEMINI_MODELS.GENERATOR_MEDIUM,
                    thinkingLevel: 'medium',
                };
        }
    }

    /**
     * Extract content for a specific focal point with overlap (Context Window Narrowing)
     */
    extractFocalContext(
        masterContent: string,
        focalPoint: FocalPoint
    ): string {
        // This narrows the context window to the focal point
        // but includes overlap for cross-reference capability
        const charStart = Math.floor(focalPoint.overlapStart * 4); // ~4 chars per token
        const charEnd = Math.floor(focalPoint.overlapEnd * 4);

        return masterContent.slice(charStart, charEnd);
    }

    /**
     * Estimate token count (rough approximation)
     */
    private estimateTokens(text: string): number {
        // Rough estimate: 1 token ≈ 4 characters for English, 2 for Vietnamese
        return Math.ceil(text.length / 3);
    }

    /**
     * Simple hash for content caching
     */
    private hashContent(content: string): string {
        let hash = 0;
        for (let i = 0; i < content.length; i++) {
            const char = content.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash;
        }
        return Math.abs(hash).toString(16);
    }

    /**
     * Estimate duration in seconds
     */
    private estimateDuration(plans: BatchPlan[]): number {
        // Each batch takes ~2-3 seconds average
        return plans.length * 2.5;
    }

    /**
     * Estimate cost in USD
     */
    private estimateCost(plans: BatchPlan[]): number {
        // Rough estimate based on token usage
        // Input: $0.075 per 1M tokens, Output: $0.30 per 1M tokens
        let totalInputTokens = TOKEN_BUDGETS.MASTER_PREFIX_MAX; // Cached, only charged once
        let totalOutputTokens = 0;

        for (const plan of plans) {
            totalOutputTokens += plan.estimatedTokens;
        }

        const inputCost = (totalInputTokens / 1_000_000) * 0.075;
        const outputCost = (totalOutputTokens / 1_000_000) * 0.30;

        return inputCost + outputCost;
    }
}

// ============= SINGLETON EXPORT =============

let smartRouterInstance: SmartRouter | null = null;

export function getSmartRouter(): SmartRouter {
    if (!smartRouterInstance) {
        smartRouterInstance = new SmartRouter();
    }
    return smartRouterInstance;
}

export default SmartRouter;
