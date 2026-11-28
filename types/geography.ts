import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';
// WGS84 degrees. Keep named fields because APIs use different coordinate orders.
export type BoundingBox = {
    north: number;
    south: number;
    east: number;
    west: number;
};
export type RegionGeometry = FeatureCollection<Polygon | MultiPolygon>;
// UI/data-pipeline contract. The engine's selectedCellMask is created later
// when we know the elevation grid's projected coordinates and dimensions.
export type RegionSelection = {
    mode: 'city' | 'custom';
    selectedBounds: BoundingBox;
    geometry: RegionGeometry;
};
