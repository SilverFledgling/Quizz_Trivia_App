/**
 * VerifiedAI Generation - Configuration
 * Production-Ready Settings for The VerifiedAI Knowledge Generation Ecosystem
 */

import { VerifiedAIConfig, ThinkingLevel } from './types';

// ============= VERTEX AI CONFIGURATION =============

export const VERTEX_CONFIG = {
  PROJECT_ID: 'quizztriviaapp',
  LOCATION: 'us-central1', // Use us-central1 for best model availability
  // Service Account is loaded from environment or functions/service-account.json
} as const;

// ============= MODEL CONFIGURATIONS =============

export const GEMINI_MODELS = {
  // Stage 0: Smart Router - Gemini 3 Flash for speed
  ANALYZER: 'gemini-3-flash-preview',
  ANALYZER_THINKING: 'medium' as ThinkingLevel,

  // Stage 1: Generation - Gemini 3 based on difficulty
  GENERATOR_EASY: 'gemini-3-flash-preview',      // Gemini 3 Flash for speed
  GENERATOR_MEDIUM: 'gemini-3-flash-preview',    // Gemini 3 Flash with more context
  GENERATOR_HARD: 'gemini-3-pro-preview',        // Gemini 3 Pro for deep thinking

  // Stage 2: Verification - Gemini 3
  VERIFIER_TIER1: 'gemini-3-flash-preview',      // Gemini 3 Flash for Easy
  VERIFIER_TIER2: 'gemini-3-pro-preview',        // Gemini 3 Pro for Medium/Hard

  // Stage 3: Judge - Gemini 3 Pro with high thinking
  JUDGE: 'gemini-3-pro-preview',                 // Gemini 3 Pro for judgment
  JUDGE_THINKING: 'high' as ThinkingLevel,
} as const;

// ============= TOKEN BUDGETS =============

export const TOKEN_BUDGETS = {
  // Per question breakdown (varies by difficulty)
  COT_REASONING: {
    easy: 50,      // Fact only - minimal reasoning
    medium: 175,   // Moderate reasoning (~150-200)
    hard: 650,     // Full Deep CoT with [COUNTER]
  },
  JSON_OUTPUT: {
    easy: 600,     // Simpler structure
    medium: 715,   // Standard
    hard: 715,     // Standard with full citations
  },
  BUFFER: 46,        // Safety buffer

  // Calculated totals per batch
  BATCH_TOKENS: {
    easy: 6500,    // 10 * (50 + 600) = ~6500
    medium: 7320,  // 8 * (175 + 715) = ~7120
    hard: 6825,    // 5 * (650 + 715) = ~6825
    mixed: 7000,   // Average for mixed difficulty batches
  },

  // Batch limits
  MAX_OUTPUT_TOKENS: 8192, // Gemini 3.0 Flash/Pro limit
  MASTER_PREFIX_MAX: 240000, // 300 pages

  // Context window narrowing
  FOCAL_POINT_TOKENS: 30000, // Focused context per batch
  OVERLAP_TOKENS: 6000, // 20% overlap
} as const;

// ============= BATCH SETTINGS =============

export const BATCH_SETTINGS = {
  SIZES: {
    easy: 10,   // 10 easy questions per batch (Flash 3 Low)
    medium: 5,  // 5 medium questions per batch (Flash 3 Medium)
    hard: 3,    // 3 hard questions per batch (Flash 3 High/Thinking)
  },

  // Concurrency limits (p-limit)
  MAX_CONCURRENT: 5, // Concurrent API calls

  // Overlap for Zero-Loss
  OVERLAP_PERCENTAGE: 0.20, // 20%

  // Dynamic Batching fallback
  FALLBACK_SPLIT: 2, // Split batch in half if truncated
} as const;

// ============= VERIFICATION THRESHOLDS =============

