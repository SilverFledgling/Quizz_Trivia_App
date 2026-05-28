/**
 * Stage 3: VerifiedAI Objective Judge
 * Final validation layer for The VerifiedAI Knowledge Generation Ecosystem
 * 
 * Binary Scorecard:
 * 1. Fact Check: Đáp án + Trích dẫn khớp 100% Master Prefix?
 * 2. Logic Check: Giải thích đúng bản chất, không suy diễn?
 * 3. Evidence Check: Trích dẫn tồn tại và chứng minh được logic?
 * 4. Alignment Check: Đáp án, giải thích, và trích dẫn nhất quán?
 * 
 * Fail → Đẩy ngược Stage 2 (max 2 lần) → Flag Admin
 */

import {
    VerifiedAIQuestion,
    JudgeScore,
    JudgeResult,
    GenerationBatch
} from '../types';
import { PROMPTS } from '../config';

// ============= TYPES =============

interface JudgeBatchResult {
    passed: boolean;
    results: JudgeResult[];
    approvedQuestions: VerifiedAIQuestion[];
    rejectedQuestions: VerifiedAIQuestion[];
    questionsToReverify: VerifiedAIQuestion[]; // Đẩy ngược Stage 2
    flaggedForAdmin: VerifiedAIQuestion[];
    bundleWarnings: BundleWarning[];
    stats: JudgeStats;
}

interface JudgeStats {
    total: number;
    approved: number;
    rejected: number;
    reverified: number;
    flagged: number;
    approvalRate: number;
    factCheckPassRate: number;
    logicCheckPassRate: number;
    evidenceCheckPassRate: number;
    alignmentCheckPassRate: number;
}

interface BundleWarning {
    questionIds: string[];
    sensitiveTopics: string[];
    severity: 'low' | 'medium' | 'high';
    message: string;
}

// ============= VERIFIEDAI JUDGE CLASS =============

export class VerifiedAIJudge {
    private sensitiveTopics: string[] = [
        'exam answers', 'cheat', 'hack', 'bypass', 'unauthorized',
        'password', 'credential', 'exploit', 'vulnerability', 'secret key'
    ];

    private maxReverifyAttempts = 2; // Đẩy ngược Stage 2 tối đa 2 lần

    /**
     * Judge a batch of questions with VerifiedAI Binary Scorecard
     */
    async judgeBatch(
        batch: GenerationBatch,
        masterContent: string
    ): Promise<JudgeBatchResult> {
        const results: JudgeResult[] = [];
        const approvedQuestions: VerifiedAIQuestion[] = [];
        const rejectedQuestions: VerifiedAIQuestion[] = [];
        const questionsToReverify: VerifiedAIQuestion[] = [];
        const flaggedForAdmin: VerifiedAIQuestion[] = [];

        for (const question of batch.questions) {
            const result = await this.judgeQuestion(question, masterContent);
            results.push(result);

            if (result.score.overallPass && !result.flaggedForAdmin) {
                // PASSED: Approve for output
                question.generationMetadata.stage = 'judged';
                question.generationMetadata.judgeScore = result.score;
                approvedQuestions.push(question);
            } else {
                // FAILED: Check reverify attempts
                const judgeAttempts = question.generationMetadata.retryCount || 0;

                if (judgeAttempts < this.maxReverifyAttempts) {
                    // Đẩy ngược Stage 2 để sửa
                    question.generationMetadata.retryCount = judgeAttempts + 1;
                    questionsToReverify.push(question);
                } else {
                    // Max attempts reached → Flag Admin
                    flaggedForAdmin.push(question);
                }
                rejectedQuestions.push(question);
            }
        }

        // Security: Check for bundle warnings
        const bundleWarnings = this.detectBundleWarnings(batch.questions);

        // Calculate stats
        const stats = this.calculateStats(results);

        const passed = approvedQuestions.length === batch.questions.length &&
            bundleWarnings.filter(w => w.severity === 'high').length === 0;

        return {
            passed,
            results,
            approvedQuestions,
            rejectedQuestions,
            questionsToReverify,
            flaggedForAdmin,
            bundleWarnings,
            stats,
        };
    }

