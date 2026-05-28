/**
 * Fallback Service for Supreme AI Generation
 * Returns pre-audited Safe-Set questions when AI fails
 */

import { FallbackResult, SafeSetQuestion, DifficultyLevel } from '../types';
import { SAFE_SET_PATH } from '../config';

// ============= SAFE-SET QUESTIONS (EMBEDDED) =============
// These are pre-audited questions for fallback scenarios
// In production, load from Firebase Storage or JSON file

const EMBEDDED_SAFE_SET: SafeSetQuestion[] = [
    // General Knowledge - Easy
    {
        id: 'safe_001',
        category: 'general',
        difficulty: 'easy',
        isGeneric: true,
        question: {
            id: 'safe_001',
            text: 'Đâu là thủ đô của Việt Nam?',
            type: 'multiple',
            answers: [
                { id: 'a1', text: 'Hà Nội', isCorrect: true },
                { id: 'a2', text: 'Hồ Chí Minh', isCorrect: false },
                { id: 'a3', text: 'Đà Nẵng', isCorrect: false },
                { id: 'a4', text: 'Huế', isCorrect: false },
            ],
            points: 10,
            explanation: 'Hà Nội là thủ đô của nước Cộng hòa Xã hội Chủ nghĩa Việt Nam.',
        },
    },
    {
        id: 'safe_002',
        category: 'general',
        difficulty: 'easy',
        isGeneric: true,
        question: {
            id: 'safe_002',
            text: '1 + 1 = ?',
            type: 'multiple',
            answers: [
                { id: 'a1', text: '2', isCorrect: true },
                { id: 'a2', text: '11', isCorrect: false },
                { id: 'a3', text: '3', isCorrect: false },
                { id: 'a4', text: '0', isCorrect: false },
            ],
            points: 10,
            explanation: 'Phép cộng cơ bản trong toán học.',
        },
    },
    // Science - Medium
    {
        id: 'safe_003',
        category: 'science',
        difficulty: 'medium',
        isGeneric: true,
        question: {
            id: 'safe_003',
            text: 'Nước sôi ở nhiệt độ bao nhiêu độ C (ở áp suất tiêu chuẩn)?',
            type: 'multiple',
            answers: [
                { id: 'a1', text: '100°C', isCorrect: true },
                { id: 'a2', text: '90°C', isCorrect: false },
                { id: 'a3', text: '110°C', isCorrect: false },
                { id: 'a4', text: '80°C', isCorrect: false },
            ],
            points: 10,
            explanation: 'Ở áp suất 1 atm (101.325 kPa), nước sôi ở 100°C.',
        },
    },
    {
        id: 'safe_004',
        category: 'science',
        difficulty: 'medium',
        isGeneric: true,
        question: {
            id: 'safe_004',
            text: 'Trái Đất quay quanh Mặt Trời mất bao lâu?',
            type: 'multiple',
            answers: [
                { id: 'a1', text: '365 ngày (1 năm)', isCorrect: true },
                { id: 'a2', text: '30 ngày', isCorrect: false },
                { id: 'a3', text: '24 giờ', isCorrect: false },
                { id: 'a4', text: '12 tháng âm lịch', isCorrect: false },
            ],
            points: 10,
            explanation: 'Trái Đất hoàn thành một vòng quay quanh Mặt Trời trong khoảng 365.25 ngày.',
        },
    },
    // True/False - Easy
    {
        id: 'safe_005',
        category: 'general',
        difficulty: 'easy',
        isGeneric: true,
        question: {
            id: 'safe_005',
            text: 'Mặt Trời mọc ở hướng Đông.',
            type: 'boolean',
            answers: [
                { id: 'a1', text: 'Đúng', isCorrect: true },
                { id: 'a2', text: 'Sai', isCorrect: false },
            ],
            points: 10,
            explanation: 'Do Trái Đất quay từ Tây sang Đông, Mặt Trời mọc ở phía Đông.',
        },
    },
    // Technology - Medium
    {
        id: 'safe_006',
        category: 'technology',
        difficulty: 'medium',
        isGeneric: true,
        question: {
            id: 'safe_006',
            text: 'HTML là viết tắt của?',
            type: 'multiple',
            answers: [
                { id: 'a1', text: 'HyperText Markup Language', isCorrect: true },
                { id: 'a2', text: 'High Tech Modern Language', isCorrect: false },
                { id: 'a3', text: 'Home Tool Markup Language', isCorrect: false },
                { id: 'a4', text: 'Hyperlink Text Machine Language', isCorrect: false },
            ],
            points: 10,
            explanation: 'HTML (HyperText Markup Language) là ngôn ngữ đánh dấu để tạo trang web.',
        },
    },
    // Hard
    {
        id: 'safe_007',
        category: 'science',
        difficulty: 'hard',
        isGeneric: true,
        question: {
            id: 'safe_007',
            text: 'Công thức hóa học của axit sulfuric là gì?',
            type: 'multiple',
            answers: [
                { id: 'a1', text: 'H₂SO₄', isCorrect: true },
                { id: 'a2', text: 'HCl', isCorrect: false },
                { id: 'a3', text: 'H₂O', isCorrect: false },
                { id: 'a4', text: 'NaCl', isCorrect: false },
            ],
            points: 10,
            explanation: 'Axit sulfuric (H₂SO₄) là một axit vô cơ mạnh, được sử dụng rộng rãi trong công nghiệp.',
        },
    },
    {
        id: 'safe_008',
        category: 'technology',
        difficulty: 'hard',
        isGeneric: true,
        question: {
            id: 'safe_008',
            text: 'Big O notation O(n log n) thường gặp trong thuật toán sắp xếp nào?',
            type: 'multiple',
            answers: [
                { id: 'a1', text: 'Merge Sort', isCorrect: true },
                { id: 'a2', text: 'Bubble Sort', isCorrect: false },
                { id: 'a3', text: 'Insertion Sort', isCorrect: false },
                { id: 'a4', text: 'Selection Sort', isCorrect: false },
            ],
            points: 10,
            explanation: 'Merge Sort có độ phức tạp O(n log n) trong mọi trường hợp, hiệu quả hơn O(n²) của Bubble Sort.',
        },
    },
];

