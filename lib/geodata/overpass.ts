import osmtogeojson from 'osmtogeojson';
import type { FeatureCollection } from 'geojson';
import { geography } from '../../config/geography';
import type { BoundingBox } from '../../types/geography';
import type { DatasetSource } from '../../types/terrain';
import { QueryCache } from './cache';
export type Tags = Record<string, string>;
export type OsmNode = {
    type: 'node';
    id: number;
    lat: number;
    lon: number;
    tags?: Tags;
};
export type OsmWay = {
    type: 'way';
    id: number;
    nodes: number[];
    tags?: Tags;
};
export type OsmRelation = {
    type: 'relation';
    id: number;
    tags?: Tags;
    members?: unknown[];
};
export type OsmData = {
    elements: (OsmNode | OsmWay | OsmRelation)[];
    remark?: string;
    osm3s?: {
        timestamp_osm_base?: string;
    };
};
const cache = new QueryCache<{
    raw: OsmData;
    source: DatasetSource;
}>(4, 500000);
export function overpassQuery(bounds: BoundingBox): string {
    const b = `${bounds.south},${bounds.west},${bounds.north},${bounds.east}`;
    return `[out:json][timeout:60];(
    way["highway"](${b});
    nwr["building"](${b});
    nwr["waterway"="river"](${b});
    nwr["natural"="water"]["water"="river"](${b});
    nwr["waterway"="riverbank"](${b});
    nwr["amenity"~"^(hospital|clinic|shelter|fire_station|police|school|community_centre)$"](${b});
    nwr["emergency"="assembly_point"](${b});
    nwr["man_made"~"^(water_works|wastewater_plant)$"](${b});
    nwr["shop"~"^(supermarket|wholesale)$"](${b});
  );out body; >>; out skel qt;`;
}
export async function getOsmData(bounds: BoundingBox) {
    const query = overpassQuery(bounds);
    return cache.get(JSON.stringify([geography.overpass.endpoints, query]), async () => {
        const failures: string[] = [];
        for (const endpoint of geography.overpass.endpoints) {
            try {
                const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ data: query }), cache: 'no-store', signal: AbortSignal.timeout(65000) });
                if (!response.ok)
                    throw new Error(`HTTP ${response.status}`);
                const raw = await response.json() as OsmData;
                if (!Array.isArray(raw.elements) || raw.remark)
                    throw new Error(raw.remark ?? 'Invalid OSM response');
                return { raw, source: { dataset: 'Roads, waterways, buildings and candidate facilities', provider: 'OpenStreetMap contributors (Overpass)', referenceDate: raw.osm3s?.timestamp_osm_base ?? null, retrievedAt: new Date().toISOString(), sourceUrl: endpoint } };
            }
            catch (error) {
                failures.push(`${endpoint}: ${error instanceof Error ? error.message : String(error)}`);
            }
        }
        throw new Error(`OpenStreetMap data unavailable. ${failures.join('; ')}`);
    }, item => item.raw.elements.length);
}
// Duplicate elements can occur after recursive member retrieval; retain the richer record.
export function normalizeOsm(raw: OsmData): OsmData {
    const elements = new Map<string, OsmData['elements'][number]>();
    for (const element of raw.elements) {
        const id = `${element.type}/${element.id}`;
        const prior = elements.get(id);
        elements.set(id, prior ? { ...prior, ...element, tags: element.tags ?? prior.tags } as typeof element : element);
    }
    return { ...raw, elements: [...elements.values()] };
}
export function osmFeatures(raw: OsmData): FeatureCollection {
    return osmtogeojson(raw as Parameters<typeof osmtogeojson>[0]) as FeatureCollection;
}
