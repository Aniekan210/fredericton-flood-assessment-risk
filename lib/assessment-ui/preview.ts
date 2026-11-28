import type { Feature, FeatureCollection, Geometry, Polygon } from 'geojson';
import type { AssessmentInput, AssessmentOutput, ResponsePlan, ResponseAction, AlternativePlan, FloodSeverity } from '../../types/assessment';
import type { GridCell } from '../../types/terrain';

type CoordinateTransform = (x: number, y: number) => [number, number];
const key = ({ row, col }: GridCell) => `${row}:${col}`;
const emptyPlan = (): ResponsePlan => ({ evacuation: [], rescue: [], medical: [], supplies: [], resourceUtilization: {}, unmetNeeds: {} });

// This is an interface fixture, not a flood model. Its cells and route are illustrative.
export function createPreviewOutput(input: AssessmentInput, unproject: CoordinateTransform): AssessmentOutput {
  const started = Date.now();
  const { terrain, region, scenario } = input;
  const river = new Set(input.rivers.cells.map(key));
  const centre = { row: Math.floor(terrain.rows / 2), col: Math.floor(terrain.columns / 2) };
  const selected = (row: number, col: number) => region.selectedCellMask[row]?.[col] === true;
  let anchor: GridCell | null = null;
  for (const cell of input.rivers.cells) {
    if (selected(cell.row, cell.col) && (!anchor || Math.hypot(cell.row - centre.row, cell.col - centre.col) < Math.hypot(anchor.row - centre.row, anchor.col - centre.col))) anchor = cell;
  }
  if (!anchor) {
    for (let row = 0; row < terrain.rows && !anchor; row++) {
      const col = region.selectedCellMask[row]?.findIndex(Boolean) ?? -1;
      if (col >= 0) anchor = { row, col };
    }
  }
  const flooded = new Map<string, number>();
  const features: Feature<Polygon>[] = [];
  if (anchor) {
    for (let row = Math.max(0, anchor.row - 5); row < Math.min(terrain.rows, anchor.row + 6); row++) {
      for (let col = Math.max(0, anchor.col - 5); col < Math.min(terrain.columns, anchor.col + 6); col++) {
        if (Math.hypot(row - anchor.row, col - anchor.col) > 4.8 || !selected(row, col) || river.has(key({ row, col })) || terrain.elevations[row]?.[col] == null) continue;
        const depth = Math.max(0.3, 2 - Math.hypot(row - anchor.row, col - anchor.col) * 0.22);
        flooded.set(key({ row, col }), depth);
        const x = terrain.origin.x + col * terrain.cellSize, y = terrain.origin.y - row * terrain.cellSize;
        const s = terrain.cellSize;
        const ring = [[x,y],[x,y-s],[x+s,y-s],[x+s,y],[x,y]].map(([a,b]) => unproject(a,b));
        features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: { row, col, depthMetres: depth, severity: depth >= 1 ? 'HIGH' : 'MODERATE', insideSelectedRegion: true, preview: true } });
      }
    }
  }
  const affectedAreas: FeatureCollection<Polygon> = { type: 'FeatureCollection', features };
  const exposed = (cells: GridCell[]) => cells.some(c => flooded.has(key(c)));
  const affected = input.infrastructure.features.filter(f => exposed(f.properties.gridCells));
  const buildings = affected.filter(f => f.properties.isBuilding);
  const facilities = affected.filter(f => !['residential', 'commercial', 'other'].includes(f.properties.type));
  const roads = input.roads.segments.filter(s => exposed(s.gridCells));
  const communities = input.communities.filter(c => exposed(c.gridCells));
  const exposures = communities.map(c => {
    const area = c.gridCells.reduce((sum, g) => sum + (flooded.has(key(g)) ? g.coverageFraction * terrain.cellSize ** 2 : 0), 0);
    const populationAtRisk = c.population == null || c.totalAreaSqMetres <= 0 ? null : Math.round(Math.min(c.population, c.population * area / c.totalAreaSqMetres));
    return { id: c.id, communityId: c.id, populationAtRisk };
  });
  const estimatedPopulation = input.communities.length && exposures.every(c => c.populationAtRisk != null) ? exposures.reduce((sum, c) => sum + (c.populationAtRisk ?? 0), 0) : null;
  const toImpact = (id: string) => ({ id, status: 'DIRECTLY_AFFECTED' });
  const community = communities[0] ?? input.communities.find(c => c.gridCells.some(g => selected(g.row, g.col)));
  const plan = emptyPlan();
  if (community) {
    const shelter = input.infrastructure.features.find(f => f.properties.type === 'shelter');
    const hospital = input.infrastructure.features.find(f => f.properties.type === 'hospital');
    const distribution = input.infrastructure.features.find(f => f.properties.type === 'food_distribution');
    const road = input.roads.segments.find(r => !exposed(r.gridCells) && r.gridCells.some(g => selected(g.row,g.col)));
    const routeGeometry: Geometry | null = road ? road.geometry : null;
    const base: Omit<ResponseAction, 'id'> = { communityId: community.id, routeId: null, routeGeometry: null, priority: 'HIGH', status: 'CONDITIONAL', reason: 'Illustrative action only; the assessment engine has not run.' };
    const demand = community.population == null ? null : Math.min(community.population, 120);
    const vehicles = Math.min(scenario.evacuationVehicles, 2);
    const evac = demand == null ? null : shelter?.properties.capacity != null && routeGeometry ? Math.min(demand, vehicles * scenario.capacityPerVehicle, shelter.properties.capacity) : 0;
    plan.evacuation.push({ ...base, id: 'preview-evacuation', destinationId: shelter?.properties.id ?? null, routeId: shelter && road ? 'preview-route-a' : null, routeGeometry: shelter ? routeGeometry : null, peopleRequiringEvacuation: demand, peopleToEvacuate: evac, peopleRemaining: demand == null || evac == null ? null : demand - evac, vehiclesAllocated: evac ? vehicles : 0, estimatedTimeMinutes: null });
    plan.rescue.push({ ...base, id: 'preview-rescue', deploymentLocationId: null, targetGeometry: anchor ? { type: 'Point', coordinates: unproject(terrain.origin.x + (anchor.col + 0.5) * terrain.cellSize, terrain.origin.y - (anchor.row + 0.5) * terrain.cellSize) } : community.boundary, routeId: road ? 'preview-rescue-route' : null, routeGeometry, peopleAtRisk: demand, rescueTeamsAllocated: Math.min(2,scenario.rescueTeams), requiredCapability: 'Example rescue capability; unverified' });
    plan.medical.push({ ...base, id: 'preview-medical', hospitalId: hospital?.properties.id ?? null, medicalTeamsAllocated: Math.min(1,scenario.medicalTeams), ambulancesAllocated: Math.min(1,scenario.ambulances) });
    const meals = demand == null ? null : Math.ceil(demand * scenario.mealsPerPersonPerDay * scenario.responseDurationHours / 24);
    const water = demand == null ? null : demand * scenario.waterPerPersonPerDayLitres * scenario.responseDurationHours / 24;
    const allocatedMeals = distribution && meals != null ? Math.min(meals, scenario.foodSupplies) : 0;
    const allocatedWater = distribution && water != null ? Math.min(water, scenario.waterLitres) : 0;
    plan.supplies.push({ ...base, id: 'preview-supplies', distributionFacilityId: distribution?.properties.id ?? null, foodRequiredMeals: meals, foodAllocatedMeals: allocatedMeals, waterRequiredLitres: water, waterAllocatedLitres: allocatedWater, unmetFoodMeals: meals == null ? null : meals - allocatedMeals, unmetWaterLitres: water == null ? null : water - allocatedWater });
  }
  const alternatives: AlternativePlan[] = [
    { ...plan, id: 'preview-coverage', name: 'Maximum coverage', summary: { preview: true } },
    { ...plan, id: 'preview-risk', name: 'Highest risk first', summary: { preview: true }, rescue: plan.rescue.map(a => ({ ...a, priority: 'CRITICAL' as const, reason: 'Example of an alternative priority, not a calculated recommendation.' })) },
  ];
  const selectedCount = region.selectedCellMask.reduce((count, row) => count + row.filter(Boolean).length, 0);
  const floodDepthGrid = terrain.elevations.map((row, r) => row.map((height, c) => height == null ? null : flooded.get(key({row:r,col:c})) ?? 0));
  const floodSeverityGrid: FloodSeverity[][] = floodDepthGrid.map(row => row.map(depth => depth == null ? 'UNKNOWN' : depth === 0 ? 'NONE' : depth >= 1 ? 'HIGH' : 'MODERATE'));
  const { elevations: _elevations, ...gridMetadata } = terrain;
  const depthValues = [...flooded.values()];
  return {
    metadata: { schemaVersion: '1.0', assessmentId: `preview-${Date.now()}`, executionTimeMs: Date.now() - started },
    status: 'PREVIEW',
    summary: { affectedAreaSqMetres: flooded.size * terrain.cellSize ** 2, affectedAreaPercentage: selectedCount ? flooded.size / selectedCount * 100 : null, populationAtRisk: estimatedPopulation, affectedBuildings: buildings.length, affectedCriticalFacilities: facilities.length, blockedRoadSegments: roads.length, maximumFloodDepthMetres: depthValues.length ? Math.max(...depthValues) : 0 },
    floodAssessment: { affectedAreas, floodDepthGrid, floodSeverityGrid, affectedCommunities: exposures, gridMetadata },
    infrastructureAssessment: { affectedBuildings: buildings.map(f => toImpact(f.properties.id)), affectedFacilities: facilities.map(f => toImpact(f.properties.id)), blockedRoads: roads.map(r => toImpact(r.id)), indirectlyAffectedInfrastructure: [], uncertainInfrastructure: [] },
    emergencyResponse: { ...plan, alternatives },
    warnings: [{ code: 'PREVIEW_ONLY', severity: 'warning', module: 'preview', featureIds: [], message: 'Illustrative data only. No actual flood prediction, road safety evaluation or resource optimization has been performed.' }],
    assumptions: ['Preview grid cells and response actions demonstrate the interface; they are not a forecast or an operational response plan.'], errors: [],
  };
}
