import { geography } from '../../config/geography';
export const CACHE_TTL_MS = geography.cacheHours * 60 * 60 * 1000;
type Entry<T> = {
    value: T;
    expiresAt: number;
    weight: number;
};
// Bounded process-local TTL cache. Concurrent identical misses share one load.
export class QueryCache<T> {
    private entries = new Map<string, Entry<T>>();
    private pending = new Map<string, Promise<Entry<T>>>();
    constructor(private maxEntries = 8, private maxWeight = 3000000, private ttl = CACHE_TTL_MS, private now = Date.now) { }
    async get(key: string, load: () => Promise<T>, weigh: (value: T) => number = () => 1) {
        const now = this.now();
        for (const [k, entry] of this.entries)
            if (entry.expiresAt <= now)
                this.entries.delete(k);
        const cached = this.entries.get(key);
        if (cached) {
            this.entries.delete(key);
            this.entries.set(key, cached);
            return { ...cached, cache: 'HIT' as const };
        }
        const inFlight = this.pending.get(key);
        if (inFlight)
            return { ...await inFlight, cache: 'SHARED' as const };
        const promise = (async () => {
            const value = await load(); // failures never enter the cache
            const entry = { value, expiresAt: this.now() + this.ttl, weight: weigh(value) };
            if (entry.weight <= this.maxWeight) {
                this.entries.set(key, entry);
                let total = [...this.entries.values()].reduce((sum, item) => sum + item.weight, 0);
                while (this.entries.size > this.maxEntries || total > this.maxWeight) {
                    const oldest = this.entries.keys().next().value;
                    if (oldest === undefined)
                        break;
                    total -= this.entries.get(oldest)!.weight;
                    this.entries.delete(oldest);
                }
            }
            return entry;
        })();
        this.pending.set(key, promise);
        try {
            return { ...await promise, cache: 'MISS' as const };
        }
        finally {
            this.pending.delete(key);
        }
    }
}
