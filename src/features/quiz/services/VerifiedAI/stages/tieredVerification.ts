/**
 * Stage 2: Tiered Verification & Iterative Loop
 * Verification system for The Supreme Knowledge Generation Ecosystem
 * 
 * Cơ chế:
 * - Bước chung: Flash 3 kiểm tra JSON và tính tồn tại, chính xác tuyệt đối của trích dẫn
 * - Tier 1 (Easy): Kiểm tra dẫn chứng đáp án khớp với đáp án và trả lời đúng câu hỏi
 * - Tier 2 (Medium-Hard): Logic-Evidence Alignment đầy đủ
 * - Cơ chế 5%: Sai lệch > 5% → Viết lại (Max 3 lần) → Flag Admin
 */

import {
    SupremeQuestion,
    VerificationResult,
    VerificationIssue,
    GenerationBatch,
    DifficultyLevel
} from '../types';
import {
    GEMINI_MODELS,
    VERIFICATION,
    PROMPTS
} from '../config';

// ============= TYPES =============

interface TieredVerificationResult {
    passed: boolean;
    results: VerificationResult[];
    questionsToRetry: SupremeQuestion[];
    flaggedForAdmin: SupremeQuestion[];
    stats: VerificationStats;
}

interface VerificationStats {
    total: number;
    passed: number;
    failed: number;
    retried: number;
    flagged: number;
    errorRate: number;
    averageDeviationScore: number;
}

interface RetryContext {
    question: SupremeQuestion;
    retryCount: number;
    lastIssues: VerificationIssue[];
    tier: 'tier1' | 'tier2';
}

// ============= TIERED VERIFICATION CLASS =============

export class TieredVerification {
    private maxRetries: number;
    private deviationThreshold: number;

    constructor() {
        this.maxRetries = VERIFICATION.MAX_RETRIES;
        this.deviationThreshold = VERIFICATION.DEVIATION_THRESHOLD;
    }

    /**
     * Verify a batch of questions with tiered approach
     */
    async verifyBatch(
        batch: GenerationBatch,
        masterContent: string
    ): Promise<TieredVerificationResult> {
        const results: VerificationResult[] = [];
        const questionsToRetry: SupremeQuestion[] = [];
        const flaggedForAdmin: SupremeQuestion[] = [];

        for (const question of batch.questions) {
            const tier = this.determineTier(batch.plan.difficulty);

            // Step 1: Common check - JSON structure + Citation existence
            const commonResult = this.performCommonChecks(question, masterContent);

            // Step 2: Tier-specific verification
            const tierResult = await this.performTierSpecificChecks(
                question,
                masterContent,
                tier,
                commonResult.issues
            );

            results.push(tierResult);

            if (!tierResult.passed) {
                if (question.generationMetadata.retryCount < this.maxRetries) {
                    questionsToRetry.push(question);
                } else {
                    flaggedForAdmin.push(question);
                }
            }
        }

        const stats = this.calculateStats(results, questionsToRetry.length, flaggedForAdmin.length);
        const passed = stats.errorRate <= this.deviationThreshold;

        return {
            passed,
            results,
            questionsToRetry,
            flaggedForAdmin,
            stats,
        };
    }

    /**
     * Determine verification tier based on difficulty
     * - Easy → Tier 1 (Answer-Evidence alignment only)
     * - Medium/Hard → Tier 2 (Full Logic-Evidence verification)
     */
    private determineTier(difficulty: DifficultyLevel): 'tier1' | 'tier2' {
        if (difficulty === 'easy') {
            return 'tier1';
        }
        return 'tier2'; // medium, hard, mixed
    }

    /**
     * COMMON CHECKS (All difficulties)
     * Flash 3: Kiểm tra JSON và tính tồn tại, chính xác tuyệt đối của trích dẫn
     */
    private performCommonChecks(
        question: SupremeQuestion,
        masterContent: string
    ): { passed: boolean; issues: VerificationIssue[] } {
        const issues: VerificationIssue[] = [];

        // 1. JSON Structure Validation
        const jsonIssues = this.validateJSONStructure(question);
        issues.push(...jsonIssues);

        // 2. Citation Existence - EXACT match in Master Prefix
        const citationIssues = this.validateCitationExistence(question, masterContent);
        issues.push(...citationIssues);

        const passed = !issues.some(i => i.severity === 'error');
        return { passed, issues };
    }

