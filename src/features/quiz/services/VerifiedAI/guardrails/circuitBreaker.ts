/**
 * Circuit Breaker for Supreme AI Generation
 * Auto-pause when error rate exceeds threshold
 */

import { VERIFICATION } from '../config';
import { CircuitState, CircuitStats } from '../types';

// ============= TYPES =============

interface CircuitBreakerConfig {
    errorThreshold: number; // Percentage (0-1)
    windowMs: number; // Time window for error calculation
    cooldownMs: number; // Time to wait before trying again
    halfOpenRequests: number; // Number of requests to allow in half-open state
}

// ============= CIRCUIT BREAKER CLASS =============

export class CircuitBreaker {
    private state: CircuitState = 'CLOSED';
    private config: CircuitBreakerConfig;
    private successCount = 0;
    private failureCount = 0;
    private halfOpenSuccessCount = 0;
    private lastFailure?: Date;
    private lastStateChange: Date = new Date();
    private windowStart: Date = new Date();

    constructor(config: Partial<CircuitBreakerConfig> = {}) {
        this.config = {
            errorThreshold: config.errorThreshold ?? VERIFICATION.ERROR_THRESHOLD,
            windowMs: config.windowMs ?? VERIFICATION.WINDOW_MS,
            cooldownMs: config.cooldownMs ?? VERIFICATION.COOLDOWN_MS,
            halfOpenRequests: config.halfOpenRequests ?? 3,
        };
    }

    /**
     * Execute a function with circuit breaker protection
     */
    async execute<T>(fn: () => Promise<T>): Promise<T> {
        // Check if circuit should be open
        this.checkAndUpdateState();

        if (this.state === 'OPEN') {
            throw new Error('Circuit breaker is OPEN. Service temporarily unavailable.');
        }

        try {
            const result = await fn();
            this.recordSuccess();
            return result;
        } catch (error) {
            this.recordFailure();
            throw error;
        }
    }

    /**
     * Record successful execution
     */
    private recordSuccess(): void {
        this.successCount++;

        if (this.state === 'HALF_OPEN') {
            this.halfOpenSuccessCount++;

            // If enough successes in half-open, close the circuit
            if (this.halfOpenSuccessCount >= this.config.halfOpenRequests) {
                this.transitionTo('CLOSED');
            }
        }
    }

    /**
     * Record failed execution
     */
    private recordFailure(): void {
        this.failureCount++;
        this.lastFailure = new Date();

        // Check if we should open the circuit
        const errorRate = this.calculateErrorRate();

        if (errorRate >= this.config.errorThreshold) {
            this.transitionTo('OPEN');
        }

        // In half-open state, any failure opens the circuit again
        if (this.state === 'HALF_OPEN') {
            this.transitionTo('OPEN');
        }
    }

    /**
     * Check and update circuit state
     */
    private checkAndUpdateState(): void {
        // Reset counts if window has passed
        if (Date.now() - this.windowStart.getTime() > this.config.windowMs) {
            this.resetCounts();
        }

        // Check if we should transition from OPEN to HALF_OPEN
        if (this.state === 'OPEN') {
            const timeSinceLastFailure = this.lastFailure
                ? Date.now() - this.lastFailure.getTime()
                : Infinity;

            if (timeSinceLastFailure >= this.config.cooldownMs) {
                this.transitionTo('HALF_OPEN');
            }
        }
    }

    /**
     * Transition to a new state
     */
    private transitionTo(newState: CircuitState): void {
        if (this.state !== newState) {
            console.log(`Circuit breaker: ${this.state} -> ${newState}`);
            this.state = newState;
            this.lastStateChange = new Date();

            if (newState === 'HALF_OPEN') {
                this.halfOpenSuccessCount = 0;
            }

            if (newState === 'CLOSED') {
                this.resetCounts();
            }
        }
    }

    /**
     * Calculate current error rate
     */
    private calculateErrorRate(): number {
        const total = this.successCount + this.failureCount;
        if (total === 0) return 0;
        return this.failureCount / total;
    }

    /**
     * Reset counters
     */
    private resetCounts(): void {
        this.successCount = 0;
        this.failureCount = 0;
        this.windowStart = new Date();
    }

    /**
     * Get current stats
     */
    getStats(): CircuitStats {
        return {
            state: this.state,
            successCount: this.successCount,
            failureCount: this.failureCount,
            lastFailure: this.lastFailure,
            lastStateChange: this.lastStateChange,
            errorRate: this.calculateErrorRate(),
        };
    }

    /**
     * Check if circuit is open
     */
    isOpen(): boolean {
        this.checkAndUpdateState();
        return this.state === 'OPEN';
    }

    /**
     * Check if circuit is closed
     */
    isClosed(): boolean {
        return this.state === 'CLOSED';
    }

    /**
     * Force close the circuit (for testing/recovery)
     */
    forceClose(): void {
        this.transitionTo('CLOSED');
    }

    /**
     * Force open the circuit (for maintenance)
     */
    forceOpen(): void {
        this.transitionTo('OPEN');
    }
}

// ============= SINGLETON EXPORT =============

let circuitBreakerInstance: CircuitBreaker | null = null;

export function getCircuitBreaker(config?: Partial<CircuitBreakerConfig>): CircuitBreaker {
    if (!circuitBreakerInstance) {
        circuitBreakerInstance = new CircuitBreaker(config);
    }
    return circuitBreakerInstance;
}

export default CircuitBreaker;
