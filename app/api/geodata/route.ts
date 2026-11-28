import { geography } from '../../../config/geography';
import { NextResponse } from 'next/server';
import { bbox } from '@turf/turf';
import type { RegionSelection } from '../../../types/geography';
import { TerrainLimitError } from '../../../lib/geodata/elevation';
import { getGeographicalData } from '../../../lib/geodata';
export async function POST(req: Request) {
    let selection: RegionSelection, cellSize: number, bufferMetres: number;
    try {
        const data = await req.json();
        selection = data.selection;
        cellSize = data.cellSize ?? geography.terrain.defaultResolution;
        bufferMetres = data.bufferMetres ?? geography.defaultBufferMetres;
        if (!['city', 'custom'].includes(selection?.mode) || selection?.geometry?.type !== 'FeatureCollection' || !selection.geometry.features.length || selection.geometry.features.some(f => !['Polygon', 'MultiPolygon'].includes(f.geometry?.type)))
            throw new Error('Invalid polygon selection.');
        const [west, south, east, north] = bbox(selection.geometry, { recompute: true });
        if (![west, south, east, north].every(Number.isFinite) || west >= east || south >= north || west < geography.bounds.west || east > geography.bounds.east || south < geography.bounds.south || north > geography.bounds.north)
            throw new Error('Selection must be within the configured region.');
        if (!geography.terrain.resolutions.includes(cellSize) || !Number.isInteger(bufferMetres) || bufferMetres < 0 || bufferMetres > geography.maxBufferMetres)
            throw new Error('Invalid grid resolution or buffer.');
        selection = { ...selection, selectedBounds: { west, south, east, north } };
    }
    catch (error) {
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid input.' }, { status: 400 });
    }
    if (req.headers.get('accept')?.includes('application/x-ndjson')) {
        const encoder = new TextEncoder();
        let cancelled = false;
        const stream = new ReadableStream<Uint8Array>({
            start(controller) {
                const send = (event: unknown) => {
                    if (!cancelled) controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
                };
                void getGeographicalData(selection, cellSize, bufferMetres, message => send({ type: 'progress', message }))
                    .then(result => send({ type: 'result', result }))
                    .catch(error => { console.error('Geodata:', error); send({ type: 'error', message: error instanceof Error ? error.message : 'Geographical data retrieval failed.' }); })
                    .finally(() => { if (!cancelled) controller.close(); });
            },
            cancel() { cancelled = true; },
        });
        return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' } });
    }
    try {
        return NextResponse.json(await getGeographicalData(selection, cellSize, bufferMetres), { headers: { 'Cache-Control': 'no-store' } });
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'Geographical data retrieval failed.';
        console.error('Geodata:', error);
        return NextResponse.json({ error: message }, { status: error instanceof TerrainLimitError ? 422 : 502 });
    }
}
