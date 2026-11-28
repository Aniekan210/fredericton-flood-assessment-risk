import { classifyFloodDepth } from './config';
import type { AssessmentInput, Cell, Warning } from './types';
import type { FloodResult } from './flood';
type Status = 'AVAILABLE' | 'UNKNOWN' | 'DIRECTLY_AFFECTED' | 'INDIRECTLY_AFFECTED';
const criticalTypes = new Set(['hospital', 'clinic', 'shelter', 'fire_station', 'police_station', 'water_treatment', 'food_distribution']);
export function assessInfrastructure(input: AssessmentInput, flood: FloodResult) {
    const warnings: Warning[] = [];
    function inspect(cells: Cell[]) {
        let maximumDepth = 0, floodedCells = 0, unknownCells = cells?.length ? 0 : 1;
        for (const { row, col } of cells ?? []) {
            const depth = flood.floodDepthGrid[row]?.[col];
            if (depth == null)
                unknownCells++;
            else if (depth > 0) {
                floodedCells++;
                maximumDepth = Math.max(maximumDepth, depth);
            }
        }
        return { maximumDepth, floodedCells, unknownCells };
    }
    const selected = (cells: Cell[]) => (cells ?? []).some(({ row, col }) => input.region.selectedCellMask[row]?.[col]);
    const roads = (input.roads?.segments ?? []).map(road => {
        const exposure = inspect(road.gridCells);
        let status: Status = 'AVAILABLE', reason = 'No flood exposure detected';
        if (exposure.floodedCells > 0) {
            if (road.isBridge) {
                if (road.deckElevationMetres !== null && input.scenario.waterSurfaceElevationMetres >= road.deckElevationMetres) {
                    status = 'DIRECTLY_AFFECTED';
                    reason = 'Water reaches bridge deck';
                }
                else {
                    status = 'UNKNOWN';
                    reason = 'Bridge deck or approaches unverified';
                }
            }
            else {
                status = 'DIRECTLY_AFFECTED';
                reason = 'Road intersects flooded terrain';
            }
        }
        else if (exposure.unknownCells > 0 || road.isTunnel) {
            status = 'UNKNOWN';
            reason = 'Road safety cannot be established';
        }
        return { ...road, status, reason, maximumFloodDepthMetres: exposure.maximumDepth, passable: status === 'AVAILABLE', insideSelectedRegion: selected(road.gridCells) };
    });
    const buildings = (input.infrastructure?.features ?? []).map(feature => {
        const p = feature.properties, exposure = inspect(p.gridCells);
        let status: Status = 'AVAILABLE', reason = 'No direct flood exposure detected';
        if (exposure.floodedCells > 0) {
            status = 'DIRECTLY_AFFECTED';
            reason = 'Building intersects flooded terrain';
        }
        else if (exposure.unknownCells > 0) {
            status = 'UNKNOWN';
            reason = 'Insufficient terrain information';
        }
        else {
            const connected = roads.filter(r => (p.accessNodeIds ?? []).includes(r.startNodeId) || (p.accessNodeIds ?? []).includes(r.endNodeId));
            if (connected.length && connected.every(r => r.status === 'DIRECTLY_AFFECTED')) {
                status = 'INDIRECTLY_AFFECTED';
                reason = 'All mapped access roads flooded';
            }
            else if (!connected.length || connected.every(r => !r.passable)) {
                status = 'UNKNOWN';
                reason = 'Safe road access cannot be established';
            }
        }
        const override = input.scenario.shelterCapacityOverrides?.find(item => item.facilityId === feature.id);
        return { id: feature.id, name: p.name, type: p.type, material: p.material ?? null, status, reason, capacity: p.type === 'shelter' && override ? override.capacity : p.capacity ?? null, capacityUnit: p.capacityUnit ?? null, operationalStatus: p.operationalStatus ?? null, maximumFloodDepthMetres: exposure.maximumDepth, severity: classifyFloodDepth(!exposure.floodedCells && exposure.unknownCells ? null : exposure.maximumDepth), critical: criticalTypes.has(p.type), accessNodeIds: p.accessNodeIds ?? [], geometry: feature.geometry, insideSelectedRegion: selected(p.gridCells) };
    });
    const affectedBuildings = buildings.filter(b => b.insideSelectedRegion && b.status === 'DIRECTLY_AFFECTED');
    const affectedFacilities = buildings.filter(b => b.insideSelectedRegion && b.critical && (b.status === 'DIRECTLY_AFFECTED' || b.status === 'INDIRECTLY_AFFECTED'));
    const blockedRoads = roads.filter(r => r.status === 'DIRECTLY_AFFECTED');
    const indirectlyAffectedInfrastructure = buildings.filter(b => b.status === 'INDIRECTLY_AFFECTED');
    const uncertainInfrastructure = [...buildings.filter(b => b.status === 'UNKNOWN'), ...roads.filter(r => r.status === 'UNKNOWN')];
    if (uncertainInfrastructure.length)
        warnings.push({ code: 'UNCERTAIN_INFRASTRUCTURE', severity: 'WARNING', module: 'infrastructure', featureIds: uncertainInfrastructure.map(f => f.id), message: 'Some infrastructure cannot be reliably assessed.' });
    return { buildings, roads, affectedBuildings, affectedFacilities, blockedRoads, indirectlyAffectedInfrastructure, uncertainInfrastructure, availableFacilities: buildings.filter(b => b.critical && b.status === 'AVAILABLE'), warnings };
}
export type InfrastructureResult = ReturnType<typeof assessInfrastructure>;
