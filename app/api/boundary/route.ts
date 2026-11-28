import { NextResponse } from 'next/server';
import type { RegionGeometry } from '../../../types/geography';
import { geography } from '../../../config/geography';
const SOURCE = geography.boundary.endpoint;
export async function GET() {
    const url = new URL(SOURCE);
    url.search = new URLSearchParams({
        where: geography.boundary.where,
        outFields: 'OBJECTID',
        returnGeometry: 'true',
        outSR: '4326',
        f: 'geojson',
    }).toString();
    try {
        const response = await fetch(url, {
            next: { revalidate: geography.cacheHours * 3600 },
            signal: AbortSignal.timeout(20000),
        });
        if (!response.ok)
            throw new Error(`Boundary service returned ${response.status}`);
        const data = await response.json();
        if (data.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
            throw new Error(data.error?.message ?? 'Expected a GeoJSON FeatureCollection');
        }
        const features = data.features.filter((f: {
            geometry?: {
                type?: string;
            };
        }) => f.geometry?.type === 'Polygon' || f.geometry?.type === 'MultiPolygon');
        if (!features.length)
            throw new Error('No municipal polygons were returned');
        const boundary: RegionGeometry = { type: 'FeatureCollection', features };
        return NextResponse.json(boundary);
    }
    catch (error) {
        console.error('Municipal boundary:', error);
        return NextResponse.json({ error: 'Municipal boundary unavailable. Retry before selecting a region.' }, { status: 502 });
    }
}
