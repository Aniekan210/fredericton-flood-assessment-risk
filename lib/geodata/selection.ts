import { area, bbox, bboxPolygon, featureCollection, intersect, union } from '@turf/turf';
import type { Feature, MultiPolygon, Polygon } from 'geojson';
import type { BoundingBox, RegionGeometry, RegionSelection } from '../../types/geography';
type PolygonFeature = Feature<Polygon | MultiPolygon>;
// Dissolve municipal parts first: intersecting all parts at once would require
// the rectangle to overlap every part, rather than any part of the city.
export function mergeBoundary(boundary: RegionGeometry): RegionGeometry {
    if (!boundary.features.length)
        throw new Error('Municipal boundary has no polygons.');
    if (boundary.features.length === 1)
        return boundary;
    const merged = union(boundary);
    if (!merged)
        throw new Error('Could not merge municipal polygons.');
    return featureCollection([merged]);
}
function makeSelection(mode: RegionSelection['mode'], feature: PolygonFeature): RegionSelection {
    const geometry = featureCollection([feature]);
    const [west, south, east, north] = bbox(geometry, { recompute: true });
    return { mode, selectedBounds: { north, south, east, west }, geometry };
}
export function citySelection(boundary: RegionGeometry): RegionSelection {
    return makeSelection('city', boundary.features[0]);
}
export function clipSelection(boundary: RegionGeometry, rectangle: BoundingBox): RegionSelection | null {
    if (rectangle.south >= rectangle.north || rectangle.west >= rectangle.east)
        return null;
    const box = bboxPolygon([rectangle.west, rectangle.south, rectangle.east, rectangle.north]);
    const clipped = intersect(featureCollection([boundary.features[0], box]));
    return clipped && area(clipped) > 0 ? makeSelection('custom', clipped) : null;
}
export function selectionAreaKm2(selection: RegionSelection): number {
    return area(selection.geometry) / 1000000;
}
