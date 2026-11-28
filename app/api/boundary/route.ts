import { NextResponse } from 'next/server';
import type { RegionGeometry } from '../../../types/geography';

const SOURCE = 'https://services2.arcgis.com/iLWAxhpxafhOza2U/ArcGIS/rest/services/Municipal_Boundary/FeatureServer/0/query';

export async function GET() {
  const url = new URL(SOURCE);
  url.search = new URLSearchParams({
    where: '1=1',
    outFields: 'OBJECTID',
    returnGeometry: 'true',
    outSR: '4326',
    f: 'geojson',
  }).toString();

  try {
    const response = await fetch(url, {
      next: { revalidate: 28800 },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error(`Boundary service returned ${response.status}`);

    const data = await response.json();
    if (data.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
      throw new Error(data.error?.message ?? 'Expected a GeoJSON FeatureCollection');
    }
    const features = data.features.filter((f: { geometry?: { type?: string } }) =>
      f.geometry?.type === 'Polygon' || f.geometry?.type === 'MultiPolygon'
    );
    if (!features.length) throw new Error('No municipal polygons were returned');

    const boundary: RegionGeometry = { type: 'FeatureCollection', features };
    return NextResponse.json(boundary);
  } catch (error) {
    console.error('Fredericton boundary:', error);
    return NextResponse.json(
      { error: 'Municipal boundary unavailable. Retry before selecting a region.' },
      { status: 502 },
    );
  }
}
