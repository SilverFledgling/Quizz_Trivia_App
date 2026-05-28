/**
 * Stage 1: Deep-Dive Generator
 * CoT-based Question Generation for The Supreme Knowledge Generation Ecosystem
 * 
 * Responsibilities:
 * - 4-step CoT: FOCUS-EXTRACT → VERIFY → REASON → COUNTER
 * - Generate Dual-Citations JSON
 * - Support multiple question types
 * - Parallel execution with p-limit
 * - Context Window Narrowing for focused attention
 */

import pLimit from 'p-limit';
import {
    SupremeQuestion,
    BatchPlan,
    GenerationBatch,
    SupremeConfig,
    DualCitation,
    Citation,
    QuestionType,
    StreamingEvent
} from '../types';
import {
    BATCH_SETTINGS,
    PROMPTS
} from '../config';
import { SmartRouter, getSmartRouter } from './smartRouter';

// ============= TYPES =============

interface GenerationResult {
    batch: GenerationBatch;
    questions: SupremeQuestion[];
    rawResponse?: string;
    error?: string;
}

type StreamCallback = (event: StreamingEvent) => void;

// ============= DEEP-DIVE GENERATOR CLASS =============

export class DeepDiveGenerator {
    private smartRouter: SmartRouter;
    private limiter: ReturnType<typeof pLimit>;
    private streamCallback?: StreamCallback;

    constructor(maxConcurrent: number = BATCH_SETTINGS.MAX_CONCURRENT) {
        this.smartRouter = getSmartRouter();
        this.limiter = pLimit(maxConcurrent);
    }

    /**
     * Set streaming callback for SSE updates
     */
    setStreamCallback(callback: StreamCallback): void {
        this.streamCallback = callback;
    }

    /**
     * Emit streaming event
     */
    private emit(event: StreamingEvent): void {
        if (this.streamCallback) {
            this.streamCallback(event);
        }
    }

    /**
     * Generate questions for multiple batches in parallel
     */
    async generateBatches(
        masterContent: string,
        batchPlans: BatchPlan[],
        config: SupremeConfig
    ): Promise<GenerationResult[]> {
        const results: GenerationResult[] = [];

        // Process batches in parallel with concurrency limit
        const batchPromises = batchPlans.map((plan, index) =>
            this.limiter(async () => {
                this.emit({
                    type: 'batch_start',
                    data: {
                        batchId: plan.id,
                        progress: {
                            completed: index,
                            total: batchPlans.length,
                            percentage: (index / batchPlans.length) * 100,
                        },
                    },
                    timestamp: new Date(),
                });

                const result = await this.generateBatch(masterContent, plan, config);

                // Emit each question as it's generated
                for (const question of result.questions) {
                    this.emit({
                        type: 'question_generated',
                        data: {
                            batchId: plan.id,
                            question,
                            progress: {
                                completed: results.length + 1,
                                total: batchPlans.reduce((sum, p) => sum + p.questionCount, 0),
                                percentage: ((results.length + 1) / batchPlans.reduce((sum, p) => sum + p.questionCount, 0)) * 100,
                            },
                        },
                        timestamp: new Date(),
                    });
                }

                return result;
            })
        );

        const batchResults = await Promise.all(batchPromises);
        return batchResults;
    }

    /**
     * Generate questions for a single batch using Deep CoT
     */
    async generateBatch(
        masterContent: string,
        plan: BatchPlan,
        config: SupremeConfig
    ): Promise<GenerationResult> {
        const batch: GenerationBatch = {
            id: plan.id,
            plan,
            questions: [],
            status: 'generating',
            attempts: 0,
            errors: [],
            startedAt: new Date(),
        };

        try {
            // Context Window Narrowing: Extract focused context
            const focalContext = this.smartRouter.extractFocalContext(
                masterContent,
                plan.focalPoint
            );

            // Build the Deep CoT prompt
            const prompt = this.buildDeepCoTPrompt(
                focalContext,
                plan.questionCount,
                plan.difficulty,
                config.questionTypes
            );

            // Call Gemini API (via Firebase Functions in browser)
            const rawResponse = await this.callGeminiAPI(
                prompt,
                plan.model.name,
                config
            );

            // Parse the response
            const questions = this.parseQuestionsResponse(rawResponse, plan);

            batch.questions = questions;
            batch.status = 'complete';
            batch.completedAt = new Date();

            return {
                batch,
                questions,
                rawResponse,
            };
        } catch (error) {
            batch.status = 'failed';
            batch.errors.push(error instanceof Error ? error.message : 'Unknown error');

            return {
                batch,
                questions: [],
                error: error instanceof Error ? error.message : 'Unknown error',
            };
        }
    }

    /**
     * Build Deep CoT prompt with 4-step reasoning
     */
    private buildDeepCoTPrompt(
        focalContext: string,
        questionCount: number,
        difficulty: string,
        questionTypes: QuestionType[]
    ): string {
        return PROMPTS.GENERATOR(
            focalContext,
            questionCount,
            difficulty,
            questionTypes
        );
    }

