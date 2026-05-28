// Firebase AI Service using Google Generative AI (Gemini)
// Service để tạo câu hỏi tự động bằng AI

import { Question } from '../types';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getAuth } from 'firebase/auth';

export interface FirebaseAIConfig {
  model?: 'gemini-2.0-flash-001' | 'gemini-3-flash-preview' | 'gemini-3-pro-preview';
  temperature?: number;
  maxTokens?: number;
}

export interface QuestionGenerationOptions {
  content: string;
  customPrompt?: string;
  numQuestions?: number;
  difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
  language?: 'vi' | 'en';
  questionTypes?: ('multiple' | 'true-false' | 'fill-in-blank')[];
}

/**
 * Firebase AI Service using Google Generative AI (Gemini)
 */
export class FirebaseAIService {
  private static functions = getFunctions();

  static async generateQuestions(
    config: FirebaseAIConfig = {},
    options: QuestionGenerationOptions
  ): Promise<Question[]> {
    const {
      content,
      customPrompt,
      numQuestions = 5,
      difficulty = 'mixed',
      language = 'vi'
    } = options;

    // Kiểm tra xác thực
    const auth = getAuth();
    if (!auth.currentUser) {
      throw new Error('Vui lòng đăng nhập để sử dụng tính năng AI');
    }

    try {
      // Tạo system prompt
      const systemPrompt = customPrompt || this.getDefaultPrompt(numQuestions, difficulty, language);

      console.log('[FirebaseAIService] Starting generateQuestions:', {
        numQuestions,
        difficulty,
        contentLength: content.length,
        model: config.model || 'gemini-2.0-flash-001'
      });

      // Gọi Firebase Function
      const generateQuestions = httpsCallable(this.functions, 'generateQuestions');

      console.log('[FirebaseAIService] Calling Cloud Function...');

      const result = await generateQuestions({
        prompt: systemPrompt,
        content: content,
        config: {
          model: config.model || 'gemini-2.0-flash-001',
          temperature: config.temperature || 0.7,
          maxTokens: config.maxTokens || 8192
        }
      });

      console.log('[FirebaseAIService] Cloud Function response received:', {
        hasData: !!result.data,
        dataKeys: result.data ? Object.keys(result.data as object) : []
      });

      const data = result.data as any;

      if (!data.success) {
        console.error('[FirebaseAIService] Cloud Function returned success=false:', data);
        throw new Error(data.error || 'AI generation failed');
      }

      console.log('[FirebaseAIService] Parsing questions, count:', data.questions?.length);

      const parsedQuestions = this.parseQuestionsFromResponse(data.questions);

      console.log('[FirebaseAIService] Parsed questions count:', parsedQuestions.length);

      return parsedQuestions;
    } catch (error) {
      console.error('[FirebaseAIService] Error:', {
        name: error instanceof Error ? error.name : 'Unknown',
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined
      });
      throw new Error(`Không thể tạo câu hỏi: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Tạo prompt mặc định cho việc generate câu hỏi
   */
  private static getDefaultPrompt(numQuestions: number, difficulty: string, language: string): string {
    const lang = language === 'vi' ? 'tiếng Việt' : 'English';

    return `
Bạn là một chuyên gia tạo câu hỏi trắc nghiệm chất lượng cao.

⚠️ QUAN TRỌNG: Tạo CHÍNH XÁC ${numQuestions} câu hỏi, KHÔNG HƠN, KHÔNG KÉM.

Yêu cầu:
- Mỗi câu hỏi có 4 đáp án (A, B, C, D)
- Chỉ có 1 đáp án đúng
- Câu hỏi phải liên quan trực tiếp đến nội dung
- Độ khó: ${difficulty}
- BẮT BUỘC có giải thích (explanation) cho mỗi câu hỏi
- Ngôn ngữ: ${lang}

Trả về định dạng JSON:
{
  "questions": [
    {
      "text": "Câu hỏi ở đây",
      "answers": [
        {"text": "Đáp án A", "isCorrect": true},
        {"text": "Đáp án B", "isCorrect": false},
        {"text": "Đáp án C", "isCorrect": false},
        {"text": "Đáp án D", "isCorrect": false}
      ],
      "explanation": "Giải thích tại sao đáp án đúng là đúng"
    }
  ]
}

⚠️ NHẮC LẠI: Chỉ trả về CHÍNH XÁC ${numQuestions} câu hỏi trong JSON.
`;
  }

  /**
   * Parse questions từ Firebase Function response
   */
  private static parseQuestionsFromResponse(questionsData: any[]): Question[] {
    console.log('[FirebaseAIService] parseQuestionsFromResponse input:', {
      isArray: Array.isArray(questionsData),
      length: questionsData?.length,
      firstItem: questionsData?.[0] ? JSON.stringify(questionsData[0]).substring(0, 200) : null
    });

    try {
      if (!Array.isArray(questionsData)) {
        console.error('[FirebaseAIService] questionsData is not an array:', typeof questionsData);
        return [];
      }

      const questions: Question[] = [];

      for (const questionData of questionsData) {
        const question: Question = {
          id: `q_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          text: questionData.text || '',
          type: 'multiple',
          answers: questionData.answers?.map((answer: any, index: number) => ({
            id: `a_${index + 1}`,
            text: answer.text || '',
            isCorrect: answer.isCorrect === true
          })) || [],
          explanation: questionData.explanation || '',
          points: questionData.points || 10,
          difficulty: questionData.difficulty || 'medium'
        };

        // Validate question
        if (question.text && question.answers.length >= 2) {
          questions.push(question);
        } else {
          console.warn('[FirebaseAIService] Skipped invalid question:', {
            hasText: !!question.text,
            answersCount: question.answers.length
          });
        }
      }

      console.log('[FirebaseAIService] Parsed valid questions:', questions.length);
      return questions;
    } catch (error) {
      console.error('[FirebaseAIService] Error parsing questions:', error);
      throw new Error('Không thể phân tích câu hỏi từ AI');
    }
  }


  /**
   * Kiểm tra availability của Firebase AI
   */
  static async checkAvailability(): Promise<boolean> {
    try {
      const auth = getAuth();
      if (!auth.currentUser) {
        return false;
      }

      // Test với một request đơn giản
      const testGenerate = httpsCallable(this.functions, 'testAI');
      const result = await testGenerate({ test: true });

      return result.data ? true : false;
    } catch (error) {
      console.error('Firebase AI not available:', error);
      return false;
    }
  }
}

export default FirebaseAIService;
