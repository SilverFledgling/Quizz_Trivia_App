/**
 * Monitoring Dashboard for Supreme AI Generation
 * Real-time tracking of error rates, latency, and costs
 * 
 * Metrics tracked:
 * - Error Rate (target: < 5%)
 * - Latency P50/P95 (target: ~1.8s/question)
 * - Cost per 1000 questions (target: ~$8.50)
 * - Circuit Breaker status
 */

import { DifficultyLevel } from '../types';

// ============= TYPES =============

export interface MetricEntry {
    timestamp: Date;
    value: number;
}

export interface LatencyMetrics {
    p50: number;  // Median latency in ms
    p95: number;  // 95th percentile latency in ms
    avg: number;  // Average latency in ms
    min: number;
    max: number;
}

export interface ErrorRateMetrics {
    currentRate: number;  // Current error rate (0-1)
    windowMs: number;     // Time window for calculation
    totalRequests: number;
    failedRequests: number;
    isAlert: boolean;     // True if > 5%
}

export interface CostMetrics {
    totalCost: number;        // Total USD spent
    costPerQuestion: number;  // Average cost per question
    costPer1000: number;      // Projected cost per 1000 questions
    byDifficulty: Record<DifficultyLevel, number>;
}

export interface DashboardSnapshot {
    timestamp: Date;
    errorRate: ErrorRateMetrics;
    latency: LatencyMetrics;
    cost: CostMetrics;
    throughput: {
        questionsPerMinute: number;
        batchesProcessed: number;
    };
    circuitBreaker: {
        state: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
        lastStateChange: Date;
    };
}

// ============= MONITORING DASHBOARD CLASS =============

export class MonitoringDashboard {
    private latencyHistory: MetricEntry[] = [];
    private errorHistory: MetricEntry[] = [];
    private costHistory: MetricEntry[] = [];
    private requestCount = 0;
    private failedCount = 0;
    private totalQuestionsGenerated = 0;
    private totalCost = 0;
    private costByDifficulty: Record<string, number> = {
        easy: 0,
        medium: 0,
        hard: 0,
        mixed: 0,
    };
    private circuitBreakerState: 'CLOSED' | 'OPEN' | 'HALF_OPEN' = 'CLOSED';
    private lastCircuitChange = new Date();
    private windowMs = 5 * 60 * 1000; // 5 minute window
    private alertThreshold = 0.05; // 5% error rate

    // ============= RECORDING METHODS =============

    /**
     * Record a latency measurement
     */
    recordLatency(latencyMs: number): void {
        this.latencyHistory.push({
            timestamp: new Date(),
            value: latencyMs,
        });
        this.pruneHistory(this.latencyHistory);
    }

    /**
     * Record a request result
     */
    recordRequest(success: boolean): void {
        this.requestCount++;
        if (!success) {
            this.failedCount++;
            this.errorHistory.push({
                timestamp: new Date(),
                value: 1,
            });
        }
        this.pruneHistory(this.errorHistory);
    }

    /**
     * Record question generation cost
     */
    recordCost(cost: number, difficulty: DifficultyLevel, questionCount: number): void {
        this.totalCost += cost;
        this.totalQuestionsGenerated += questionCount;
        this.costByDifficulty[difficulty] = (this.costByDifficulty[difficulty] || 0) + cost;

        this.costHistory.push({
            timestamp: new Date(),
            value: cost,
        });
        this.pruneHistory(this.costHistory);
    }

    /**
     * Update circuit breaker state
     */
    updateCircuitBreaker(state: 'CLOSED' | 'OPEN' | 'HALF_OPEN'): void {
        if (this.circuitBreakerState !== state) {
            this.circuitBreakerState = state;
            this.lastCircuitChange = new Date();
        }
    }

    // ============= CALCULATION METHODS =============

    /**
     * Calculate latency metrics
     */
    getLatencyMetrics(): LatencyMetrics {
        const values = this.getRecentValues(this.latencyHistory);

        if (values.length === 0) {
            return { p50: 0, p95: 0, avg: 0, min: 0, max: 0 };
        }

        const sorted = [...values].sort((a, b) => a - b);
        const p50Index = Math.floor(sorted.length * 0.5);
        const p95Index = Math.floor(sorted.length * 0.95);

        return {
            p50: sorted[p50Index] || 0,
            p95: sorted[p95Index] || sorted[sorted.length - 1] || 0,
            avg: values.reduce((sum, v) => sum + v, 0) / values.length,
            min: sorted[0] || 0,
            max: sorted[sorted.length - 1] || 0,
        };
    }

    /**
     * Calculate error rate metrics
     */
    getErrorRateMetrics(): ErrorRateMetrics {
        const recentErrors = this.getRecentValues(this.errorHistory);
        const windowRequests = this.getWindowRequestCount();

        const currentRate = windowRequests > 0
            ? recentErrors.length / windowRequests
            : 0;

        return {
            currentRate,
            windowMs: this.windowMs,
            totalRequests: this.requestCount,
            failedRequests: this.failedCount,
            isAlert: currentRate > this.alertThreshold,
        };
    }