    /**
     * Judge a single question using Binary Scorecard
     */
    async judgeQuestion(
        question: VerifiedAIQuestion,
        masterContent: string
    ): Promise<JudgeResult> {
        // Perform Binary Scorecard checks
        const score = this.performBinaryScorecard(question, masterContent);

        // Check for sensitive content
        const bundleWarning = this.checkForSensitiveContent(question);

        return {
            batchId: question.generationMetadata.batchId,
            questionId: question.id,
            score,
            flaggedForAdmin: !score.overallPass || bundleWarning,
            bundleWarning,
        };
    }

    /**
     * BINARY SCORECARD - 4 Checks (Có/Không)
     */
    private performBinaryScorecard(
        question: VerifiedAIQuestion,
        masterContent: string
    ): JudgeScore {
        const details: string[] = [];

        // 1. FACT CHECK: Đáp án + Trích dẫn khớp 100% Master Prefix?
        const factCheck = this.checkFact(question, masterContent);
        if (!factCheck) {
            details.push('FACT: Đáp án hoặc trích dẫn không khớp 100% với tài liệu gốc');
        }

        // 2. LOGIC CHECK: Giải thích đúng bản chất, không suy diễn?
        const logicCheck = this.checkLogic(question);
        if (!logicCheck) {
            details.push('LOGIC: Giải thích có dấu hiệu suy diễn quá mức');
        }

        // 3. EVIDENCE CHECK: Trích dẫn tồn tại và chứng minh được logic?
        const evidenceCheck = this.checkEvidence(question, masterContent);
        if (!evidenceCheck) {
            details.push('EVIDENCE: Trích dẫn không chứng minh được logic giải thích');
        }

        // 4. ALIGNMENT CHECK: Đáp án, giải thích, và trích dẫn nhất quán?
        const alignmentCheck = this.checkAlignment(question);
        if (!alignmentCheck) {
            details.push('ALIGNMENT: Đáp án và giải thích không nhất quán');
        }

        // Overall: Pass only if ALL checks pass
        const overallPass = factCheck && logicCheck && evidenceCheck && alignmentCheck;

        return {
            factCheck,
            logicCheck,
            evidenceCheck,
            alignmentCheck,
            overallPass,
            details: details.length === 0 ? 'Tất cả kiểm tra đều PASS' : details.join('; '),
        };
    }

    /**
     * FACT CHECK: Đáp án + Trích dẫn khớp 100% Master Prefix
     */
    private checkFact(question: VerifiedAIQuestion, masterContent: string): boolean {
        const normalizedContent = masterContent.toLowerCase();

        // Check 1: Answer citation exists
        const answerCitation = question.dualCitation?.answerCitation?.text;
        if (!answerCitation) return false;

        const citationExists = this.textExistsInContent(answerCitation, normalizedContent);
        if (!citationExists) return false;

        // Check 2: Correct answer is substantive
        const correctAnswer = question.answers.find(a => a.isCorrect);
        if (!correctAnswer || correctAnswer.text.trim().length < 2) return false;

        // Check 3: Citation supports answer (semantic check)
        const citationLower = answerCitation.toLowerCase();
        const answerKeywords = correctAnswer.text.toLowerCase()
            .split(/\s+/)
            .filter(w => w.length > 3);

        const matchedKeywords = answerKeywords.filter(kw => citationLower.includes(kw));

        // At least some answer keywords should appear in citation
        return matchedKeywords.length >= Math.min(2, answerKeywords.length);
    }