// ============= FALLBACK SERVICE CLASS =============

export class FallbackService {
    private safeSet: SafeSetQuestion[];
    private externalSafeSetLoaded: boolean = false;

    constructor() {
        this.safeSet = [...EMBEDDED_SAFE_SET];
    }

    /**
     * Load external Safe-Set from Firebase Storage
     */
    async loadExternalSafeSet(): Promise<void> {
        if (this.externalSafeSetLoaded) return;

        try {
            // Try to load from Firebase Storage
            const { getStorage, ref, getDownloadURL } = await import('firebase/storage');
            const storage = getStorage();
            const safeSetRef = ref(storage, SAFE_SET_PATH);

            const url = await getDownloadURL(safeSetRef);
            const response = await fetch(url);
            const externalQuestions: SafeSetQuestion[] = await response.json();

            // Merge with embedded questions
            this.safeSet = [...EMBEDDED_SAFE_SET, ...externalQuestions];
            this.externalSafeSetLoaded = true;

            console.log(`Loaded ${externalQuestions.length} external safe-set questions`);
        } catch (error) {
            console.warn('Could not load external safe-set, using embedded questions:', error);
        }
    }

    /**
     * Get fallback questions based on criteria
     */
    getFallbackQuestions(
        count: number,
        difficulty?: DifficultyLevel,
        category?: string
    ): FallbackResult {
        let filtered = [...this.safeSet];

        // Filter by difficulty
        if (difficulty && difficulty !== 'mixed') {
            filtered = filtered.filter(q => q.difficulty === difficulty);
        }

        // Filter by category
        if (category) {
            filtered = filtered.filter(q =>
                q.category === category || q.isGeneric
            );
        }

        // If not enough questions, include generic ones
        if (filtered.length < count) {
            const generics = this.safeSet.filter(q => q.isGeneric && !filtered.includes(q));
            filtered = [...filtered, ...generics];
        }

        // Shuffle and take requested count
        const shuffled = this.shuffle(filtered);
        const selected = shuffled.slice(0, Math.min(count, shuffled.length));

        return {
            triggered: true,
            reason: 'api_error',
            questions: selected.map(s => s.question),
            message: `Đang sử dụng chế độ dự phòng. Đã trả về ${selected.length} câu hỏi từ bộ Safe-Set.`,
        };
    }

    /**
     * Trigger fallback for specific reason
     */
    triggerFallback(
        reason: FallbackResult['reason'],
        count: number,
        difficulty?: DifficultyLevel
    ): FallbackResult {
        const result = this.getFallbackQuestions(count, difficulty);
        result.reason = reason;

        switch (reason) {
            case 'api_error':
                result.message = `Lỗi API. ${result.message}`;
                break;
            case 'rate_limit':
                result.message = `Vượt quá giới hạn API. ${result.message}`;
                break;
            case 'verification_fail':
                result.message = `Không thể xác thực câu hỏi. ${result.message}`;
                break;
            case 'circuit_open':
                result.message = `Hệ thống tạm dừng để bảo vệ. ${result.message}`;
                break;
        }

        return result;
    }

    /**
     * Add questions to Safe-Set (for approved questions)
     */
    addToSafeSet(questions: SafeSetQuestion[]): void {
        for (const q of questions) {
            // Avoid duplicates
            if (!this.safeSet.find(s => s.id === q.id)) {
                this.safeSet.push(q);
            }
        }
    }

    /**
     * Get Safe-Set statistics
     */
    getStats(): {
        total: number;
        byDifficulty: Record<DifficultyLevel, number>;
        byCategory: Record<string, number>;
        genericCount: number;
    } {
        const byDifficulty: Record<DifficultyLevel, number> = {
            easy: 0,
            medium: 0,
            hard: 0,
            mixed: 0,
        };

        const byCategory: Record<string, number> = {};
        let genericCount = 0;

        for (const q of this.safeSet) {
            byDifficulty[q.difficulty]++;
            byCategory[q.category] = (byCategory[q.category] || 0) + 1;
            if (q.isGeneric) genericCount++;
        }

        return {
            total: this.safeSet.length,
            byDifficulty,
            byCategory,
            genericCount,
        };
    }

    /**
     * Fisher-Yates shuffle
     */
    private shuffle<T>(array: T[]): T[] {
        const shuffled = [...array];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        return shuffled;
    }
}

// ============= SINGLETON EXPORT =============

let fallbackServiceInstance: FallbackService | null = null;

export function getFallbackService(): FallbackService {
    if (!fallbackServiceInstance) {
        fallbackServiceInstance = new FallbackService();
    }
    return fallbackServiceInstance;
}

export default FallbackService;
