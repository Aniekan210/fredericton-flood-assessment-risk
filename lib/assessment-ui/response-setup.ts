import type { GeographicalData, ResourceLocation, ScenarioParameters } from '../../types/assessment';

type Feature = GeographicalData['infrastructure']['features'][number];
export type LocationOption = { id: string; name: string; nodeId: string; elevation: number | null };
export type ResponseSetup = { shelters: Record<string, number>; stagingId: string; supplyId: string };

/** Candidate sites, not certified emergency facilities. Elevation only ranks defaults. */
export function responseOptions(data: GeographicalData) {
  const nodeIds = new Set(data.roads.nodes.map(n => n.id));
  const access = (f: Feature) => f.properties.accessNodeIds.find(id => nodeIds.has(id));
  const elevation = (f: Feature) => {
    let lowest = Infinity;
    for (const { row, col } of f.properties.gridCells) {
      const v = data.terrain.elevations[row]?.[col];
      if (v == null || !Number.isFinite(v) || v === data.terrain.noDataValue) return null;
      lowest = Math.min(lowest, v);
    }
    return Number.isFinite(lowest) ? lowest : null;
  };
  const options = (features: Feature[]): LocationOption[] => features.flatMap(f => {
    const nodeId = access(f);
    return nodeId ? [{ id: f.properties.id, name: f.properties.name ?? f.properties.id, nodeId, elevation: elevation(f) }] : [];
  }).sort((a,b) => (b.elevation ?? -Infinity) - (a.elevation ?? -Infinity) || a.id.localeCompare(b.id));
  const features = data.infrastructure.features;
  const shelters = options(features.filter(f => f.properties.candidateShelter || f.properties.type === 'shelter'));
  const supplies = options(features.filter(f => f.properties.candidateSupplyFacility || f.properties.type === 'food_distribution'));
  const staging = options(features.filter(f => ['fire_station','police_station','hospital','clinic','school'].includes(f.properties.type)));
  // A mapped road point is a hypothetical staging location, not a new facility.
  // Choose a known-elevation, non-tunnel segment when no facility is mapped.
  if (!staging.length) {
    const segments = data.roads.segments.filter(r => !r.isTunnel && !r.isBridge && r.gridCells.length && nodeIds.has(r.startNodeId));
    let best: LocationOption | undefined;
    for (const r of segments) {
      let lowest = Infinity;
      for (const {row,col} of r.gridCells) {
        const v = data.terrain.elevations[row]?.[col];
        if (v == null || !Number.isFinite(v) || v === data.terrain.noDataValue) { lowest = -Infinity; break; }
        lowest = Math.min(lowest,v);
      }
      if (Number.isFinite(lowest) && (!best || lowest > (best.elevation ?? -Infinity))) best = { id: `road:${r.startNodeId}`, name: `Hypothetical road staging point (${r.startNodeId})`, nodeId: r.startNodeId, elevation: lowest };
    }
    if (best) staging.push(best);
  }
  return { shelters, supplies, staging };
}

export function defaultResponseSetup(data: GeographicalData, water: number): ResponseSetup {
  const options = responseOptions(data);
  const prefer = (sites: LocationOption[]) => sites.filter(s => s.elevation !== null && s.elevation > water);
  const chosen = prefer(options.shelters).slice(0,3);
  const selected = chosen.length ? chosen : options.shelters.slice(0,1);
  const shelters = Object.fromEntries(options.shelters.map(s => [s.id, selected.some(x => x.id === s.id) ? 100 : 0]));
  return { shelters, stagingId: (prefer(options.staging)[0] ?? options.staging[0])?.id ?? '', supplyId: (prefer(options.supplies)[0] ?? options.supplies[0])?.id ?? '' };
}

/** Separate stockpile from response teams; never duplicate global stock. */
export function buildResponseLocations(data: GeographicalData, setup: ResponseSetup, scenario: Omit<ScenarioParameters, 'waterSurfaceElevationMetres'>) {
  const options = responseOptions(data);
  const stage = options.staging.find(s => s.id === setup.stagingId);
  const supply = options.supplies.find(s => s.id === setup.supplyId);
  const locations: ResourceLocation[] = [];
  if (stage) locations.push({ id: 'scenario:response', nodeId: stage.nodeId, evacuationVehicles: scenario.evacuationVehicles, rescueTeams: scenario.rescueTeams, medicalTeams: scenario.medicalTeams, ambulances: scenario.ambulances, foodSupplies: 0, waterLitres: 0 });
  if (supply) locations.push({ id: 'scenario:supplies', nodeId: supply.nodeId, evacuationVehicles: 0, rescueTeams: 0, medicalTeams: 0, ambulances: 0, foodSupplies: scenario.foodSupplies, waterLitres: scenario.waterLitres });
  // Stock can be staged with responders if a separate site is unavailable or deliberately unselected.
  else if (stage) { locations[0].foodSupplies = scenario.foodSupplies; locations[0].waterLitres = scenario.waterLitres; }
  const shelters = Object.fromEntries(options.shelters.flatMap(s => {
    const capacity = setup.shelters[s.id] ?? 0;
    if (!Number.isInteger(capacity) || capacity < 0) throw new Error('Shelter capacities must be non-negative whole numbers.');
    return [[s.id, capacity]];
  }));
  return { resourceLocations: locations, shelters, supplies: supply ? [supply.id] : [] };
}
