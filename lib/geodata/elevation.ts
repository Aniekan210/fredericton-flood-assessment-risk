import { geography } from '../../config/geography';
import { fromArrayBuffer } from 'geotiff';
import { QueryCache } from './cache';
import { geographicBounds, projectedBounds, TERRAIN_CRS, type ProjectedBounds } from './coordinates';
import { rasterizeSelectedRegion } from './grid';
import type { RegionSelection } from '../../types/geography';
import type { DatasetSource, TerrainGrid, TerrainResponse } from '../../types/terrain';
const SOURCE = geography.terrain.endpoint;
const NODATA = -9999;
const MAX_CELLS = geography.terrain.maxCells;
const cache = new QueryCache<{
    terrain: TerrainGrid;
    source: DatasetSource;
}>();
export class TerrainLimitError extends Error {
}
export function elevationUrl(bounds: ProjectedBounds, cellSize: number) {
    const columns = Math.round((bounds.maxX - bounds.minX) / cellSize), rows = Math.round((bounds.maxY - bounds.minY) / cellSize);
    if (rows < 1 || columns < 1 || rows > geography.terrain.maxRows || columns > geography.terrain.maxColumns || rows * columns > MAX_CELLS)
        throw new TerrainLimitError('Selection exceeds the terrain size limit. Choose a smaller area or a coarser grid.');
    const url = new URL(`${SOURCE}/exportImage`);
    url.search = new URLSearchParams({ bbox: [bounds.minX, bounds.minY, bounds.maxX, bounds.maxY].join(','), bboxSR: String(geography.terrain.wkid), imageSR: String(geography.terrain.wkid), size: `${columns},${rows}`, format: 'tiff', pixelType: 'F32', noData: String(NODATA), interpolation: 'RSP_NearestNeighbor', adjustAspectRatio: 'false', f: 'image' }).toString();
    return { url, rows, columns };
}
async function downloadTerrain(url: URL, bounds: ProjectedBounds, rows: number, columns: number, cellSize: number) {
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(45000) });
    if (!res.ok)
        throw new Error(`Elevation provider returned HTTP ${res.status}.`);
    const bytes = await res.arrayBuffer();
    const first = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 4));
    if (first.length < 4 || !((first[0] === 73 && first[1] === 73) || (first[0] === 77 && first[1] === 77)))
        throw new Error('Elevation provider did not return a TIFF. Check the export request and service availability.');
    const image = await (await fromArrayBuffer(bytes)).getImage();
    if (image.getWidth() !== columns || image.getHeight() !== rows)
        throw new Error('Elevation provider returned unexpected raster dimensions.');
    const keys = image.getGeoKeys();
    const projected = keys?.ProjectedCSTypeGeoKey;
    if (projected !== undefined && !geography.terrain.acceptedWkids.includes(Number(projected)) && projected !== 32767)
        throw new Error('Unexpected raster coordinate reference system.');
    if (keys?.GTRasterTypeGeoKey === 2)
        throw new Error('Expected area pixels, received point pixels.');
    const [minX, minY, maxX, maxY] = image.getBoundingBox();
    const [sx, sy] = image.getResolution();
    if ([minX - bounds.minX, minY - bounds.minY, maxX - bounds.maxX, maxY - bounds.maxY, sx - cellSize, sy + cellSize].some(v => !Number.isFinite(v) || Math.abs(v) > 0.01))
        throw new Error('Raster extent or pixel alignment does not match the requested grid.');
    const raster = await image.readRasters({ samples: [0], interleave: true });
    const nodata = image.getGDALNoData();
    let valid = 0;
    const elevations = Array.from({ length: rows }, (_, row) => Array.from({ length: columns }, (_, col) => {
        const v = Number(raster[row * columns + col]);
        // The requested sentinel and float32 extreme missing-data markers are not heights.
        if (!Number.isFinite(v) || v === NODATA || v === nodata || v <= -3e38 || v >= 3e38)
            return null;
        valid++;
        return v;
    }));
    if (!valid)
        throw new Error('Elevation provider returned no valid elevation cells for this region.');
    const terrain: TerrainGrid = { elevations, rows, columns, cellSize, origin: { x: minX, y: maxY }, crs: TERRAIN_CRS, verticalDatum: geography.terrain.verticalDatum, noDataValue: null };
    const source: DatasetSource = { dataset: 'Bare-earth digital elevation model', provider: geography.terrain.provider, referenceDate: null, retrievedAt: new Date().toISOString(), sourceUrl: url.toString() };
    return { terrain, source };
}
export async function getTerrainData(selection: RegionSelection, cellSize = geography.terrain.defaultResolution, bufferMetres = geography.defaultBufferMetres): Promise<TerrainResponse> {
    const bounds = projectedBounds(selection.selectedBounds, cellSize, bufferMetres);
    const { url, rows, columns } = elevationUrl(bounds, cellSize);
    const hit = await cache.get(url.toString(), () => downloadTerrain(url, bounds, rows, columns, cellSize), v => v.terrain.rows * v.terrain.columns);
    const { terrain, source } = hit.value;
    const mask = rasterizeSelectedRegion(selection.geometry, terrain);
    let selectedCells = 0, missingCells = 0, selectedMissingCells = 0, min = Infinity, max = -Infinity;
    for (let row = 0; row < rows; row++)
        for (let col = 0; col < columns; col++) {
            const selected = mask[row][col], v = terrain.elevations[row][col];
            if (selected)
                selectedCells++;
            if (v === null) {
                missingCells++;
                if (selected)
                    selectedMissingCells++;
            }
            else if (selected) {
                min = Math.min(min, v);
                max = Math.max(max, v);
            }
        }
    if (!selectedCells)
        throw new TerrainLimitError('The selection is smaller than the grid can represent. Choose a larger region or finer resolution.');
    return { region: { selectedBounds: selection.selectedBounds, processingBounds: geographicBounds(bounds), bufferMetres, selectedCellMask: mask }, terrain, metadata: { schemaVersion: '1.0', sources: [source] }, diagnostics: { cache: hit.cache, expiresAt: new Date(hit.expiresAt).toISOString(), selectedCells, missingCells, selectedMissingCells, minimumElevation: Number.isFinite(min) ? min : null, maximumElevation: Number.isFinite(max) ? max : null } };
}
