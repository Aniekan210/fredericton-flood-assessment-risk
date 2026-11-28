import { classifyFloodDepth } from './config';
import type { AssessmentInput, Cell, Warning } from './types';
export function assessFlood(input: AssessmentInput) {
    const { terrain, rivers, scenario, region } = input;
    const { rows, columns, elevations, cellSize, noDataValue } = terrain;
    const waterLevel = scenario.waterSurfaceElevationMetres;
    const warnings: Warning[] = [];
    const valid = (value: number | null): value is number => value !== null && Number.isFinite(value) && value !== noDataValue;
    const depthGrid = elevations.map(row => row.map(value => valid(value) ? 0 as number | null : null));
    const visited = elevations.map(row => row.map(() => false));
    const riverMask = elevations.map(row => row.map(() => false));
    const queue: Cell[] = [];
    // Enqueue each reachable cell once. Equal elevations permit connectivity but have zero depth.
    function visit(row: number, col: number) {
        if (row < 0 || col < 0 || row >= rows || col >= columns || visited[row][col])
            return;
        const elevation = elevations[row][col];
        if (!valid(elevation) || elevation > waterLevel)
            return;
        visited[row][col] = true;
        depthGrid[row][col] = waterLevel - elevation;
        queue.push({ row, col });
    }
    for (const { row, col } of rivers.cells) {
        riverMask[row][col] = true;
        visit(row, col);
    }
    for (let head = 0; head < queue.length; head++) {
        const { row, col } = queue[head];
        visit(row - 1, col);
        visit(row + 1, col);
        visit(row, col - 1);
        visit(row, col + 1);
    }
    let affectedCells = 0, selectedLandCells = 0, selectedUnknownCells = 0, maximumFloodDepthMetres = 0;
    const floodedCells = [];
    for (let row = 0; row < rows; row++)
        for (let col = 0; col < columns; col++) {
            if (riverMask[row][col])
                continue;
            const depth = depthGrid[row][col];
            const insideSelectedRegion = region.selectedCellMask[row][col];
            if (depth !== null && depth > 0)
                floodedCells.push({ row, col, depthMetres: depth, severity: classifyFloodDepth(depth), insideSelectedRegion });
            if (!insideSelectedRegion)
                continue;
            selectedLandCells++;
            if (depth === null)
                selectedUnknownCells++;
            else if (depth > 0) {
                affectedCells++;
                maximumFloodDepthMetres = Math.max(maximumFloodDepthMetres, depth);
            }
        }
    function warn(code: string, message: string) { warnings.push({ code, message, severity: 'WARNING', module: 'flood', featureIds: [] }); }
    if (!queue.length)
        warn('NO_VALID_RIVER_SEEDS', 'No river cells can initiate propagation.');
    if (depthGrid.some(row => row.includes(null)))
        warn('UNKNOWN_TERRAIN', 'Missing elevations may underestimate flooding.');
    if (floodedCells.some(({ row, col }) => row === 0 || col === 0 || row === rows - 1 || col === columns - 1))
        warn('PROCESSING_BOUNDARY_REACHED', 'Consider increasing the processing buffer.');
    return { affectedCells, affectedAreaSqMetres: affectedCells * cellSize ** 2, affectedAreaPercentage: selectedLandCells ? 100 * affectedCells / selectedLandCells : null, maximumFloodDepthMetres, selectedUnknownCells, floodedCells, floodDepthGrid: depthGrid, floodSeverityGrid: depthGrid.map(row => row.map(classifyFloodDepth)), gridMetadata: { rows, columns, cellSize, origin: { ...terrain.origin }, crs: terrain.crs, verticalDatum: terrain.verticalDatum, noDataValue: null }, warnings };
}
export type FloodResult = ReturnType<typeof assessFlood>;
