type XY = [
    number,
    number
];
type GridGeometry = {
    origin: {
        x: number;
        y: number;
    };
    rows: number;
    columns: number;
    cellSize: number;
};
// Cell-centre rule; scanline parity includes holes; OR separate polygons.
export function rasterizeProjectedPolygons(polygons: XY[][][], grid: GridGeometry): boolean[][] {
    const mask = Array.from({ length: grid.rows }, () => Array<boolean>(grid.columns).fill(false));
    const s = grid.cellSize;
    for (const polygon of polygons) {
        for (let row = 0; row < grid.rows; row++) {
            const y = grid.origin.y - (row + 0.5) * s;
            const xs: number[] = [];
            for (const ring of polygon)
                for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
                    const [ax, ay] = ring[j], [bx, by] = ring[i];
                    if ((ay > y) !== (by > y))
                        xs.push(ax + (y - ay) * (bx - ax) / (by - ay));
                }
            xs.sort((a, b) => a - b);
            for (let i = 0; i + 1 < xs.length; i += 2) {
                const first = Math.max(0, Math.ceil((xs[i] - grid.origin.x) / s - 0.5));
                const end = Math.min(grid.columns, Math.ceil((xs[i + 1] - grid.origin.x) / s - 0.5));
                for (let col = first; col < end; col++)
                    mask[row][col] = true;
            }
        }
    }
    return mask;
}