export const VERIFICATION = {
  DEVIATION_THRESHOLD: 0.05, // 5% max deviation
  MAX_RETRIES: 3,
  RETRY_DELAY_MS: 1000, // Base delay for exponential backoff

  // Circuit breaker
  ERROR_THRESHOLD: 0.10, // 10% error rate
  WINDOW_MS: 5 * 60 * 1000, // 5 minutes
  COOLDOWN_MS: 30 * 1000, // 30 seconds cooldown
} as const;

// ============= CACHE SETTINGS =============

export const CACHE_SETTINGS = {
  // Redis TTL
  DEFAULT_TTL_SECONDS: 24 * 60 * 60, // 24 hours
  QUESTION_TTL_SECONDS: 7 * 24 * 60 * 60, // 7 days

  // Local cache fallback
  LOCAL_STORAGE_KEY: 'verifiedai_cache',
  MAX_LOCAL_ENTRIES: 100,

  // Cache key generation
  HASH_ALGORITHM: 'SHA256',
} as const;

// ============= STREAMING SETTINGS =============

export const STREAMING = {
  ENABLED: true,
  BATCH_EMIT_INTERVAL_MS: 100, // Emit every 100ms
  HEARTBEAT_INTERVAL_MS: 5000, // Keep-alive every 5s
} as const;

// ============= DEFAULT CONFIG =============

export const DEFAULT_VERIFIEDAI_CONFIG: VerifiedAIConfig = {
  // Master Prefix
  masterPrefixUri: undefined,
  maxTokens: TOKEN_BUDGETS.MASTER_PREFIX_MAX,
  overlapPercentage: BATCH_SETTINGS.OVERLAP_PERCENTAGE,

  // Generation
  difficulty: 'mixed',
  numQuestions: 10,
  questionTypes: ['multiple'],
  language: 'vi',

  // Model
  temperature: 0.3, // Low for accuracy
  tokensPerQuestion: Math.round((TOKEN_BUDGETS.BATCH_TOKENS.easy + TOKEN_BUDGETS.BATCH_TOKENS.medium + TOKEN_BUDGETS.BATCH_TOKENS.hard) / 23), // Average tokens per question
  maxOutputTokens: TOKEN_BUDGETS.MAX_OUTPUT_TOKENS,

  // Batch
  batchSizes: BATCH_SETTINGS.SIZES,

  // Verification
  deviationThreshold: VERIFICATION.DEVIATION_THRESHOLD,
  maxRetries: VERIFICATION.MAX_RETRIES,

  // Features
  enableStreaming: STREAMING.ENABLED,
  enableCaching: true,
  enableFallback: true,
};

// ============= PROMPTS =============

