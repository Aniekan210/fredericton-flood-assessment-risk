import { classifyFloodDepth } from './config';
import type { AssessmentInput } from './types';
import type { FloodResult } from './flood';
export function assessCommunities(input: AssessmentInput, flood: FloodResult) {
    const river = new Set(input.rivers.cells.map(({ row, col }) => `${row},${col}`));
    const communities = (input.communities ?? []).map(community => {
        let affectedArea = 0, unknownArea = 0, maximumDepth = 0;
        for (const { row, col, coverageFraction } of community.gridCells ?? []) {
            if (!input.region.selectedCellMask[row]?.[col] || river.has(`${row},${col}`) || !Number.isFinite(coverageFraction) || coverageFraction < 0 || coverageFraction > 1)
                continue;
            const area = input.terrain.cellSize ** 2 * coverageFraction;
            const depth = flood.floodDepthGrid[row]?.[col];
            if (depth == null)
                unknownArea += area;
            else if (depth > 0) {
                affectedArea += area;
                maximumDepth = Math.max(maximumDepth, depth);
            }
        }
        const total = community.totalAreaSqMetres;
        const fraction = total !== null && total > 0 ? Math.min(1, affectedArea / total) : null;
        const estimate = (count: number | null | undefined) => count != null && Number.isFinite(count) && fraction !== null ? Math.round(count * fraction) : null;
        const vulnerability = Object.fromEntries(['elderlyPopulation', 'childPopulation', 'limitedMobilityPopulation'].map(key => [key, estimate(community.vulnerability?.[key])]));
        return { id: community.id, name: community.name, population: community.population, populationAtRisk: estimate(community.population), affectedAreaSqMetres: affectedArea, affectedAreaPercentage: fraction === null ? null : fraction * 100, maximumFloodDepthMetres: maximumDepth, severity: classifyFloodDepth(affectedArea === 0 && unknownArea > 0 ? null : maximumDepth), vulnerability, unknownAreaSqMetres: unknownArea, accessNodeIds: community.accessNodeIds ?? [], geometry: community.boundary };
    });
    return { communities, affectedCommunities: communities.filter(c => c.affectedAreaSqMetres > 0), populationAtRisk: input.communities === null || communities.some(c => c.populationAtRisk === null) ? null : communities.reduce((sum, c) => sum + (c.populationAtRisk ?? 0), 0) };
}
export type CommunityResult = ReturnType<typeof assessCommunities>;