    /**
     * Call Gemini API
     * In browser: This should go through Firebase Functions
     * In Node.js: Direct Vertex AI call
     */
    private async callGeminiAPI(
        prompt: string,
        modelName: string,
        config: SupremeConfig
    ): Promise<string> {
        // For browser environment, we'll use Firebase Functions
        // Using existing generateQuestions function

        const response = await this.callFirebaseFunction('generateQuestions', {
            prompt,
            content: '', // Content is already embedded in prompt via buildDeepCoTPrompt
            config: {
                model: modelName,
                temperature: config.temperature,
                maxTokens: config.maxOutputTokens,
            }
        });

        return response;
    }

    /**
     * Call Firebase Cloud Function
     */
    private async callFirebaseFunction(
        functionName: string,
        data: Record<string, unknown>
    ): Promise<string> {
        // Import Firebase functions dynamically to avoid issues in different environments
        const { getFunctions, httpsCallable } = await import('firebase/functions');
        const functions = getFunctions();
        const callableFunction = httpsCallable(functions, functionName);

        const result = await callableFunction(data);
        const responseData = result.data as {
            success?: boolean;
            questions?: any[];
            response?: string;
            error?: string
        };

        if (responseData.error || !responseData.success) {
            throw new Error(responseData.error || 'Generation failed');
        }

        // If questions array is returned, convert to JSON string for parsing
        if (responseData.questions) {
            return JSON.stringify({ questions: responseData.questions });
        }

        return responseData.response || '';
    }

    /**
     * Parse questions from Gemini response
     */
    private parseQuestionsResponse(
        rawResponse: string,
        plan: BatchPlan
    ): SupremeQuestion[] {
        try {
            // Clean the response (remove markdown code blocks if present)
            const cleanedResponse = rawResponse
                .replace(/```json\n?/g, '')
                .replace(/```\n?/g, '')
                .trim();

            const parsed = JSON.parse(cleanedResponse);
            const questionsData = parsed.questions || [];

            return questionsData.map((q: any, index: number) =>
                this.transformToSupremeQuestion(q, plan, index)
            );
        } catch (error) {
            console.error('Error parsing questions response:', error);
            throw new Error('Failed to parse AI response as JSON');
        }
    }

    /**
     * Transform raw question data to SupremeQuestion
     */
    private transformToSupremeQuestion(
        data: any,
        plan: BatchPlan,
        index: number
    ): SupremeQuestion {
        const questionId = `sq_${Date.now()}_${plan.id}_${index}`;

        // Extract dual citations
        const dualCitation: DualCitation = {
            answerCitation: this.extractCitation(data.dualCitation?.answerCitation),
            explanationCitation: this.extractCitation(data.dualCitation?.explanationCitation),
        };

        const question: SupremeQuestion = {
            // Base Question fields
            id: questionId,
            text: data.text || '',
            type: data.type || 'multiple',
            answers: (data.answers || []).map((a: any, i: number) => ({
                id: `${questionId}_a${i}`,
                text: a.text || '',
                isCorrect: a.isCorrect === true,
            })),
            explanation: data.essenceExplanation || data.explanation || '',
            points: data.points || 10,
            correctAnswer: data.correctAnswer,
            acceptedAnswers: data.acceptedAnswers,

            // Supreme additions
            dualCitation,
            essenceExplanation: data.essenceExplanation || '',
            evidenceAnchor: data.evidenceAnchor || '',
            generationMetadata: {
                batchId: plan.id,
                focalPointId: plan.focalPoint.id,
                stage: 'generated',
                tier: plan.difficulty === 'mixed' ? 'medium' : plan.difficulty as 'easy' | 'medium' | 'hard',
                retryCount: 0,
            },
        };

        return question;
    }

    /**
     * Extract citation from raw data
     */
    private extractCitation(data: any): Citation {
        return {
            page: data?.page || 0,
            line: data?.line || 0,
            text: data?.text || '',
        };
    }

    /**
     * Validate that a question has proper dual citations
     */
    validateDualCitations(question: SupremeQuestion): boolean {
        const { dualCitation } = question;

        // Check answer citation
        if (!dualCitation.answerCitation.text || dualCitation.answerCitation.page === 0) {
            return false;
        }

        // Check explanation citation
        if (!dualCitation.explanationCitation.text || dualCitation.explanationCitation.page === 0) {
            return false;
        }

        return true;
    }

    /**
     * Get statistics for generated batches
     */
    getGenerationStats(results: GenerationResult[]): {
        totalQuestions: number;
        successfulBatches: number;
        failedBatches: number;
        averageQuestionsPerBatch: number;
        citationValidationRate: number;
    } {
        const successfulBatches = results.filter(r => r.batch.status === 'complete').length;
        const failedBatches = results.filter(r => r.batch.status === 'failed').length;
        const allQuestions = results.flatMap(r => r.questions);
        const validCitations = allQuestions.filter(q => this.validateDualCitations(q)).length;

        return {
            totalQuestions: allQuestions.length,
            successfulBatches,
            failedBatches,
            averageQuestionsPerBatch: allQuestions.length / Math.max(successfulBatches, 1),
            citationValidationRate: validCitations / Math.max(allQuestions.length, 1),
        };
    }
}

// ============= SINGLETON EXPORT =============

let generatorInstance: DeepDiveGenerator | null = null;

export function getDeepDiveGenerator(maxConcurrent?: number): DeepDiveGenerator {
    if (!generatorInstance) {
        generatorInstance = new DeepDiveGenerator(maxConcurrent);
    }
    return generatorInstance;
}

export default DeepDiveGenerator;
