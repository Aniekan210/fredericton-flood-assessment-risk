import type { AssessmentInput } from './types';
import { validateInput } from './validation';
import { assessFlood } from './flood';
import { assessCommunities } from './communities';
import { assessInfrastructure } from './infrastructure';
import { planResponse } from './strategies';
import { createFloodGeoJSON } from './floodGeoJSON';
export function runAssessment(input: AssessmentInput) {
    const start = performance.now();
    const validation = validateInput(input);
    if (!validation.valid)
        return { status: 'FAILED' as const, errors: validation.errors, warnings: validation.warnings, assumptions: [] };
    const flood = assessFlood(input);
    const geoJSON = createFloodGeoJSON(input.terrain, flood.floodedCells);
    const communities = assessCommunities(input, flood);
    const infrastructure = assessInfrastructure(input, flood);
    const emergencyResponse = planResponse(input, communities, infrastructure);
    return { metadata: { schemaVersion: '1.0', assessmentId: globalThis.crypto?.randomUUID?.() ?? `assessment-${Date.now()}`, executionTimeMs: performance.now() - start }, status: 'PARTIAL' as const, summary: { affectedAreaSqMetres: flood.affectedAreaSqMetres, affectedAreaPercentage: flood.affectedAreaPercentage, maximumFloodDepthMetres: flood.maximumFloodDepthMetres, populationAtRisk: communities.populationAtRisk, affectedBuildings: infrastructure.affectedBuildings.length, affectedCriticalFacilities: infrastructure.affectedFacilities.length, blockedRoadSegments: infrastructure.blockedRoads.filter(r => r.insideSelectedRegion).length }, floodAssessment: { affectedAreas: geoJSON.affectedAreas, floodedCells: flood.floodedCells, floodDepthGrid: flood.floodDepthGrid, floodSeverityGrid: flood.floodSeverityGrid, gridMetadata: flood.gridMetadata, affectedCommunities: communities.affectedCommunities }, infrastructureAssessment: infrastructure, emergencyResponse, warnings: [...validation.warnings, ...flood.warnings, ...geoJSON.warnings, ...infrastructure.warnings], assumptions: ['Uniform water surface elevation', 'Four-neighbour flood connectivity', 'Static terrain-based inundation model', 'Existing river cells excluded from affected land area', 'Prototype severity thresholds', 'Uniform population distribution', 'Any positive depth closes ordinary roads', 'Exposure does not establish structural damage', 'Uncertain roads excluded from routing', 'Unknown road speeds estimated at 30 km/h', 'One trip per evacuation vehicle', 'Unmapped resources cannot be reliably deployed', 'Operational verification required', 'Independent alternative resource allocations', 'Supplies are reservations, not confirmed deliveries'], errors: [] };
}
export type AssessmentResult = ReturnType<typeof runAssessment>;
