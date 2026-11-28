import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { AssessmentInput, ResponsePlan, ResponseAction } from '../../types/assessment';

export type MapReference = { id: string; label: string; name: string; geometry: Geometry };
export type PresentedAction = { action: ResponseAction; title: string; text: string; details: string[]; references: MapReference[] };
export type ResponseSection = { id: string; title: string; actions: PresentedAction[] };

const number = (value: number | null | undefined) => value == null ? 'unknown' : value.toLocaleString(undefined, { maximumFractionDigits: 1 });

/** One registry per response strategy: the report and map share the exact same references. */
export function presentResponse(plan: ResponsePlan, input: AssessmentInput): { sections: ResponseSection[]; features: FeatureCollection } {
  const communities = new Map(input.communities.map(c => [c.id, c]));
  const facilities = new Map(input.infrastructure.features.map(f => [f.properties.id, f]));
  const resources = new Map((input.scenario.resourceLocations ?? []).map(location => [location.id, location]));
  const roadNodes = new Map((input.roads.nodes ?? []).map(node => [node.id, node]));
  const registry = new Map<string, MapReference>();
  const counts: Record<string, number> = {};
  function register(id: string, prefix: string, geometry: Geometry | null | undefined, name: string): MapReference | null {
    if (!geometry) return null;
    const existing = registry.get(id);
    if (existing) return existing;
    counts[prefix] = (counts[prefix] ?? 0) + 1;
    const item = { id, label: `${prefix}${counts[prefix]}`, name, geometry };
    registry.set(id, item);
    return item;
  }
  function community(id: string) {
    const c = communities.get(id);
    return c ? register(`community:${id}`, 'C', c.boundary, c.name ?? `Census area ${id}`) : null;
  }
  function facility(id: string | null, prefix: string, fallback: string) {
    if (!id) return null;
    const f = facilities.get(id);
    return f ? register(`facility:${id}`, prefix, f.geometry, f.properties.name ?? fallback) : null;
  }
  function deployment(id: string | null | undefined) {
    if (!id) return null;
    const resource = resources.get(id);
    const node = resource ? roadNodes.get(resource.nodeId) : undefined;
    return node ? register(`deployment:${id}`, 'D', { type: 'Point', coordinates: [node.longitude, node.latitude] }, 'Resource starting point') : null;
  }
  function route(a: ResponseAction) {
    return a.routeId ? register(`route:${a.routeId}`, 'R', a.routeGeometry, 'Response route') : null;
  }
  const refs = (...items: (MapReference | null)[]) => items.filter((item): item is MapReference => item !== null);
  const label = (ref: MapReference | null, fallback: string) => ref ? `${ref.label} (${ref.name})` : fallback;
  const sections: ResponseSection[] = [
    { id: 'evacuation', title: 'Evacuation', actions: plan.evacuation.map(a => {
      const c = community(a.communityId), s = facility(a.destinationId, 'S', 'Shelter'), r = route(a);
      return { action: a, title: label(c, a.communityId), text: `People to evacuate: ${number(a.peopleToEvacuate)}. ${s ? `Destination: ${label(s, '')}.` : 'No destination established.'} ${r ? `Route: ${r.label}.` : 'No route established.'}`, details: [`${number(a.peopleRequiringEvacuation)} require evacuation`, `${number(a.peopleRemaining)} remaining`, `${number(a.vehiclesAllocated)} vehicles`, `${number(a.estimatedTimeMinutes)} min travel/operation estimate`], references: refs(c,s,r) };
    }) },
    { id: 'rescue', title: 'Rescue preparedness', actions: plan.rescue.map(a => {
      const c = community(a.communityId), d = deployment(a.deploymentLocationId), r = route(a);
      const z = a.targetGeometry ? register(`target:${a.id}`, 'Z', a.targetGeometry, 'Rescue target') : null;
      return { action: a, title: label(c, a.communityId), text: `Rescue teams allocated: ${number(a.rescueTeamsAllocated)}. ${z ? `Target: ${z.label}.` : ''} ${d ? `Deployment: ${label(d, '')}.` : 'No specific deployment site established.'} ${r ? `Route: ${r.label}.` : ''}`, details: [`${number(a.peopleAtRisk)} people at risk`, a.requiredCapability ?? 'Required capability unknown'], references: refs(c,z,d,r) };
    }) },
    { id: 'medical', title: 'Medical assistance', actions: plan.medical.map(a => {
      const c = community(a.communityId), h = facility(a.hospitalId, 'H', 'Healthcare facility'), r = route(a);
      return { action: a, title: label(c, a.communityId), text: `${number(a.medicalTeamsAllocated)} medical teams and ${number(a.ambulancesAllocated)} ambulances allocated. ${h ? `Healthcare facility: ${label(h, '')}.` : 'No healthcare facility established.'} ${r ? `Route: ${r.label}.` : ''}`, details: [], references: refs(c,h,r) };
    }) },
    { id: 'supplies', title: 'Essential supplies', actions: plan.supplies.map(a => {
      const c = community(a.communityId), d = facility(a.distributionFacilityId, 'F', 'Distribution facility'), r = route(a), start = deployment(a.deploymentLocationId);
      return { action: a, title: label(c, a.communityId), text: `${number(a.foodAllocatedMeals)} meals and ${number(a.waterAllocatedLitres)} L of water reserved (delivery not confirmed). ${d ? `Distribution site: ${label(d, '')}.` : 'No distribution site established.'} ${r ? `Route: ${r.label}.` : ''}`, details: [`${number(a.foodRequiredMeals)} meals required`, `${number(a.waterRequiredLitres)} L required`, `${number(a.unmetFoodMeals)} meals unmet`, `${number(a.unmetWaterLitres)} L unmet`], references: refs(c,d,r,start) };
    }) },
  ];
  const features: Feature<Geometry>[] = [...registry.values()].map(ref => ({ type: 'Feature', id: ref.id, geometry: ref.geometry, properties: { label: ref.label, name: ref.name, role: ref.id.split(':')[0] } }));
  return { sections, features: { type: 'FeatureCollection', features } };
}