    /**
     * LOGIC CHECK: Giải thích đúng bản chất, không suy diễn
     */
    private checkLogic(question: VerifiedAIQuestion): boolean {
        const explanation = question.essenceExplanation;
        if (!explanation || explanation.length < 30) return false;

        // Check for inference/speculation keywords
        const inferenceKeywords = [
            'có thể', 'probably', 'might', 'perhaps', 'maybe',
            'suy ra', 'có lẽ', 'dường như', 'assume', 'guess',
            'suy đoán', 'nghĩ rằng', 'chắc là', 'presumably'
        ];

        const explanationLower = explanation.toLowerCase();
        const inferenceCount = inferenceKeywords.filter(kw =>
            explanationLower.includes(kw)
        ).length;

        // Allow max 1 inference keyword for slight uncertainty
        if (inferenceCount > 1) return false;

        // Must have grounding: Reference to page/line or quotation
        const hasGrounding =
            explanationLower.includes('trang') ||
            explanationLower.includes('dòng') ||
            explanationLower.includes('theo') ||
            explanationLower.includes('page') ||
            explanationLower.includes('line') ||
            explanation.includes('"') ||
            explanation.includes('"');

        return hasGrounding;
    }

    /**
     * EVIDENCE CHECK: Trích dẫn tồn tại và chứng minh được logic
     */
    private checkEvidence(question: VerifiedAIQuestion, masterContent: string): boolean {
        const normalizedContent = masterContent.toLowerCase();

        // Check 1: Explanation citation exists
        const explCitation = question.dualCitation?.explanationCitation?.text;
        if (!explCitation) return false;

        if (!this.textExistsInContent(explCitation, normalizedContent)) {
            return false;
        }

        // Check 2: Evidence Anchor exists and matches
        const anchor = question.evidenceAnchor;
        if (!anchor || anchor.length < 20) return false;

        if (!this.textExistsInContent(anchor, normalizedContent)) {
            return false;
        }

        // Check 3: Explanation references citation concepts
        const explanation = question.essenceExplanation?.toLowerCase() || '';
        const citationKeywords = explCitation.toLowerCase()
            .split(/\s+/)
            .filter(w => w.length > 4);

        const matchedConcepts = citationKeywords.filter(kw => explanation.includes(kw));

        // At least 20% of citation keywords should appear in explanation
        return matchedConcepts.length >= Math.ceil(citationKeywords.length * 0.2);
    }

    /**
     * ALIGNMENT CHECK: Đáp án, giải thích, và trích dẫn nhất quán
     */
    private checkAlignment(question: VerifiedAIQuestion): boolean {
        const answerCitation = question.dualCitation?.answerCitation;
        const explCitation = question.dualCitation?.explanationCitation;

        if (!answerCitation || !explCitation) return false;

        // Check 1: Page proximity (should be within 20 pages)
        const pageDifference = Math.abs(answerCitation.page - explCitation.page);
        if (pageDifference > 20) return false;

        // Check 2: Answer and explanation share concepts
        const correctAnswer = question.answers.find(a => a.isCorrect)?.text.toLowerCase() || '';
        const explanation = question.essenceExplanation?.toLowerCase() || '';

        const answerWords = correctAnswer.split(/\s+/).filter(w => w.length > 3);
        const matchedInExplanation = answerWords.filter(w => explanation.includes(w));

        // Answer should be referenced in explanation
        return matchedInExplanation.length >= 1;
    }

    /**
     * Check if text exists in content (with fuzzy matching)
     */
    private textExistsInContent(text: string, contentLower: string): boolean {
        const normalizedText = text.toLowerCase().trim();

        // Exact match
        if (contentLower.includes(normalizedText)) return true;

        // 70% window match
        const words = normalizedText.split(/\s+/);
        if (words.length >= 5) {
            const windowSize = Math.ceil(words.length * 0.7);
            for (let i = 0; i <= words.length - windowSize; i++) {
                const chunk = words.slice(i, i + windowSize).join(' ');
                if (contentLower.includes(chunk)) {
                    return true;
                }
            }
        }

        return false;
    }

    /**
     * Check for sensitive content in question
     */
    private checkForSensitiveContent(question: VerifiedAIQuestion): boolean {
        const textToCheck = [
            question.text,
            question.essenceExplanation || '',
            ...question.answers.map(a => a.text),
        ].join(' ').toLowerCase();

        return this.sensitiveTopics.some(topic => textToCheck.includes(topic));
    }

