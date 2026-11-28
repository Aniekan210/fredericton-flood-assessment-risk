import type { FeatureCollection, Polygon, MultiPolygon } from 'geojson';
import type { BoundingBox } from '../../types/geography';
import type { Community } from '../../types/assessment';
import type { DatasetSource, TerrainGrid } from '../../types/terrain';
import { geography } from '../../config/geography';
import { QueryCache } from './cache';
import { fullPolygonArea, polygonCells } from './feature-grid';
import type { RoadAccessIndex } from './roads';
type CensusFeatures = FeatureCollection<Polygon | MultiPolygon, Record<string, unknown>>;
const cache = new QueryCache<{
    features: CensusFeatures;
    source: DatasetSource;
}>(8, 10000);
export async function getPopulationData(bounds: BoundingBox) {
    const p = geography.population;
    const params = new URLSearchParams({ where: p.where, geometry: [bounds.west, bounds.south, bounds.east, bounds.north].join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', returnGeometry: 'true', outFields: [p.idField, p.populationField, p.objectIdField].join(','), orderByFields: `${p.objectIdField} ASC`, f: 'geojson', resultRecordCount: String(p.pageSize) });
    return cache.get(`${p.endpoint}?${params}`, async () => {
        const features: CensusFeatures['features'] = [];
        const ids = new Set<string>();
        let complete = false;
        for (let page = 0; page < p.maxPages; page++) {
            const url = new URL(p.endpoint);
            url.search = params.toString();
            url.searchParams.set('resultOffset', String(page * p.pageSize));
            const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
            if (!response.ok)
                throw new Error(`Population service HTTP ${response.status}`);
            const data = await response.json();
            if (data.type !== 'FeatureCollection' || !Array.isArray(data.features))
                throw new Error(data.error?.message ?? 'Invalid census GeoJSON');
            for (const feature of data.features) {
                if (!['Polygon', 'MultiPolygon'].includes(feature.geometry?.type))
                    continue;
                const id = feature.properties?.[p.idField];
                if (id == null)
                    throw new Error('Census record has no identifier.');
                if (ids.has(String(id)))
                    throw new Error('Census pagination repeated a feature.');
                ids.add(String(id));
                features.push(feature);
            }
            if (data.features.length < p.pageSize && !data.exceededTransferLimit && !data.properties?.exceededTransferLimit) {
                complete = true;
                break;
            }
        }
        if (!complete)
            throw new Error('Population query exceeded its pagination limit. Choose a smaller area.');
        if (!features.length)
            throw new Error('No census polygons returned. Check the population provider coverage.');
        return { features: { type: 'FeatureCollection' as const, features }, source: { dataset: 'Census dissemination areas and population', provider: p.provider, referenceDate: String(p.referenceYear), retrievedAt: new Date().toISOString(), sourceUrl: p.endpoint } };
    }, item => item.features.features.length);
}
export function buildCommunities(features: CensusFeatures, terrain: TerrainGrid, access: RoadAccessIndex): Community[] {
    const p = geography.population;
    const communities: Community[] = [];
    for (const feature of features.features) {
        const boundary = feature.geometry;
        const gridCells = polygonCells(boundary, terrain, true);
        if (!gridCells.length)
            continue;
        const raw = feature.properties[p.populationField];
        const population = typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 ? raw : null;
        const id = `census:${p.referenceYear}:${feature.properties[p.idField]}`;
        communities.push({ id, name: `Census area ${feature.properties[p.idField]}`, population, boundary, populationReferenceYear: p.referenceYear, totalAreaSqMetres: fullPolygonArea(boundary), vulnerability: { elderlyPopulation: null, childPopulation: null, limitedMobilityPopulation: null }, gridCells, accessNodeIds: access.forGeometry(boundary, 8) });
    }
    return communities;
}
