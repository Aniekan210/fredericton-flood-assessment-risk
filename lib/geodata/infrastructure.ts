import type { FeatureCollection } from 'geojson';
import type { Infrastructure, InfrastructureType } from '../../types/assessment';
import type { TerrainGrid } from '../../types/terrain';
import { geometryCells, uniqueCells } from './feature-grid';
import type { RoadAccessIndex } from './roads';
function featureId(feature: FeatureCollection['features'][number]): string {
    const id = String(feature.id ?? feature.properties?.id ?? '');
    return `osm:${id.replace('/', ':')}`;
}
function tagsOf(feature: FeatureCollection['features'][number]): Record<string, string> {
    return (feature.properties?.tags ?? feature.properties ?? {}) as Record<string, string>;
}
function typeOf(tags: Record<string, string>): InfrastructureType {
    const { amenity, building, shop, man_made } = tags;
    if (amenity === 'hospital' || building === 'hospital')
        return 'hospital';
    if (amenity === 'clinic')
        return 'clinic';
    if (amenity === 'shelter' && tags.shelter_type === 'emergency')
        return 'shelter';
    if (amenity === 'fire_station')
        return 'fire_station';
    if (amenity === 'police')
        return 'police_station';
    if (man_made === 'water_works' || man_made === 'wastewater_plant')
        return 'water_treatment';
    if (amenity === 'school' || building === 'school')
        return 'school';
    if (['house', 'apartments', 'residential', 'detached', 'terrace', 'semidetached_house', 'bungalow', 'dormitory'].includes(building))
        return 'residential';
    if (shop || ['commercial', 'retail', 'office', 'industrial', 'warehouse'].includes(building))
        return 'commercial';
    return 'other';
}
export function buildInfrastructure(features: FeatureCollection, terrain: TerrainGrid, access: RoadAccessIndex): Infrastructure {
    const result: Infrastructure = { type: 'FeatureCollection', features: [] };
    for (const feature of features.features) {
        const tags = tagsOf(feature);
        if (!feature.geometry || feature.geometry.type === 'GeometryCollection' || !(tags.building || tags.amenity || tags.emergency === 'assembly_point' || tags.man_made || tags.shop))
            continue;
        const id = featureId(feature);
        if (id === 'osm:')
            continue;
        const gridCells = geometryCells(feature.geometry, terrain);
        if (!gridCells.length)
            continue;
        const type = typeOf(tags);
        const capacity = type === 'hospital' ? tags['capacity:beds'] : type === 'shelter' ? tags.capacity : undefined;
        const numeric = capacity && /^\d+$/.test(capacity) ? Number(capacity) : null;
        const candidateShelter = tags.amenity === 'shelter' || tags.amenity === 'community_centre' || tags.emergency === 'assembly_point' || type === 'school';
        result.features.push({ type: 'Feature', id, geometry: feature.geometry, properties: { id, name: tags.name ?? id, type, material: tags['building:material'] ?? null, capacity: numeric, capacityUnit: numeric === null ? null : type === 'hospital' ? 'beds' : 'people', serviceArea: null, operationalStatus: null, gridCells, accessNodeIds: access.forGeometry(feature.geometry), isBuilding: Boolean(tags.building && tags.building !== 'no'), candidateShelter, candidateSupplyFacility: ['supermarket', 'wholesale'].includes(tags.shop) } });
    }
    return result;
}
export function buildRivers(features: FeatureCollection, terrain: TerrainGrid) {
    const riverFeatures = features.features.filter(feature => {
        const t = tagsOf(feature);
        return feature.geometry && (t.waterway === 'river' || t.waterway === 'riverbank' || (t.natural === 'water' && t.water === 'river'));
    });
    // Prefer surface polygons, retain centre lines as a fallback for incomplete coverage.
    const geometry: FeatureCollection = { type: 'FeatureCollection', features: riverFeatures.map(f => ({ ...f, id: featureId(f), properties: { ...f.properties, id: featureId(f) } })) };
    const cells = uniqueCells(geometry.features.flatMap(f => geometryCells(f.geometry, terrain)), terrain);
    return { geometry, cells };
}
