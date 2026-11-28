import type { BoundingBox } from './geography';
export type GridCell = {
    row: number;
    col: number;
};
export type TerrainGrid = {
    elevations: (number | null)[][];
    rows: number;
    columns: number;
    cellSize: number;
    origin: {
        x: number;
        y: number;
    };
    crs: string;
    verticalDatum: string;
    noDataValue: null;
};
export type AssessmentRegion = {
    selectedBounds: BoundingBox;
    processingBounds: BoundingBox;
    bufferMetres: number;
    selectedCellMask: boolean[][];
};
export type DatasetSource = {
    dataset: string;
    provider: string;
    referenceDate: string | null;
    retrievedAt: string;
    sourceUrl: string;
};
// Partial assessment input; other datasets and scenario are added later.
export type TerrainData = {
    region: AssessmentRegion;
    terrain: TerrainGrid;
    metadata: {
        schemaVersion: '1.0';
        sources: DatasetSource[];
    };
};
export type TerrainResponse = TerrainData & {
    diagnostics: {
        cache: 'HIT' | 'MISS' | 'SHARED';
        expiresAt: string;
        selectedCells: number;
        missingCells: number;
        selectedMissingCells: number;
        minimumElevation: number | null;
        maximumElevation: number | null;
    };
};
