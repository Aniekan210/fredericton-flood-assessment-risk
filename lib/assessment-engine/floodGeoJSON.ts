import proj4 from 'proj4';
import type { AssessmentInput, Severity, Warning } from './types';
import type { FloodResult } from './flood';

type Position = [number, number];

export interface FloodFeatureCollection {
    type: 'FeatureCollection';
    features: {
        type: 'Feature';
        id: string;
        geometry: { type: 'Polygon'; coordinates: Position[][] };
        properties: {
            row: number;
            col: number;
            depthMetres: number;
            severity: Severity;
            insideSelectedRegion: boolean;
        };
    }[];
}

// EPSG definitions for commonly used New Brunswick terrain projections.
// WGS84 UTM and Web Mercator are also supported by proj4.
proj4.defs('EPSG:2953', '+proj=sterea +lat_0=46.5 +lon_0=-66.5 +k=0.999912 +x_0=2500000 +y_0=7500000 +ellps=GRS80 +units=m +no_defs');
proj4.defs('EPSG:2036', '+proj=sterea +lat_0=46.5 +lon_0=-66.5 +k=0.999912 +x_0=2500000 +y_0=7500000 +ellps=GRS80 +units=m +no_defs');
proj4.defs('EPSG:26919', '+proj=utm +zone=19 +datum=NAD83 +units=m +no_defs');
proj4.defs('EPSG:32619', '+proj=utm +zone=19 +datum=WGS84 +units=m +no_defs');

export function createFloodGeoJSON(
    terrain: AssessmentInput['terrain'],
    floodedCells: FloodResult['floodedCells']
): { affectedAreas: FloodFeatureCollection | null; warnings: Warning[] } {
    const affectedAreas: FloodFeatureCollection = {
        type: 'FeatureCollection',
        features: []
    };

    if (floodedCells.length === 0) {
        return { affectedAreas, warnings: [] };
    }

    try {
        const { origin, cellSize } = terrain;
        const crs = terrain.crs.trim().toUpperCase();
        if (!Number.isFinite(origin.x) || !Number.isFinite(origin.y)) {
            throw new Error('Invalid terrain origin');
        }
        if (crs === 'EPSG:4326' || !proj4.defs(crs)) {
            throw new Error(`Unsupported projected CRS: ${crs}`);
        }
        const transform = proj4(crs, 'EPSG:4326');

        function toPosition(x: number, y: number): Position {
            const [longitude, latitude] = transform.forward([x, y]);
            if (!Number.isFinite(longitude) || !Number.isFinite(latitude) ||
                Math.abs(longitude) > 180 || Math.abs(latitude) > 90) {
                throw new Error('Invalid transformed coordinates');
            }
            // GeoJSON always uses longitude, latitude in that order.
            return [longitude, latitude];
        }

        for (const cell of floodedCells) {
            // Origin is the outer top-left corner. Rows increase southwards.
            const west = origin.x + cell.col * cellSize;
            const east = west + cellSize;
            const north = origin.y - cell.row * cellSize;
            const south = north - cellSize;

            // Counterclockwise exterior ring, closed by repeating its first point.
            const first = toPosition(west, south);
            const ring = [
                first,
                toPosition(east, south),
                toPosition(east, north),
                toPosition(west, north),
                first
            ];

            affectedAreas.features.push({
                type: 'Feature',
                id: `flood-${cell.row}-${cell.col}`,
                geometry: { type: 'Polygon', coordinates: [ring] },
                properties: { ...cell }
            });
        }

        return { affectedAreas, warnings: [] };
    } catch (error) {
        // A projection failure should not discard the numerical assessment.
        return {
            affectedAreas: null,
            warnings: [{
                code: 'FLOOD_GEOJSON_UNAVAILABLE',
                severity: 'WARNING',
                module: 'flood',
                featureIds: [],
                message: error instanceof Error ? error.message : String(error)
            }]
        };
    }
}
