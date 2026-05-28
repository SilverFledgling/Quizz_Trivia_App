/**
 * VerifiedAI Generation - Type Definitions
 * The VerifiedAI Knowledge Generation Ecosystem
 */

import { Question } from '../../pages/CreateQuizPage/types';

// ============= CONFIGURATION TYPES =============

export type DifficultyLevel = 'easy' | 'medium' | 'hard' | 'mixed';
export type QuestionType = 'multiple' | 'boolean' | 'short_answer' | 'checkbox';
export type ThinkingLevel = 'low' | 'medium' | 'high';

export interface VerifiedAIConfig {
    // Master Prefix Settings
    masterPrefixUri?: string; // GCS URI: gs://bucket/path/to/document
    maxTokens: number; // ~240k for 300 pages
    overlapPercentage: number; // 20% overlap for Zero-Loss

    // Generation Settings
    difficulty: DifficultyLevel;
    numQuestions: number;
    questionTypes: QuestionType[];
    language: 'vi' | 'en';

    // Model Settings
    temperature: number; // 0.3 for accuracy
    tokensPerQuestion: number; // ~1365
    maxOutputTokens: number; // 4096

    // Batch Settings
    batchSizes: {
        easy: number; // 10
        medium: number; // 5
        hard: number; // 3
    };

    // Verification Settings
    deviationThreshold: number; // 0.05 (5%)
    maxRetries: number; // 3

    // Feature Flags
    enableStreaming: boolean; // SSE streaming
    enableCaching: boolean; // Redis caching
    enableFallback: boolean; // Safe-Set fallback
}

// Backwards compatibility alias
export type SupremeConfig = VerifiedAIConfig;

// ============= FOCAL POINT & CHUNKING =============

export interface FocalPoint {
    id: string;
    startPage: number;
    endPage: number;
    startToken: number;
    endToken: number;
    overlapStart: number; // 20% overlap with previous
    overlapEnd: number; // 20% overlap with next
    contentHash: string; // For caching
    topics: string[]; // Extracted topics
}

export interface DocumentChunk {
    id: string;
    focalPointId: string;
    content: string;
    pageRange: [number, number];
    tokenCount: number;
    relevanceScore?: number;
}

// ============= DUAL-CITATIONS =============

export interface Citation {
    page: number;
    line: number;
    text: string; // Evidence anchor text
}

export interface DualCitation {
    answerCitation: Citation; // [Trang x, Dòng y]
    explanationCitation: Citation; // [Trang z, Dòng k]
}

// ============= QUESTION WITH GROUNDING =============

export interface VerifiedAIQuestion extends Question {
    // Original Question fields inherited

    // VerifiedAI additions
    dualCitation: DualCitation;
    essenceExplanation: string; // Deep explanation
    evidenceAnchor: string; // Raw text from document
    generationMetadata: {
        batchId: string;
        focalPointId: string;
        stage: 'generated' | 'verified' | 'judged';
        tier: 'easy' | 'medium' | 'hard';
        retryCount: number;
        verificationScore?: number;
        judgeScore?: JudgeScore;
    };
}

// Backwards compatibility alias
export type SupremeQuestion = VerifiedAIQuestion;

// ============= BATCH PROCESSING =============

export interface BatchPlan {
    id: string;
    difficulty: DifficultyLevel;
    batchSize: number;
    focalPoint: FocalPoint;
    model: {
        name: string;
        thinkingLevel: ThinkingLevel;
    };
    questionCount: number;
    estimatedTokens: number;
}

export interface GenerationBatch {
    id: string;
    plan: BatchPlan;
    questions: SupremeQuestion[];
    status: 'pending' | 'generating' | 'verifying' | 'judging' | 'complete' | 'failed';
    attempts: number;
    errors: string[];
    startedAt?: Date;
    completedAt?: Date;
}

// ============= VERIFICATION =============

export interface VerificationResult {
    batchId: string;
    questionId: string;
    passed: boolean;
    deviationScore: number; // 0-1, should be < 0.05
    issues: VerificationIssue[];
    tier: 'tier1' | 'tier2';
    model: string;
}

export interface VerificationIssue {
    type: 'citation_missing' | 'citation_invalid' | 'logic_mismatch' | 'evidence_weak' | 'json_invalid';
    severity: 'warning' | 'error';
    message: string;
    field?: string;
}

// ============= VERIFIEDAI JUDGE =============

export interface JudgeScore {
    factCheck: boolean; // Answer & Citation match Master Prefix?
    logicCheck: boolean; // Explanation is grounded, not inferred?
    evidenceCheck: boolean; // Citation proves explanation logic?
    alignmentCheck: boolean; // Answer citation & Explanation citation consistent?
    overallPass: boolean;
    details: string;
}

export interface JudgeResult {
    batchId: string;
    questionId: string;
    score: JudgeScore;
    flaggedForAdmin: boolean;
    bundleWarning: boolean; // Security: sensitive knowledge convergence
}

// ============= STREAMING / SSE =============

export interface StreamingEvent {
    type: 'batch_start' | 'question_generated' | 'question_verified' | 'batch_complete' | 'error' | 'fallback';
    data: {
        batchId?: string;
        question?: SupremeQuestion;
        progress?: {
            completed: number;
            total: number;
            percentage: number;
        };
        error?: string;
    };
    timestamp: Date;
}

// ============= CACHE =============

export interface CacheEntry {
    key: string; // Hash of content + config
    questions: SupremeQuestion[];
    createdAt: Date;
    expiresAt: Date;
    hitCount: number;
}

// ============= API RESPONSE =============

export interface VerifiedAIGenerationResponse {
    success: boolean;
    questions: VerifiedAIQuestion[];
    metadata: {
        totalGenerated: number;
        fromCache: number;
        fromFallback: number;
        totalBatches: number;
        averageLatency: number;
        estimatedCost: number;
    };
    errors?: string[];
    warnings?: string[];
}

// Backwards compatibility alias
export type SupremeGenerationResponse = VerifiedAIGenerationResponse;

// ============= FALLBACK =============

export interface SafeSetQuestion {
    id: string;
    question: Question;
    category: string;
    difficulty: DifficultyLevel;
    isGeneric: boolean; // Can be used for any topic
}

export interface FallbackResult {
    triggered: boolean;
    reason: 'api_error' | 'rate_limit' | 'verification_fail' | 'circuit_open';
    questions: Question[];
    message: string;
}

// ============= GUARDRAILS STATISTICS =============

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitStats {
    state: CircuitState;
    successCount: number;
    failureCount: number;
    lastFailure?: Date;
    lastStateChange: Date;
    errorRate: number;
}

export interface RateLimiterStats {
    pending: number;
    activeCount: number;
    totalProcessed: number;
    totalFailed: number;
    averageWaitTime: number;
}

export interface FallbackStats {
    total: number;
    byDifficulty: Record<DifficultyLevel, number>;
    byCategory: Record<string, number>;
    genericCount: number;
}

export interface VerifiedAIServiceStats {
    circuitBreaker: CircuitStats;
    fallback: FallbackStats;
    rateLimiter?: RateLimiterStats;
}

// Backwards compatibility alias
export type SupremeServiceStats = VerifiedAIServiceStats;
