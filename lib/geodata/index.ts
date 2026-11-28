import type { RegionSelection } from '../../types/geography';
import type { DataWarning, GeodataResponse } from '../../types/assessment';
import { getTerrainData } from './elevation';
import { getOsmData, normalizeOsm, osmFeatures } from './overpass';
import { buildRoadNetwork, RoadAccessIndex } from './roads';
import { buildInfrastructure, buildRivers } from './infrastructure';
import { getPopulationData, buildCommunities } from './population';
import { geographicBounds, projectedBounds } from './coordinates';
export async function getGeographicalData(selection: RegionSelection, cellSize: number, bufferMetres: number): Promise<GeodataResponse> {
    const bounds = geographicBounds(projectedBounds(selection.selectedBounds, cellSize, bufferMetres));
    // All providers use the same snapped processing envelope, independent of scenario values.
    const [terrainResult, osmResult, populationResult] = await Promise.all([getTerrainData(selection, cellSize, bufferMetres), getOsmData(bounds), getPopulationData(bounds)]);
    const { region, terrain, metadata } = terrainResult;
    const raw = normalizeOsm(osmResult.value.raw), features = osmFeatures(raw);
    const roads = buildRoadNetwork(raw, terrain), access = new RoadAccessIndex(roads.nodes);
    const rivers = buildRivers(features, terrain), infrastructure = buildInfrastructure(features, terrain, access);
    const communities = buildCommunities(populationResult.value.features, terrain, access);
    const warnings: DataWarning[] = [];
    const warn = (code: string, message: string) => warnings.push({ code, severity: 'warning', module: 'data', featureIds: [], message });
    if (!rivers.cells.length)
        warn('NO_RIVER_CELLS', 'No river cells were found in the processing area. Flood propagation cannot be established from this dataset.');
    if (!roads.nodes.length)
        warn('NO_ROADS', 'No supported drivable roads were found. Routing is unavailable.');
    if (!communities.length)
        warn('NO_COMMUNITIES', 'No census areas intersect the processing grid. Population exposure is unknown.');
    if (terrainResult.diagnostics.missingCells)
        warn('MISSING_ELEVATION', `${terrainResult.diagnostics.missingCells} processing cells have unknown elevation.`);
    warn('APPROXIMATE_ACCESS', 'Road access nodes are proximity-based candidates, not verified entrances. Road restrictions, turn restrictions and actual road capacity are incomplete.');
    warn('POPULATION_ASSUMPTION', 'Census areas are not necessarily neighbourhoods; population exposure assumes uniform distribution within each full census polygon.');
    warn('FACILITY_UNCERTAINTY', 'Facility operational status, bridge deck elevations and most capacities are unknown. Candidate shelters and stores are not confirmed emergency facilities.');
    warn('GRID_APPROXIMATION', 'Selected cells use cell-centre inclusion. River and infrastructure cells include intersecting boundaries; river centre lines approximate unrecorded river surfaces.');
    warn('PROCESSING_LIMIT', 'The surrounding buffer limits terrain and road coverage; routes or flood sources may extend beyond it.');
    return { data: { region, terrain, rivers, roads, communities, infrastructure, metadata: { ...metadata, sources: [...metadata.sources, osmResult.value.source, populationResult.value.source] } }, warnings, cache: { terrain: terrainResult.diagnostics.cache, openstreetmap: osmResult.cache, population: populationResult.cache } };
}