    /**
     * Calculate cost metrics
     */
    getCostMetrics(): CostMetrics {
        const costPerQuestion = this.totalQuestionsGenerated > 0
            ? this.totalCost / this.totalQuestionsGenerated
            : 0;

        return {
            totalCost: this.totalCost,
            costPerQuestion,
            costPer1000: costPerQuestion * 1000,
            byDifficulty: this.costByDifficulty as Record<DifficultyLevel, number>,
        };
    }

    /**
     * Calculate throughput
     */
    getThroughput(): { questionsPerMinute: number; batchesProcessed: number } {
        const recentLatencies = this.getRecentValues(this.latencyHistory);
        const avgLatencyMs = recentLatencies.length > 0
            ? recentLatencies.reduce((sum, v) => sum + v, 0) / recentLatencies.length
            : 1000;

        return {
            questionsPerMinute: (60 * 1000) / avgLatencyMs,
            batchesProcessed: recentLatencies.length,
        };
    }

    // ============= SNAPSHOT & ALERTS =============

    /**
     * Get current dashboard snapshot
     */
    getSnapshot(): DashboardSnapshot {
        return {
            timestamp: new Date(),
            errorRate: this.getErrorRateMetrics(),
            latency: this.getLatencyMetrics(),
            cost: this.getCostMetrics(),
            throughput: this.getThroughput(),
            circuitBreaker: {
                state: this.circuitBreakerState,
                lastStateChange: this.lastCircuitChange,
            },
        };
    }

    /**
     * Check if any metrics are in alert state
     */
    hasAlerts(): boolean {
        const errorRate = this.getErrorRateMetrics();
        const latency = this.getLatencyMetrics();

        return (
            errorRate.isAlert ||
            latency.p95 > 5000 || // P95 > 5s
            this.circuitBreakerState === 'OPEN'
        );
    }

    /**
     * Get alert messages
     */
    getAlertMessages(): string[] {
        const alerts: string[] = [];
        const errorRate = this.getErrorRateMetrics();
        const latency = this.getLatencyMetrics();

        if (errorRate.isAlert) {
            alerts.push(`⚠️ Error rate ${(errorRate.currentRate * 100).toFixed(1)}% exceeds 5% threshold`);
        }

        if (latency.p95 > 5000) {
            alerts.push(`⚠️ P95 latency ${(latency.p95 / 1000).toFixed(1)}s exceeds 5s target`);
        }

        if (this.circuitBreakerState === 'OPEN') {
            alerts.push(`🔴 Circuit breaker is OPEN - service paused`);
        }

        if (this.circuitBreakerState === 'HALF_OPEN') {
            alerts.push(`🟡 Circuit breaker is HALF_OPEN - testing recovery`);
        }

        return alerts;
    }

    // ============= HELPER METHODS =============

    /**
     * Get recent values within window
     */
    private getRecentValues(history: MetricEntry[]): number[] {
        const cutoff = Date.now() - this.windowMs;
        return history
            .filter(entry => entry.timestamp.getTime() > cutoff)
            .map(entry => entry.value);
    }

    /**
     * Estimate request count in window (approximate)
     */
    private getWindowRequestCount(): number {
        // Approximate based on latency history size
        return Math.max(1, this.latencyHistory.filter(
            entry => entry.timestamp.getTime() > Date.now() - this.windowMs
        ).length);
    }

    /**
     * Prune old entries from history
     */
    private pruneHistory(history: MetricEntry[]): void {
        const maxAge = 30 * 60 * 1000; // 30 minutes
        const cutoff = Date.now() - maxAge;

        while (history.length > 0 && history[0].timestamp.getTime() < cutoff) {
            history.shift();
        }

        // Also limit to max 1000 entries
        while (history.length > 1000) {
            history.shift();
        }
    }

    /**
     * Reset all metrics
     */
    reset(): void {
        this.latencyHistory = [];
        this.errorHistory = [];
        this.costHistory = [];
        this.requestCount = 0;
        this.failedCount = 0;
        this.totalQuestionsGenerated = 0;
        this.totalCost = 0;
        this.costByDifficulty = { easy: 0, medium: 0, hard: 0, mixed: 0 };
    }

    /**
     * Export metrics for logging/analytics
     */
    exportMetrics(): Record<string, unknown> {
        const snapshot = this.getSnapshot();
        return {
            timestamp: snapshot.timestamp.toISOString(),
            errorRate: snapshot.errorRate.currentRate,
            latencyP50: snapshot.latency.p50,
            latencyP95: snapshot.latency.p95,
            costPer1000: snapshot.cost.costPer1000,
            throughputQPM: snapshot.throughput.questionsPerMinute,
            circuitState: snapshot.circuitBreaker.state,
            hasAlerts: this.hasAlerts(),
        };
    }
}

// ============= SINGLETON EXPORT =============

let dashboardInstance: MonitoringDashboard | null = null;

export function getMonitoringDashboard(): MonitoringDashboard {
    if (!dashboardInstance) {
        dashboardInstance = new MonitoringDashboard();
    }
    return dashboardInstance;
}

export default MonitoringDashboard;
