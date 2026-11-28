import osmtogeojson from 'osmtogeojson';
import type { FeatureCollection } from 'geojson';
import { geography } from '../../config/geography';
import type { BoundingBox } from '../../types/geography';
import type { DatasetSource } from '../../types/terrain';
import { QueryCache } from './cache';
import { createOverpassClient } from './overpass-client';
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
    return `[out:json][timeout:20];(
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
const client = createOverpassClient({
    ...geography.overpass,
    userAgent: process.env.OSM_USER_AGENT?.trim() || geography.overpass.userAgent,
});
export async function getOsmData(bounds: BoundingBox) {
    const query = overpassQuery(bounds);
    return cache.get(JSON.stringify([geography.overpass.endpoints, query]), async () => {
        const { raw, endpoint } = await client.query(query);
        return {
            raw,
            source: {
                dataset: 'Roads, waterways, buildings and candidate facilities',
                provider: 'OpenStreetMap contributors (Overpass)',
                referenceDate: raw.osm3s?.timestamp_osm_base ?? null,
                retrievedAt: new Date().toISOString(),
                sourceUrl: endpoint,
            },
        };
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
