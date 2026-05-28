/**
 * Simple AI Service - VerifiedAI Integration
 * 
 * Thay thế hoàn toàn hệ thống sinh câu hỏi cũ bằng VerifiedAI.
 * Giữ nguyên interface để UI không cần thay đổi.
 */

import { Question } from '../pages/CreateQuizPage/types';
import { generateVerifiedAIQuestions } from './VerifiedAI';
import { VerifiedAIQuestion, DifficultyLevel } from './VerifiedAI/types';
import { getMonitoringDashboard } from './VerifiedAI/guardrails/monitoringDashboard';

export interface SimpleAIConfig {
  numQuestions?: number;
  difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
  language?: 'vi' | 'en';
  questionTypes?: ('multiple' | 'boolean' | 'short_answer')[];
  temperature?: number;
}

export interface SimpleAIResult {
  questions: Question[];
  metadata?: {
    totalGenerated: number;
    fromCache?: number;
    fromFallback?: number;
    averageLatency?: number;
    estimatedCost?: number;
  };
  error?: string;
}

/**
 * Simple AI Service class - Uses VerifiedAI exclusively
 */
export class SimpleAIService {
  /**
   * Generate questions using VerifiedAI Pipeline
   */
  static async generateQuestions(
    content: string,
    config: SimpleAIConfig = {}
  ): Promise<SimpleAIResult> {
    const startTime = Date.now();
    const dashboard = getMonitoringDashboard();

    try {
      // Map config to VerifiedAI config
      const difficulty: DifficultyLevel = config.difficulty || 'medium';
      const numQuestions = config.numQuestions || 5;

      // Call VerifiedAI Pipeline
      const result = await generateVerifiedAIQuestions(content, {
        numQuestions,
        difficulty,
        questionTypes: config.questionTypes?.map(t =>
          t === 'boolean' ? 'boolean' : t === 'short_answer' ? 'short_answer' : 'multiple'
        ) || ['multiple'],
      });

      // Record metrics
      const latency = Date.now() - startTime;
      dashboard.recordLatency(latency);
      dashboard.recordRequest(result.success);

      if (result.success) {
        // Convert VerifiedAIQuestion[] to Question[]
        const questions = this.convertToBaseQuestions(result.questions);

        // Estimate and record cost
        const estimatedCost = result.metadata.estimatedCost ||
          (questions.length * 0.0085); // ~$8.50/1000 questions
        dashboard.recordCost(estimatedCost, difficulty, questions.length);

        return {
          questions,
          metadata: {
            totalGenerated: result.metadata.totalGenerated,
            fromCache: result.metadata.fromCache,
            fromFallback: result.metadata.fromFallback,
            averageLatency: result.metadata.averageLatency,
            estimatedCost,
          },
        };
      } else {
        return {
          questions: [],
          error: result.errors?.join(', ') || 'Generation failed',
        };
      }
    } catch (error) {
      // Record error
      dashboard.recordRequest(false);

      console.error('VerifiedAI Error:', error);
      return {
        questions: [],
        error: error instanceof Error ? error.message : 'Không thể tạo câu hỏi',
      };
    }
  }

  /**
   * Convert VerifiedAIQuestion to base Question format
   * Removes VerifiedAI-specific fields for UI compatibility
   */
  private static convertToBaseQuestions(verifiedAIQuestions: VerifiedAIQuestion[]): Question[] {
    return verifiedAIQuestions.map(sq => {
      // Build explanation with citations
      let explanation = sq.essenceExplanation || sq.explanation || '';
      if (sq.dualCitation?.answerCitation) {
        explanation += `\n\n📖 Nguồn: [Trang ${sq.dualCitation.answerCitation.page || '?'}, Dòng ${sq.dualCitation.answerCitation.line || '?'}]`;
      }

      return {
        id: sq.id,
        text: sq.text,
        type: sq.type,
        answers: sq.answers,
        points: sq.points || 10,
        difficulty: sq.generationMetadata?.tier || 'medium',
        explanation: explanation,
      };
    });
  }

  /**
   * Check if AI service is available
   */
  static async checkConnection(): Promise<boolean> {
    try {
      const dashboard = getMonitoringDashboard();
      const snapshot = dashboard.getSnapshot();
      return snapshot.circuitBreaker.state !== 'OPEN';
    } catch {
      return false;
    }
  }
}

// Export singleton instance for backwards compatibility
export const simpleAIService = SimpleAIService;

export default SimpleAIService;
