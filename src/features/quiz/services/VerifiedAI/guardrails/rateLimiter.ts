/**
 * Rate Limiter for Supreme AI Generation
 * Using p-limit for concurrency control
 */

import pLimit, { LimitFunction } from 'p-limit';
import { BATCH_SETTINGS, VERIFICATION } from '../config';

// ============= TYPES =============

interface RateLimitStats {
    pending: number;
    activeCount: number;
    totalProcessed: number;
    totalFailed: number;
    averageWaitTime: number;
}

interface QueuedTask<T> {
    id: string;
    fn: () => Promise<T>;
    priority: number;
    addedAt: Date;
    startedAt?: Date;
    completedAt?: Date;
}

// ============= RATE LIMITER CLASS =============

export class RateLimiter {
    private limiter: LimitFunction;
    private maxConcurrent: number;
    private stats: RateLimitStats;
    private queue: QueuedTask<unknown>[];

    constructor(maxConcurrent: number = BATCH_SETTINGS.MAX_CONCURRENT) {
        this.maxConcurrent = maxConcurrent;
        this.limiter = pLimit(maxConcurrent);
        this.queue = [];
        this.stats = {
            pending: 0,
            activeCount: 0,
            totalProcessed: 0,
            totalFailed: 0,
            averageWaitTime: 0,
        };
    }

    /**
     * Execute a function with rate limiting
     */
    async execute<T>(fn: () => Promise<T>, priority: number = 0): Promise<T> {
        const taskId = `task_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        const task: QueuedTask<T> = {
            id: taskId,
            fn,
            priority,
            addedAt: new Date(),
        };

        this.queue.push(task as QueuedTask<unknown>);
        this.stats.pending++;

        try {
            const result = await this.limiter(async () => {
                task.startedAt = new Date();
                this.stats.activeCount++;
                this.stats.pending--;

                try {
                    const result = await fn();
                    task.completedAt = new Date();
                    this.stats.totalProcessed++;
                    this.updateAverageWaitTime(task);
                    return result;
                } catch (error) {
                    this.stats.totalFailed++;
                    throw error;
                } finally {
                    this.stats.activeCount--;
                    this.removeFromQueue(taskId);
                }
            });

            return result;
        } catch (error) {
            this.removeFromQueue(taskId);
            throw error;
        }
    }

    /**
     * Execute multiple functions with rate limiting
     */
    async executeAll<T>(fns: (() => Promise<T>)[]): Promise<T[]> {
        return Promise.all(fns.map(fn => this.execute(fn)));
    }

    /**
     * Execute with priority (lower number = higher priority)
     */
    async executeWithPriority<T>(
        fn: () => Promise<T>,
        priority: number
    ): Promise<T> {
        // Sort queue by priority before executing
        this.sortQueueByPriority();
        return this.execute(fn, priority);
    }

    /**
     * Sort queue by priority
     */
    private sortQueueByPriority(): void {
        this.queue.sort((a, b) => a.priority - b.priority);
    }

    /**
     * Remove task from queue
     */
    private removeFromQueue(taskId: string): void {
        const index = this.queue.findIndex(t => t.id === taskId);
        if (index !== -1) {
            this.queue.splice(index, 1);
        }
    }

    /**
     * Update average wait time
     */
    private updateAverageWaitTime(task: QueuedTask<unknown>): void {
        if (!task.startedAt) return;

        const waitTime = task.startedAt.getTime() - task.addedAt.getTime();
        const totalTasks = this.stats.totalProcessed + this.stats.totalFailed;

        this.stats.averageWaitTime =
            (this.stats.averageWaitTime * (totalTasks - 1) + waitTime) / totalTasks;
    }

    /**
     * Get current statistics
     */
    getStats(): RateLimitStats {
        return { ...this.stats };
    }

    /**
     * Get queue length
     */
    getQueueLength(): number {
        return this.queue.length;
    }

    /**
     * Check if at capacity
     */
    isAtCapacity(): boolean {
        return this.stats.activeCount >= this.maxConcurrent;
    }

    /**
     * Clear pending queue
     */
    clearPending(): void {
        this.queue = this.queue.filter(t => t.startedAt !== undefined);
        this.stats.pending = 0;
    }

    /**
     * Update concurrency limit
     */
    updateConcurrency(newLimit: number): void {
        this.maxConcurrent = newLimit;
        this.limiter = pLimit(newLimit);
    }
}

// ============= EXPONENTIAL BACKOFF =============

export class ExponentialBackoff {
    private baseDelay: number;
    private maxRetries: number;
    private maxDelay: number;

    constructor(
        baseDelay: number = VERIFICATION.RETRY_DELAY_MS,
        maxRetries: number = VERIFICATION.MAX_RETRIES,
        maxDelay: number = 30000
    ) {
        this.baseDelay = baseDelay;
        this.maxRetries = maxRetries;
        this.maxDelay = maxDelay;
    }

    /**
     * Execute with exponential backoff retry
     */
    async execute<T>(
        fn: () => Promise<T>,
        onRetry?: (error: Error, attempt: number, delay: number) => void
    ): Promise<T> {
        let lastError: Error | null = null;

        for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
            try {
                return await fn();
            } catch (error) {
                lastError = error instanceof Error ? error : new Error(String(error));

                if (attempt >= this.maxRetries) {
                    break;
                }

                // Check if error is retryable
                if (!this.isRetryable(lastError)) {
                    throw lastError;
                }

                // Calculate delay with jitter
                const delay = this.calculateDelay(attempt);

                if (onRetry) {
                    onRetry(lastError, attempt + 1, delay);
                }

                await this.sleep(delay);
            }
        }

        throw lastError;
    }

    /**
     * Calculate delay with exponential backoff and jitter
     */
    private calculateDelay(attempt: number): number {
        const exponentialDelay = this.baseDelay * Math.pow(2, attempt);
        const jitter = Math.random() * 0.3 * exponentialDelay; // ±30% jitter
        const delay = exponentialDelay + jitter;

        return Math.min(delay, this.maxDelay);
    }

    /**
     * Check if error is retryable
     */
    private isRetryable(error: Error): boolean {
        const message = error.message.toLowerCase();

        // Retry on rate limit errors
        if (message.includes('429') || message.includes('rate limit')) {
            return true;
        }

        // Retry on temporary errors
        if (message.includes('503') || message.includes('timeout')) {
            return true;
        }

        // Retry on network errors
        if (message.includes('network') || message.includes('connection')) {
            return true;
        }

        return false;
    }

    /**
     * Sleep utility
     */
    private sleep(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

// ============= SINGLETON EXPORTS =============

let rateLimiterInstance: RateLimiter | null = null;
let backoffInstance: ExponentialBackoff | null = null;

export function getRateLimiter(maxConcurrent?: number): RateLimiter {
    if (!rateLimiterInstance) {
        rateLimiterInstance = new RateLimiter(maxConcurrent);
    }
    return rateLimiterInstance;
}

export function getExponentialBackoff(): ExponentialBackoff {
    if (!backoffInstance) {
        backoffInstance = new ExponentialBackoff();
    }
    return backoffInstance;
}

export default RateLimiter;
