import type { RegionGeometry } from '../../types/geography';
import type { TerrainGrid } from '../../types/terrain';
import { project, type XY } from './coordinates';
import { rasterizeProjectedPolygons } from './rasterize';
export function rasterizeSelectedRegion(geometry: RegionGeometry, grid: Pick<TerrainGrid, 'origin' | 'rows' | 'columns' | 'cellSize'>): boolean[][] {
    const polygons: XY[][][] = geometry.features.flatMap(f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)
        .map(p => p.map(ring => ring.map(p => project(p[0], p[1])))));
    return rasterizeProjectedPolygons(polygons, grid);
}
