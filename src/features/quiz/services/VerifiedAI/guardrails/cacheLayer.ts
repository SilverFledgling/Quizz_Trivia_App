/**
 * Cache Layer for Supreme AI Generation
 * Redis/LocalStorage hybrid caching system
 */

import { SupremeQuestion, CacheEntry } from '../types';
import { CACHE_SETTINGS } from '../config';

// ============= CACHE INTERFACE =============

interface CacheProvider {
    get(key: string): Promise<CacheEntry | null>;
    set(key: string, entry: CacheEntry): Promise<void>;
    delete(key: string): Promise<void>;
    clear(): Promise<void>;
}

// ============= REDIS CACHE (for production) =============

class RedisCache implements CacheProvider {
    private _redisUrl: string;

    constructor(redisUrl: string = process.env.REDIS_URL || '') {
        this._redisUrl = redisUrl;
    }

    /** Get Redis URL for future production use */
    getRedisUrl(): string {
        return this._redisUrl;
    }

    async get(key: string): Promise<CacheEntry | null> {
        try {
            // In browser, call Firebase Function to access Redis
            const { getFunctions, httpsCallable } = await import('firebase/functions');
            const functions = getFunctions();
            const cacheGet = httpsCallable(functions, 'cacheGet');

            const result = await cacheGet({ key });
            const data = result.data as { entry?: CacheEntry };

            return data.entry || null;
        } catch (error) {
            console.error('Redis cache get error:', error);
            return null;
        }
    }

    async set(key: string, entry: CacheEntry): Promise<void> {
        try {
            const { getFunctions, httpsCallable } = await import('firebase/functions');
            const functions = getFunctions();
            const cacheSet = httpsCallable(functions, 'cacheSet');

            await cacheSet({
                key,
                entry,
                ttl: CACHE_SETTINGS.QUESTION_TTL_SECONDS
            });
        } catch (error) {
            console.error('Redis cache set error:', error);
        }
    }

    async delete(key: string): Promise<void> {
        try {
            const { getFunctions, httpsCallable } = await import('firebase/functions');
            const functions = getFunctions();
            const cacheDel = httpsCallable(functions, 'cacheDelete');

            await cacheDel({ key });
        } catch (error) {
            console.error('Redis cache delete error:', error);
        }
    }

    async clear(): Promise<void> {
        try {
            const { getFunctions, httpsCallable } = await import('firebase/functions');
            const functions = getFunctions();
            const cacheClear = httpsCallable(functions, 'cacheClear');

            await cacheClear({});
        } catch (error) {
            console.error('Redis cache clear error:', error);
        }
    }
}

// ============= LOCAL STORAGE CACHE (fallback) =============

class LocalStorageCache implements CacheProvider {
    private storageKey: string;
    private maxEntries: number;

    constructor() {
        this.storageKey = CACHE_SETTINGS.LOCAL_STORAGE_KEY;
        this.maxEntries = CACHE_SETTINGS.MAX_LOCAL_ENTRIES;
    }

    private getStore(): Record<string, CacheEntry> {
        try {
            const stored = localStorage.getItem(this.storageKey);
            return stored ? JSON.parse(stored) : {};
        } catch {
            return {};
        }
    }

    private setStore(store: Record<string, CacheEntry>): void {
        try {
            localStorage.setItem(this.storageKey, JSON.stringify(store));
        } catch (error) {
            console.error('LocalStorage set error:', error);
        }
    }

    async get(key: string): Promise<CacheEntry | null> {
        const store = this.getStore();
        const entry = store[key];

        if (!entry) return null;

        // Check expiration
        if (new Date(entry.expiresAt) < new Date()) {
            await this.delete(key);
            return null;
        }

        // Update hit count
        entry.hitCount++;
        store[key] = entry;
        this.setStore(store);

        return entry;
    }

    async set(key: string, entry: CacheEntry): Promise<void> {
        const store = this.getStore();

        // Evict oldest entries if at capacity
        const entries = Object.entries(store);
        if (entries.length >= this.maxEntries) {
            // Sort by createdAt, remove oldest
            entries.sort((a, b) =>
                new Date(a[1].createdAt).getTime() - new Date(b[1].createdAt).getTime()
            );

            const toRemove = entries.slice(0, entries.length - this.maxEntries + 1);
            for (const [k] of toRemove) {
                delete store[k];
            }
        }

        store[key] = entry;
        this.setStore(store);
    }

    async delete(key: string): Promise<void> {
        const store = this.getStore();
        delete store[key];
        this.setStore(store);
    }

    async clear(): Promise<void> {
        localStorage.removeItem(this.storageKey);
    }
}

// ============= CACHE LAYER (Hybrid) =============

export class CacheLayer {
    private redisCache: RedisCache;
    private localCache: LocalStorageCache;
    private useRedis: boolean;

    constructor(redisUrl?: string) {
        this.redisCache = new RedisCache(redisUrl);
        this.localCache = new LocalStorageCache();
        this.useRedis = !!redisUrl || !!process.env.REDIS_URL;
    }

    /**
     * Generate cache key from content and config
     */
    generateKey(content: string, config: Record<string, unknown>): string {
        const data = JSON.stringify({ content: content.slice(0, 1000), config });
        return this.hashString(data);
    }

    /**
     * Get cached questions
     */
    async get(key: string): Promise<SupremeQuestion[] | null> {
        // Try Redis first
        if (this.useRedis) {
            const redisEntry = await this.redisCache.get(key);
            if (redisEntry) {
                return redisEntry.questions;
            }
        }

        // Fallback to local cache
        const localEntry = await this.localCache.get(key);
        if (localEntry) {
            return localEntry.questions;
        }

        return null;
    }

    /**
     * Cache questions
     */
    async set(key: string, questions: SupremeQuestion[]): Promise<void> {
        const entry: CacheEntry = {
            key,
            questions,
            createdAt: new Date(),
            expiresAt: new Date(Date.now() + CACHE_SETTINGS.QUESTION_TTL_SECONDS * 1000),
            hitCount: 0,
        };

        // Store in both caches
        if (this.useRedis) {
            await this.redisCache.set(key, entry);
        }
        await this.localCache.set(key, entry);
    }

    /**
     * Delete cached entry
     */
    async delete(key: string): Promise<void> {
        if (this.useRedis) {
            await this.redisCache.delete(key);
        }
        await this.localCache.delete(key);
    }

    /**
     * Clear all cache
     */
    async clear(): Promise<void> {
        if (this.useRedis) {
            await this.redisCache.clear();
        }
        await this.localCache.clear();
    }

    /**
     * Simple hash function
     */
    private hashString(str: string): string {
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            const char = str.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash;
        }
        return 'cache_' + Math.abs(hash).toString(16);
    }
}

// ============= SINGLETON EXPORT =============

let cacheLayerInstance: CacheLayer | null = null;

export function getCacheLayer(redisUrl?: string): CacheLayer {
    if (!cacheLayerInstance) {
        cacheLayerInstance = new CacheLayer(redisUrl);
    }
    return cacheLayerInstance;
}

export default CacheLayer;