/** Filter only the display: full engine results, resource totals and exports remain intact. */
export function presentActionableResponse(plan: ResponsePlan, input: AssessmentInput) {
  const actionable = (action: ResponseAction) =>
    action.status === 'FEASIBLE' || action.status === 'PARTIAL' || action.status === 'CONDITIONAL';
  const visible = {
    ...plan,
    evacuation: plan.evacuation.filter(actionable),
    rescue: plan.rescue.filter(actionable),
    medical: plan.medical.filter(actionable),
    supplies: plan.supplies.filter(actionable),
  };
  const hiddenActionCount = plan.evacuation.length + plan.rescue.length + plan.medical.length + plan.supplies.length
    - visible.evacuation.length - visible.rescue.length - visible.medical.length - visible.supplies.length;
  // Filter before registering map features, so hidden actions cannot clutter the map.
  return { ...presentResponse(visible, input), hiddenActionCount };
}

// Accept worker records by original feature ID, while retaining compatibility with preview records.
export function impactIds(records: unknown[]): Set<string> {
  const ids = new Set<string>();
  for (const value of records) {
    if (typeof value === 'string') { ids.add(value); continue; }
    if (!value || typeof value !== 'object') continue;
    const record = value as Record<string, unknown>;
    const properties = record.properties && typeof record.properties === 'object' ? record.properties as Record<string, unknown> : {};
    for (const id of [record.id, record.featureId, record.infrastructureId, record.buildingId, record.facilityId, record.roadId, record.roadSegmentId, record.segmentId, record.communityId, properties.id]) {
      if (typeof id === 'string') ids.add(id);
    }
  }
  return ids;
}
