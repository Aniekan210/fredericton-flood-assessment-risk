import proj4 from 'proj4';
import type { BoundingBox } from '../../types/geography';
import type { GridCell, TerrainGrid } from '../../types/terrain';
import { geography } from '../../config/geography';
export const TERRAIN_CRS = geography.terrain.crs;
proj4.defs(TERRAIN_CRS, geography.terrain.projection);
export type XY = [
    number,
    number
];
export type ProjectedBounds = {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
};
export function project(lon: number, lat: number): XY {
    const [x, y] = proj4('EPSG:4326', TERRAIN_CRS, [lon, lat]);
    return [x, y];
}
export function unproject(x: number, y: number): XY {
    const [lon, lat] = proj4(TERRAIN_CRS, 'EPSG:4326', [x, y]);
    return [lon, lat];
}
// Sample edges too: a projected geographical rectangle is not exactly rectangular.
function perimeter(minX: number, minY: number, maxX: number, maxY: number, transform: (x: number, y: number) => XY) {
    const points: XY[] = [];
    for (let i = 0; i <= 32; i++) {
        const t = i / 32, x = minX + (maxX - minX) * t, y = minY + (maxY - minY) * t;
        points.push(transform(x, minY), transform(x, maxY), transform(minX, y), transform(maxX, y));
    }
    return { minX: Math.min(...points.map(p => p[0])), minY: Math.min(...points.map(p => p[1])), maxX: Math.max(...points.map(p => p[0])), maxY: Math.max(...points.map(p => p[1])) };
}
export function projectedBounds(b: BoundingBox, cellSize: number, bufferMetres: number): ProjectedBounds {
    const p = perimeter(b.west, b.south, b.east, b.north, project);
    return { minX: Math.floor((p.minX - bufferMetres) / cellSize) * cellSize,
        minY: Math.floor((p.minY - bufferMetres) / cellSize) * cellSize,
        maxX: Math.ceil((p.maxX + bufferMetres) / cellSize) * cellSize,
        maxY: Math.ceil((p.maxY + bufferMetres) / cellSize) * cellSize };
}
export function geographicBounds(b: ProjectedBounds): BoundingBox {
    const p = perimeter(b.minX, b.minY, b.maxX, b.maxY, unproject);
    return { west: p.minX, south: p.minY, east: p.maxX, north: p.maxY };
}
type GridGeometry = Pick<TerrainGrid, 'origin' | 'rows' | 'columns' | 'cellSize'>;
export function projectedToCell(x: number, y: number, grid: GridGeometry): GridCell | null {
    const row = Math.floor((grid.origin.y - y) / grid.cellSize);
    const col = Math.floor((x - grid.origin.x) / grid.cellSize);
    return row >= 0 && row < grid.rows && col >= 0 && col < grid.columns ? { row, col } : null;
}
export function geographicToCell(lon: number, lat: number, grid: GridGeometry): GridCell | null {
    return projectedToCell(...project(lon, lat), grid);
}
export function cellCentre(row: number, col: number, grid: GridGeometry): XY {
    return [grid.origin.x + (col + 0.5) * grid.cellSize, grid.origin.y - (row + 0.5) * grid.cellSize];
}