export const PROMPTS = {
  // Stage 0: Smart Router
  ANALYZER: `Bạn là AI phân tích tài liệu. Hãy:
1. Quét toàn bộ Master Prefix để lập bản đồ liên kết tri thức
2. Chia tài liệu thành các cụm logic với độ chồng lấn 20%
3. Xác định "Tiêu điểm" (Focal Point) cho từng Batch
4. Đánh giá mật độ tri thức và độ khó của từng cụm

Trả về JSON với format:
{
  "focalPoints": [
    {
      "id": "fp_1",
      "startPage": 1,
      "endPage": 30,
      "topics": ["topic1", "topic2"],
      "difficulty": "easy|medium|hard",
      "knowledgeDensity": 0.8
    }
  ],
  "relationalMap": {
    "fp_1": ["fp_2", "fp_3"]
  }
}`,

  // Stage 1: Deep-Dive CoT Generator
  GENERATOR: (focalContext: string, questionCount: number, difficulty: string, types: string[]) => `
Bạn là chuyên gia tạo câu hỏi với quy trình Zero-Trust. Hãy tạo ${questionCount} câu hỏi loại [${types.join(', ')}] với độ khó ${difficulty}.

## MASTER PREFIX (Tiêu điểm hiện tại):
${focalContext}

## QUY TRÌNH 4 BƯỚC (Dành 650 tokens):

### [FOCUS-FACT EXTRACT]
Trích xuất dữ kiện thô từ dải tiêu điểm. Liệt kê:
- Định nghĩa chính xác
- Con số/thống kê
- Quy trình/bước
- Mối quan hệ giữa các khái niệm

### [VERIFY]
Đối soát chéo với toàn bộ tài liệu:
- Không có mâu thuẫn giữa các phần
- Thông tin nhất quán
- Trích dẫn chính xác

### [REASON]
Xây dựng logic:
- Tạo bẫy (distractors) hợp lý nhưng sai
- Tìm đoạn "Neo" (Anchor) cho giải thích
- Lập luận bản chất, không suy diễn

### [COUNTER]
Phản biện nội bộ:
- "Nếu trích dẫn này bị hiểu sai thì sao?"
- "Có kẽ hở logic nào không?"
- Hiệu chỉnh nếu cần

## OUTPUT JSON (715 tokens):

{
  "questions": [
    {
      "id": "q_xxx",
      "text": "Câu hỏi rõ ràng, không mơ hồ",
      "type": "multiple|boolean|short_answer|checkbox",
      "answers": [
        {"id": "a1", "text": "Đáp án đúng", "isCorrect": true},
        {"id": "a2", "text": "Bẫy 1 (hợp lý nhưng sai)", "isCorrect": false},
        {"id": "a3", "text": "Bẫy 2", "isCorrect": false},
        {"id": "a4", "text": "Bẫy 3", "isCorrect": false}
      ],
      "points": 10,
      "dualCitation": {
        "answerCitation": {"page": X, "line": Y, "text": "Đoạn văn gốc chứng minh đáp án"},
        "explanationCitation": {"page": Z, "line": K, "text": "Đoạn văn gốc chứng minh giải thích"}
      },
      "essenceExplanation": "Giải thích bản chất sâu sắc, gắn với thực tế",
      "evidenceAnchor": "Đoạn văn bản gốc từ tài liệu"
    }
  ]
}

QUAN TRỌNG:
- Chỉ trả về JSON thuần túy
- Mỗi trích dẫn phải TỒN TẠI trong tài liệu
- Không suy diễn, chỉ dùng thông tin có sẵn
- "Không có trong tài liệu = Tôi không biết"
`,

  // Stage 2: Tiered Verification
  VERIFIER_TIER1: `Kiểm tra JSON và tính tồn tại của Trích dẫn:
1. JSON có đúng format?
2. Tất cả citation có tồn tại trong tài liệu?
3. Đáp án đúng có thực sự đúng?

Trả về: {"passed": true/false, "issues": [...], "deviationScore": 0.0-1.0}`,

  VERIFIER_TIER2: `Thực hiện Essence Matching:
1. Logic của giải thích có khớp với Dẫn chứng (Anchor)?
2. Trích dẫn của giải thích có thực sự hỗ trợ cho đáp án?
3. Có suy diễn quá mức không?

Trả về: {"passed": true/false, "issues": [...], "deviationScore": 0.0-1.0}`,

  // Stage 3: VerifiedAI Judge
  JUDGE: `Binary Scorecard - Trả lời Có/Không cho từng tiêu chí:

1. FACT CHECK: Đáp án & Trích dẫn có khớp 100% Master Prefix?
2. LOGIC CHECK: Giải thích có đúng bản chất (không suy diễn) trong giáo trình?
3. EVIDENCE CHECK: Trích dẫn giải thích có thực sự chứng minh được logic giải thích?
4. ALIGNMENT CHECK: Dẫn chứng đáp án và dẫn chứng giải thích có nhất quán?

Trả về:
{
  "factCheck": true/false,
  "logicCheck": true/false,
  "evidenceCheck": true/false,
  "alignmentCheck": true/false,
  "overallPass": true/false,
  "details": "Giải thích ngắn gọn"
}`,
};

// ============= SAFE-SET (Fallback Questions) =============

export const SAFE_SET_PATH = 'data/safe-set-questions.json';