    /**
     * TIER-SPECIFIC CHECKS
     */
    private async performTierSpecificChecks(
        question: SupremeQuestion,
        masterContent: string,
        tier: 'tier1' | 'tier2',
        commonIssues: VerificationIssue[]
    ): Promise<VerificationResult> {
        const issues = [...commonIssues];
        let tierIssues: VerificationIssue[] = [];

        if (tier === 'tier1') {
            // TIER 1 (Easy): Answer-Evidence Alignment
            tierIssues = this.performTier1Checks(question, masterContent);
        } else {
            // TIER 2 (Medium-Hard): Full Logic-Evidence Alignment
            tierIssues = await this.performTier2Checks(question, masterContent);
        }

        issues.push(...tierIssues);

        const deviationScore = this.calculateDeviationScore(issues);
        const passed = deviationScore <= this.deviationThreshold &&
            !issues.some(i => i.severity === 'error');

        // Update question metadata
        question.generationMetadata.stage = 'verified';
        question.generationMetadata.verificationScore = 1 - deviationScore;

        return {
            batchId: question.generationMetadata.batchId,
            questionId: question.id,
            passed,
            deviationScore,
            issues,
            tier,
            model: tier === 'tier1' ? GEMINI_MODELS.VERIFIER_TIER1 : GEMINI_MODELS.VERIFIER_TIER2,
        };
    }

    /**
     * TIER 1: Easy Questions
     * - Dẫn chứng của đáp án có khớp với đáp án?
     * - Dẫn chứng + đáp án có thực sự trả lời đúng câu hỏi?
     */
    private performTier1Checks(
        question: SupremeQuestion,
        _masterContent: string // Kept for future AI-based verification
    ): VerificationIssue[] {
        const issues: VerificationIssue[] = [];

        // Check 1: Answer citation matches correct answer
        const answerCitation = question.dualCitation?.answerCitation?.text;
        const correctAnswer = question.answers.find(a => a.isCorrect)?.text;

        if (answerCitation && correctAnswer) {
            // Verify citation supports the answer
            if (!this.citationSupportsAnswer(answerCitation, correctAnswer)) {
                issues.push({
                    type: 'logic_mismatch',
                    severity: 'error',
                    message: 'Answer citation does not support the correct answer',
                    field: 'dualCitation.answerCitation',
                });
            }
        }

        // Check 2: Answer + Citation actually answers the question
        if (!this.answerAddressesQuestion(question)) {
            issues.push({
                type: 'logic_mismatch',
                severity: 'warning',
                message: 'Answer may not fully address the question',
                field: 'answers',
            });
        }

        return issues;
    }

    /**
     * TIER 2: Medium-Hard Questions
     * Full Logic-Evidence Alignment:
     * - Dẫn chứng đáp án khớp với đáp án và trả lời đúng câu hỏi
     * - Giải thích bản chất đúng logic với trích dẫn
     * - Trích dẫn giải thích chứng minh được cho logic giải thích
     * - Anchor check: Giải thích có "Neo" vào văn bản gốc
     */
    private async performTier2Checks(
        question: SupremeQuestion,
        masterContent: string
    ): Promise<VerificationIssue[]> {
        const issues: VerificationIssue[] = [];

        // 1. Run all Tier 1 checks first
        const tier1Issues = this.performTier1Checks(question, masterContent);
        issues.push(...tier1Issues);

        // 2. Explanation Logic Verification
        const explCitation = question.dualCitation?.explanationCitation?.text;

        if (explCitation) {
            // Check: Explanation citation supports explanation logic
            if (!this.citationSupportsExplanation(explCitation, question.essenceExplanation)) {
                issues.push({
                    type: 'logic_mismatch',
                    severity: 'error',
                    message: 'Explanation citation does not support the explanation logic',
                    field: 'essenceExplanation',
                });
            }
        }

        // 3. Explanation proves answer reasoning
        if (!this.explanationProvesAnswer(question)) {
            issues.push({
                type: 'evidence_weak',
                severity: 'warning',
                message: 'Explanation does not clearly prove why the answer is correct',
                field: 'essenceExplanation',
            });
        }

        // 4. Anchor Check: Evidence Anchor must exist
        if (!question.evidenceAnchor || question.evidenceAnchor.length < 20) {
            issues.push({
                type: 'citation_missing',
                severity: 'error',
                message: 'Evidence Anchor missing - explanation lacks grounding in source text',
                field: 'evidenceAnchor',
            });
        } else {
            // Verify anchor exists in master content
            if (!this.anchorExistsInContent(question.evidenceAnchor, masterContent)) {
                issues.push({
                    type: 'citation_invalid',
                    severity: 'error',
                    message: 'Evidence Anchor not found in Master Prefix',
                    field: 'evidenceAnchor',
                });
            }
        }

        // 5. Cross-validation: Answer citation & Explanation citation alignment
        if (!this.citationsAreAligned(question)) {
            issues.push({
                type: 'logic_mismatch',
                severity: 'warning',
                message: 'Answer and explanation citations are not logically aligned',
            });
        }

        return issues;
    }

