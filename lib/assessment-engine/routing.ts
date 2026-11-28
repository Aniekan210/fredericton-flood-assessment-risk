import type { AssessmentInput } from "./types";
import type { InfrastructureResult } from "./infrastructure";
// Dijkstra on the assessed, directed road network. Costs are minutes.
export function createRouter(input: AssessmentInput, infrastructure: InfrastructureResult) {
    const nodes = new Map((input.roads?.nodes ?? []).map(n => [n.id, n]));
    const graph = new Map<string, any[]>([...nodes.keys()].map(id => [id, []]));
    for (const r of infrastructure.roads) {
        if (!r.passable || !graph.has(r.startNodeId) || !graph.has(r.endNodeId) || !(r.lengthMetres > 0))
            continue;
        const speed = r.speedLimitKmh !== null && r.speedLimitKmh > 0 ? r.speedLimitKmh : 30;
        const minutes = r.lengthMetres / (speed * 1000 / 60);
        const coords = r.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2)
            continue;
        graph.get(r.startNodeId)!.push({ to: r.endNodeId, minutes, coords, id: r.id });
        if (r.oneWay === false)
            graph.get(r.endNodeId)!.push({ to: r.startNodeId, minutes, coords: [...coords].reverse(), id: r.id });
    }
    const cache = new Map<string, any>();
    function search(start: string) {
        if (cache.has(start))
            return cache.get(start);
        const dist = new Map([[start, 0]]), prev = new Map(), heap: any[] = [];
        function push(v: any) { let i = heap.length; heap.push(v); while (i) {
            let p = (i - 1) >> 1;
            if (heap[p][0] <= v[0])
                break;
            heap[i] = heap[p];
            i = p;
        } heap[i] = v; }
        function pop() { const top = heap[0], v = heap.pop(); if (heap.length) {
            let i = 0;
            while (i * 2 + 1 < heap.length) {
                let j = i * 2 + 1;
                if (j + 1 < heap.length && heap[j + 1][0] < heap[j][0])
                    j++;
                if (heap[j][0] >= v[0])
                    break;
                heap[i] = heap[j];
                i = j;
            }
            heap[i] = v;
        } return top; }
        push([0, start]);
        while (heap.length) {
            const [d, u] = pop();
            if (d !== dist.get(u))
                continue;
            for (const e of graph.get(u) ?? []) {
                const nd = d + e.minutes;
                if (nd < (dist.get(e.to) ?? Infinity)) {
                    dist.set(e.to, nd);
                    prev.set(e.to, { from: u, ...e });
                    push([nd, e.to]);
                }
            }
        }
        const result = { dist, prev };
        cache.set(start, result);
        return result;
    }
    return function route(starts: string[], ends: string[]) { let best: any = null; for (const s of starts ?? []) {
        if (!nodes.has(s))
            continue;
        const { dist, prev } = search(s);
        for (const t of ends ?? []) {
            if (!nodes.has(t) || !dist.has(t) || dist.get(t) >= (best?.minutes ?? Infinity))
                continue;
            const edges = [];
            let u = t;
            while (u !== s) {
                const e = prev.get(u);
                edges.push(e);
                u = e.from;
            }
            edges.reverse();
            const n = nodes.get(s)!;
            const coords = edges.length ? edges.flatMap((e, i) => i ? e.coords.slice(1) : e.coords) : [[n.longitude, n.latitude], [n.longitude, n.latitude]];
            best = { id: `route:${s}:${t}`, start: s, end: t, minutes: dist.get(t), geometry: { type: 'LineString', coordinates: coords }, segmentIds: edges.map(e => e.id) };
        }
    } return best; };
}
