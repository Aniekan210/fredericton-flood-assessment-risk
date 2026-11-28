import type { Severity } from './types';
export const FLOOD_SEVERITY = { NONE: 'NONE', LOW: 'LOW', MODERATE: 'MODERATE', HIGH: 'HIGH', CRITICAL: 'CRITICAL', UNKNOWN: 'UNKNOWN' } as const;
export const FLOOD_THRESHOLDS = { LOW: 0.5, MODERATE: 1, HIGH: 2 };
// Prototype depth categories, not structural damage thresholds.
export function classifyFloodDepth(depth: number | null): Severity {
    if (depth === null)
        return 'UNKNOWN';
    if (depth <= 0)
        return 'NONE';
    if (depth < FLOOD_THRESHOLDS.LOW)
        return 'LOW';
    if (depth < FLOOD_THRESHOLDS.MODERATE)
        return 'MODERATE';
    if (depth < FLOOD_THRESHOLDS.HIGH)
        return 'HIGH';
    return 'CRITICAL';
}