    /**
     * Detect bundle warnings (security feature)
     */
    private detectBundleWarnings(questions: VerifiedAIQuestion[]): BundleWarning[] {
        const warnings: BundleWarning[] = [];

        // Check for sensitive content clustering
        const sensitiveQuestions = questions.filter(q => this.checkForSensitiveContent(q));

        if (sensitiveQuestions.length >= 3) {
            warnings.push({
                questionIds: sensitiveQuestions.map(q => q.id),
                sensitiveTopics: this.extractSensitiveTopics(sensitiveQuestions),
                severity: sensitiveQuestions.length >= 5 ? 'high' : 'medium',
                message: `${sensitiveQuestions.length} questions contain potentially sensitive content`,
            });
        }

        // Check for page concentration (>50% from same 5-page range)
        const pageCounts: Record<number, string[]> = {};
        for (const q of questions) {
            const page = q.dualCitation?.answerCitation?.page || 0;
            if (page > 0) {
                const bucket = Math.floor(page / 5) * 5;
                pageCounts[bucket] = pageCounts[bucket] || [];
                pageCounts[bucket].push(q.id);
            }
        }

        for (const [bucket, ids] of Object.entries(pageCounts)) {
            if (ids.length > questions.length * 0.5) {
                warnings.push({
                    questionIds: ids,
                    sensitiveTopics: [`Pages ${bucket}-${parseInt(bucket) + 5}`],
                    severity: 'low',
                    message: `High concentration of questions from pages ${bucket}-${parseInt(bucket) + 5}`,
                });
            }
        }

        return warnings;
    }

    /**
     * Extract sensitive topics from questions
     */
    private extractSensitiveTopics(questions: VerifiedAIQuestion[]): string[] {
        const found: string[] = [];

        for (const question of questions) {
            const text = [question.text, question.essenceExplanation || ''].join(' ').toLowerCase();

            for (const topic of this.sensitiveTopics) {
                if (text.includes(topic) && !found.includes(topic)) {
                    found.push(topic);
                }
            }
        }

        return found;
    }

    /**
     * Calculate judge statistics
     */
    private calculateStats(results: JudgeResult[]): JudgeStats {
        const total = results.length;
        if (total === 0) {
            return {
                total: 0, approved: 0, rejected: 0, reverified: 0, flagged: 0,
                approvalRate: 0, factCheckPassRate: 0, logicCheckPassRate: 0,
                evidenceCheckPassRate: 0, alignmentCheckPassRate: 0,
            };
        }

        const approved = results.filter(r => r.score.overallPass && !r.flaggedForAdmin).length;
        const flagged = results.filter(r => r.flaggedForAdmin).length;
        const reverified = results.filter(r => !r.score.overallPass && !r.flaggedForAdmin).length;

        return {
            total,
            approved,
            rejected: total - approved,
            reverified,
            flagged,
            approvalRate: approved / total,
            factCheckPassRate: results.filter(r => r.score.factCheck).length / total,
            logicCheckPassRate: results.filter(r => r.score.logicCheck).length / total,
            evidenceCheckPassRate: results.filter(r => r.score.evidenceCheck).length / total,
            alignmentCheckPassRate: results.filter(r => r.score.alignmentCheck).length / total,
        };
    }

    /**
     * Get approval statistics (legacy support)
     */
    getApprovalStats(results: JudgeResult[]): JudgeStats {
        return this.calculateStats(results);
    }

    /**
     * Get judge prompt for API
     */
    getJudgePrompt(): string {
        return PROMPTS.JUDGE;
    }
}

// ============= SINGLETON EXPORT =============

let judgeInstance: VerifiedAIJudge | null = null;

export function getVerifiedAIJudge(): VerifiedAIJudge {
    if (!judgeInstance) {
        judgeInstance = new VerifiedAIJudge();
    }
    return judgeInstance;
}

export default VerifiedAIJudge;