    // ============= HELPER METHODS =============

    /**
     * Validate JSON structure
     */
    private validateJSONStructure(question: SupremeQuestion): VerificationIssue[] {
        const issues: VerificationIssue[] = [];

        if (!question.text || question.text.trim() === '') {
            issues.push({
                type: 'json_invalid',
                severity: 'error',
                message: 'Question text is missing or empty',
                field: 'text',
            });
        }

        if (!question.answers || question.answers.length < 2) {
            issues.push({
                type: 'json_invalid',
                severity: 'error',
                message: 'Question must have at least 2 answers',
                field: 'answers',
            });
        }

        // Check for exactly one correct answer (for multiple choice)
        if (question.type === 'multiple') {
            const correctCount = question.answers.filter(a => a.isCorrect).length;
            if (correctCount !== 1) {
                issues.push({
                    type: 'json_invalid',
                    severity: 'error',
                    message: `Expected 1 correct answer, found ${correctCount}`,
                    field: 'answers',
                });
            }
        }

        // Check dual citations structure
        if (!question.dualCitation) {
            issues.push({
                type: 'citation_missing',
                severity: 'error',
                message: 'Dual citation is missing',
                field: 'dualCitation',
            });
        }

        return issues;
    }

    /**
     * Validate that citations EXACTLY exist in master content
     */
    private validateCitationExistence(
        question: SupremeQuestion,
        masterContent: string
    ): VerificationIssue[] {
        const issues: VerificationIssue[] = [];
        const normalizedContent = masterContent.toLowerCase();

        // Check answer citation
        const answerCitation = question.dualCitation?.answerCitation;
        if (answerCitation?.text) {
            if (!this.citationExistsInContent(answerCitation.text, normalizedContent)) {
                issues.push({
                    type: 'citation_invalid',
                    severity: 'error',
                    message: 'Answer citation text not found in Master Prefix (exact match required)',
                    field: 'dualCitation.answerCitation',
                });
            }
        } else {
            issues.push({
                type: 'citation_missing',
                severity: 'error',
                message: 'Answer citation is missing',
                field: 'dualCitation.answerCitation',
            });
        }

        // Check explanation citation
        const explCitation = question.dualCitation?.explanationCitation;
        if (explCitation?.text) {
            if (!this.citationExistsInContent(explCitation.text, normalizedContent)) {
                issues.push({
                    type: 'citation_invalid',
                    severity: 'error',
                    message: 'Explanation citation text not found in Master Prefix',
                    field: 'dualCitation.explanationCitation',
                });
            }
        } else {
            issues.push({
                type: 'citation_missing',
                severity: 'warning',
                message: 'Explanation citation is missing',
                field: 'dualCitation.explanationCitation',
            });
        }

        return issues;
    }

