import type { AssessmentInput, Warning } from './types';
export function validateInput(input: AssessmentInput) {
    const errors: string[] = [];
    const warnings: Warning[] = [];
    if (!input?.terrain || !input.rivers || !input.scenario || !input.region)
        return { valid: false, errors: ['Missing required input sections'], warnings };
    const { terrain, rivers, scenario, region } = input;
    const { rows, columns, elevations, cellSize } = terrain;
    if (!Number.isInteger(rows) || !Number.isInteger(columns) || rows <= 0 || columns <= 0)
        errors.push('Invalid terrain dimensions');
    if (!Array.isArray(elevations) || elevations.length !== rows || elevations.some(row => !Array.isArray(row) || row.length !== columns))
        errors.push('Invalid elevation grid');
    if (!Number.isFinite(cellSize) || cellSize <= 0)
        errors.push('Invalid cell size');
    if (!Number.isFinite(scenario.waterSurfaceElevationMetres))
        errors.push('Invalid water elevation');
    if (!terrain.verticalDatum || terrain.verticalDatum !== scenario.waterSurfaceVerticalDatum)
        errors.push('Incompatible vertical datum');
    const mask = region.selectedCellMask;
    if (!Array.isArray(mask) || mask.length !== rows || mask.some(row => !Array.isArray(row) || row.length !== columns || row.some(value => typeof value !== 'boolean')))
        errors.push('Invalid selected region mask');
    if (!Array.isArray(rivers.cells) || !rivers.cells.length)
        errors.push('Missing river seeds');
    else
        for (const cell of rivers.cells)
            if (!cell || !Number.isInteger(cell.row) || !Number.isInteger(cell.col) || cell.row < 0 || cell.row >= rows || cell.col < 0 || cell.col >= columns)
                errors.push('Invalid river cell');
    return { valid: errors.length === 0, errors, warnings };
}
