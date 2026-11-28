import polygonClipping from 'polygon-clipping';
import type { Geometry, Position, Polygon, MultiPolygon } from 'geojson';
import type { GridCell, TerrainGrid } from '../../types/terrain';
import { project, projectedToCell, type XY } from './coordinates';
import { rasterizeProjectedPolygons } from './rasterize';
type Grid = Pick<TerrainGrid, 'rows' | 'columns' | 'origin' | 'cellSize'>;
type Coverage = GridCell & {
    coverageFraction: number;
};
const key = (c: GridCell, grid: Grid) => c.row * grid.columns + c.col;
const fromKey = (k: number, grid: Grid): GridCell => ({ row: Math.floor(k / grid.columns), col: k % grid.columns });
const xy = (p: Position): XY => project(p[0], p[1]);
// Intersect a segment with each horizontal grid strip, then include every column it crosses.
export function lineCells(points: XY[], grid: Grid): GridCell[] {
    const found = new Set<number>();
    const s = grid.cellSize;
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const x0 = (a[0] - grid.origin.x) / s, x1 = (b[0] - grid.origin.x) / s;
        const y0 = (grid.origin.y - a[1]) / s, y1 = (grid.origin.y - b[1]) / s;
        const dy = y1 - y0, dx = x1 - x0;
        const first = Math.max(0, Math.floor(Math.min(y0, y1) - 1e-9));
        const last = Math.min(grid.rows - 1, Math.floor(Math.max(y0, y1) + 1e-9));
        for (let row = first; row <= last; row++) {
            let t0 = 0, t1 = 1;
            if (Math.abs(dy) > 1e-12) {
                const tA = (row - y0) / dy, tB = (row + 1 - y0) / dy;
                t0 = Math.max(0, Math.min(tA, tB));
                t1 = Math.min(1, Math.max(tA, tB));
                if (t0 > t1 + 1e-9)
                    continue;
            }
            const left = Math.max(0, Math.floor(Math.min(x0 + dx * t0, x0 + dx * t1) - 1e-9));
            const right = Math.min(grid.columns - 1, Math.floor(Math.max(x0 + dx * t0, x0 + dx * t1) + 1e-9));
            for (let col = left; col <= right; col++)
                found.add(row * grid.columns + col);
        }
    }
    return [...found].sort((a, b) => a - b).map(k => fromKey(k, grid));
}
function ringArea(ring: XY[]): number {
    if (!ring.length)
        return 0;
    const [ox, oy] = ring[0];
    let sum = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        sum += (ring[j][0] - ox) * (ring[i][1] - oy) - (ring[i][0] - ox) * (ring[j][1] - oy);
    }
    return Math.abs(sum) / 2;
}
function polygonArea(polygon: XY[][]): number {
    return Math.max(0, ringArea(polygon[0] ?? []) - polygon.slice(1).reduce((sum, ring) => sum + ringArea(ring), 0));
}
function projectedPolygons(geometry: Polygon | MultiPolygon): XY[][][] {
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    return polygons.map(polygon => polygon.map(ring => ring.map(xy)));
}
export function fullPolygonArea(geometry: Polygon | MultiPolygon): number {
    return projectedPolygons(geometry).reduce((sum, polygon) => sum + polygonArea(polygon), 0);
}
function windowFor(polygon: XY[][], grid: Grid): {
    firstRow: number;
    lastRow: number;
    firstCol: number;
    lastCol: number;
} {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of polygon[0] ?? []) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
    }
    const s = grid.cellSize;
    return { firstRow: Math.max(0, Math.floor((grid.origin.y - maxY) / s)), lastRow: Math.min(grid.rows - 1, Math.floor((grid.origin.y - minY) / s)), firstCol: Math.max(0, Math.floor((minX - grid.origin.x) / s)), lastCol: Math.min(grid.columns - 1, Math.floor((maxX - grid.origin.x) / s)) };
}
// Interior cells have full coverage. Only boundary cells require polygon clipping.
export function polygonCells(geometry: Polygon | MultiPolygon, grid: Grid, fractions = false): Coverage[] {
    const found = new Map<number, number>();
    const s = grid.cellSize;
    for (const polygon of projectedPolygons(geometry)) {
        const { firstRow, lastRow, firstCol, lastCol } = windowFor(polygon, grid);
        if (firstRow > lastRow || firstCol > lastCol)
            continue;
        const local = { origin: { x: grid.origin.x + firstCol * s, y: grid.origin.y - firstRow * s }, rows: lastRow - firstRow + 1, columns: lastCol - firstCol + 1, cellSize: s };
        const inside = rasterizeProjectedPolygons([polygon], local);
        const boundary = new Set(polygon.flatMap(ring => lineCells(ring, grid)).map(cell => key(cell, grid)));
        for (let r = 0; r < local.rows; r++)
            for (let c = 0; c < local.columns; c++) {
                const row = r + firstRow, col = c + firstCol, k = row * grid.columns + col;
                if (!inside[r][c] && !boundary.has(k))
                    continue;
                let coverage = 1;
                if (fractions && boundary.has(k)) {
                    const x = grid.origin.x + col * s, y = grid.origin.y - row * s;
                    const square: XY[][] = [[[x, y], [x + s, y], [x + s, y - s], [x, y - s], [x, y]]];
                    const intersection = polygonClipping.intersection(polygon, square);
                    coverage = intersection.reduce((sum, p) => sum + polygonArea(p), 0) / (s * s);
                }
                if (coverage > 1e-10)
                    found.set(k, Math.min(1, (found.get(k) ?? 0) + coverage));
            }
    }
    return [...found].sort(([a], [b]) => a - b).map(([k, coverageFraction]) => ({ ...fromKey(k, grid), coverageFraction }));
}
export function geometryCells(geometry: Geometry, grid: Grid): GridCell[] {
    switch (geometry.type) {
        case 'Point': {
            const cell = projectedToCell(...xy(geometry.coordinates), grid);
            return cell ? [cell] : [];
        }
        case 'MultiPoint': return uniqueCells(geometry.coordinates.flatMap(p => geometryCells({ type: 'Point', coordinates: p }, grid)), grid);
        case 'LineString': return lineCells(geometry.coordinates.map(xy), grid);
        case 'MultiLineString': return uniqueCells(geometry.coordinates.flatMap(line => lineCells(line.map(xy), grid)), grid);
        case 'Polygon':
        case 'MultiPolygon': return polygonCells(geometry, grid).map(({ row, col }) => ({ row, col }));
        case 'GeometryCollection': return uniqueCells(geometry.geometries.flatMap(g => geometryCells(g, grid)), grid);
    }
}
export function uniqueCells(cells: GridCell[], grid: Grid): GridCell[] {
    return [...new Set(cells.map(c => key(c, grid)))].sort((a, b) => a - b).map(k => fromKey(k, grid));
}