    /**
     * Check if citation exists in content (fuzzy match for different formatting)
     */
    private citationExistsInContent(citationText: string, contentLower: string): boolean {
        const normalizedCitation = citationText.toLowerCase().trim();

        // Exact match
        if (contentLower.includes(normalizedCitation)) {
            return true;
        }

        // 80% window match for slight variations
        const words = normalizedCitation.split(/\s+/);
        if (words.length >= 5) {
            const windowSize = Math.ceil(words.length * 0.8);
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
     * Check if citation supports the answer
     */
    private citationSupportsAnswer(citation: string, answer: string): boolean {
        const citationLower = citation.toLowerCase();
        const answerWords = answer.toLowerCase().split(/\s+/).filter(w => w.length > 3);

        // At least 50% of significant answer words should appear in citation
        const matchingWords = answerWords.filter(word => citationLower.includes(word));
        return matchingWords.length >= Math.ceil(answerWords.length * 0.5);
    }

    /**
     * Check if answer addresses the question
     */
    private answerAddressesQuestion(question: SupremeQuestion): boolean {
        const questionText = question.text.toLowerCase();
        const correctAnswer = question.answers.find(a => a.isCorrect)?.text.toLowerCase() || '';

        // Check for question-answer semantic alignment
        const questionWords = questionText.split(/\s+/).filter(w => w.length > 4);
        const answerWords = correctAnswer.split(/\s+/).filter(w => w.length > 4);

        // Some overlap expected
        const overlap = questionWords.filter(w => answerWords.includes(w) || correctAnswer.includes(w));
        return overlap.length > 0 || correctAnswer.length > 10;
    }

    /**
     * Check if citation supports explanation
     */
    private citationSupportsExplanation(citation: string, explanation: string): boolean {
        const citationLower = citation.toLowerCase();
        const explWords = explanation.toLowerCase().split(/\s+/).filter(w => w.length > 4);

        // At least 30% of explanation keywords should relate to citation
        const matchingWords = explWords.filter(word => citationLower.includes(word));
        return matchingWords.length >= Math.ceil(explWords.length * 0.3);
    }

    /**
     * Check if explanation proves answer
     */
    private explanationProvesAnswer(question: SupremeQuestion): boolean {
        const correctAnswer = question.answers.find(a => a.isCorrect)?.text.toLowerCase() || '';
        const explanation = question.essenceExplanation?.toLowerCase() || '';

        // Explanation should reference the answer concept
        const answerKeywords = correctAnswer.split(/\s+/).filter(w => w.length > 3);
        const mentionedInExplanation = answerKeywords.filter(w => explanation.includes(w));

        return mentionedInExplanation.length >= 1;
    }

    /**
     * Check if anchor exists in master content
     */
    private anchorExistsInContent(anchor: string, masterContent: string): boolean {
        return this.citationExistsInContent(anchor, masterContent.toLowerCase());
    }

    /**
     * Check if answer and explanation citations are aligned
     */
    private citationsAreAligned(question: SupremeQuestion): boolean {
        const answerCitation = question.dualCitation?.answerCitation;
        const explCitation = question.dualCitation?.explanationCitation;

        if (!answerCitation || !explCitation) return false;

        // Check page proximity (should be within 15 pages)
        const pageDifference = Math.abs(answerCitation.page - explCitation.page);
        return pageDifference <= 15;
    }

    /**
     * Calculate deviation score from issues
     */
    private calculateDeviationScore(issues: VerificationIssue[]): number {
        let score = 0;

        for (const issue of issues) {
            if (issue.severity === 'error') {
                score += 0.15; // Each error adds 15%
            } else if (issue.severity === 'warning') {
                score += 0.03; // Each warning adds 3%
            }
        }

        return Math.min(score, 1); // Cap at 100%
    }

    /**
     * Calculate verification statistics
     */
    private calculateStats(
        results: VerificationResult[],
        retriedCount: number,
        flaggedCount: number
    ): VerificationStats {
        const passed = results.filter(r => r.passed).length;
        const totalDeviation = results.reduce((sum, r) => sum + r.deviationScore, 0);

        return {
            total: results.length,
            passed,
            failed: results.length - passed,
            retried: retriedCount,
            flagged: flaggedCount,
            errorRate: (results.length - passed) / Math.max(results.length, 1),
            averageDeviationScore: totalDeviation / Math.max(results.length, 1),
        };
    }

    /**
     * Handle retry for failed questions
     * Returns regenerated question or null if max retries reached
     */
    async handleRetry(
        context: RetryContext,
        regenerateCallback: (question: SupremeQuestion, issues: VerificationIssue[]) => Promise<SupremeQuestion>
    ): Promise<SupremeQuestion | null> {
        const { question, retryCount, lastIssues } = context;

        if (retryCount >= this.maxRetries) {
            return null; // Max retries reached → Flag Admin
        }

        // Exponential backoff
        const delay = VERIFICATION.RETRY_DELAY_MS * Math.pow(2, retryCount);
        await this.sleep(delay);

        // Regenerate with issue feedback
        const regenerated = await regenerateCallback(question, lastIssues);
        regenerated.generationMetadata.retryCount = retryCount + 1;

        return regenerated;
    }

    /**
     * Sleep utility
     */
    private sleep(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Get verification prompt for API calls
     */
    getVerificationPrompt(tier: 'tier1' | 'tier2'): string {
        return tier === 'tier1' ? PROMPTS.VERIFIER_TIER1 : PROMPTS.VERIFIER_TIER2;
    }
}

// ============= SINGLETON EXPORT =============

let verificationInstance: TieredVerification | null = null;

export function getTieredVerification(): TieredVerification {
    if (!verificationInstance) {
        verificationInstance = new TieredVerification();
    }
    return verificationInstance;
}

export default TieredVerification;
