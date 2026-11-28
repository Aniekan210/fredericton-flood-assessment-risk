import type { OsmData } from './overpass';

type Options = {
    endpoints: readonly string[];
    userAgent: string;
    timeoutMs: number;
    cooldownMs: number;
};

function retryDelay(value: string | null, now: number, minimum: number): number {
    if (!value) return minimum;
    const seconds = Number(value);
    const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - now;
    return Number.isFinite(delay) ? Math.max(minimum, delay) : minimum;
}

export function createOverpassClient(options: Options, request: typeof fetch = fetch, now = Date.now) {
    const cooldowns = new Map<string, number>();
    let queue: Promise<unknown> = Promise.resolve();

    async function execute(query: string): Promise<{ raw: OsmData; endpoint: string }> {
        const failures: string[] = [];
        for (const endpoint of options.endpoints) {
            const remaining = (cooldowns.get(endpoint) ?? 0) - now();
            if (remaining > 0) {
                failures.push(`${endpoint}: cooldown (${Math.ceil(remaining / 1000)}s remaining)`);
                continue;
            }
            try {
                const response = await request(endpoint, {
                    method: 'POST',
                    headers: {
                        'User-Agent': options.userAgent,
                        'Accept': 'application/json',
                        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
                    },
                    body: new URLSearchParams({ data: query }),
                    cache: 'no-store',
                    signal: AbortSignal.timeout(options.timeoutMs),
                });
                if (!response.ok) {
                    // Respect rate limits and blocked-client responses; never hammer the same host.
                    if ([403, 406, 429, 502, 503, 504].includes(response.status)) {
                        const timestamp = now();
                        cooldowns.set(endpoint, timestamp + retryDelay(response.headers.get('Retry-After'), timestamp, options.cooldownMs));
                    }
                    await response.body?.cancel().catch(() => undefined);
                    throw new Error(`HTTP ${response.status}`);
                }
                const raw = await response.json() as OsmData;
                if (!Array.isArray(raw?.elements) || raw.remark) {
                    throw new Error(raw?.remark ?? 'Invalid or incomplete OSM response');
                }
                return { raw, endpoint };
            } catch (error) {
                failures.push(`${endpoint}: ${error instanceof Error ? error.message : String(error)}`);
            }
        }
        throw new Error(`OpenStreetMap data unavailable. ${failures.join('; ')}. Try a smaller selection or retry after the provider cooldown.`);
    }

    return {
        query(query: string) {
            // Serialize distinct requests as well as identical requests deduplicated by QueryCache.
            const result = queue.then(() => execute(query));
            queue = result.catch(() => undefined);
            return result;
        },
    };
}
