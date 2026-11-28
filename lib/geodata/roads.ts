import type { RoadNetwork, RoadNode, RoadSegment } from '../../types/assessment';
import type { TerrainGrid } from '../../types/terrain';
import type { Geometry } from 'geojson';
import { project, projectedToCell, type XY } from './coordinates';
import { geometryCells } from './feature-grid';
import type { OsmData, OsmNode, OsmWay } from './overpass';
import { geography } from '../../config/geography';
const DRIVEABLE = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street', 'service', 'road']);
export function parseSpeed(value: string | undefined): number | null {
    if (!value)
        return null;
    const match = /^(\d+(?:\.\d+)?)\s*(mph|km\/h|kmh|kph)?$/i.exec(value.trim());
    if (!match)
        return null;
    const speed = Number(match[1]) * (match[2]?.toLowerCase() === 'mph' ? 1.609344 : 1);
    return speed > 0 ? speed : null;
}
function roadFlag(value: string | undefined): boolean {
    return value !== undefined && value !== 'no' && value !== '0' && value !== 'false';
}
function roadDirection(tags: Record<string, string>): {
    reverse: boolean;
    oneWay: boolean | null;
} {
    const v = tags.oneway;
    if (v === '-1')
        return { reverse: true, oneWay: true };
    if (v === 'yes' || v === '1' || v === 'true')
        return { reverse: false, oneWay: true };
    if (v === 'no' || v === '0' || v === 'false')
        return { reverse: false, oneWay: false };
    if (!v && (tags.junction === 'roundabout' || tags.highway === 'motorway'))
        return { reverse: false, oneWay: true };
    return { reverse: false, oneWay: v ? null : false };
}
export function buildRoadNetwork(raw: OsmData, terrain: TerrainGrid): RoadNetwork {
    const rawNodes = new Map(raw.elements.filter((e): e is OsmNode => e.type === 'node').map(n => [n.id, n]));
    const nodes = new Map<string, RoadNode>();
    const segments: RoadSegment[] = [];
    for (const way of raw.elements.filter((e): e is OsmWay => e.type === 'way')) {
        const tags = way.tags ?? {};
        if (!DRIVEABLE.has(tags.highway) || ['no', 'private'].includes(tags.motor_vehicle ?? tags.vehicle ?? tags.access ?? '') || ['reversible', 'alternating'].includes(tags.oneway ?? ''))
            continue;
        const direction = roadDirection(tags);
        // Consecutive OSM nodes are edges: real intersections share node IDs; shape nodes are harmless.
        for (let i = 1; i < way.nodes.length; i++) {
            let a = rawNodes.get(way.nodes[i - 1]), b = rawNodes.get(way.nodes[i]);
            if (!a || !b || a.id === b.id)
                continue;
            if (direction.reverse)
                [a, b] = [b, a];
            const geometry: [
                number,
                number
            ][] = [[a.lon, a.lat], [b.lon, b.lat]];
            const p = project(a.lon, a.lat), q = project(b.lon, b.lat);
            // Do not offer routes along segments with unmodelled endpoints outside the DEM.
            if (!projectedToCell(...p, terrain) || !projectedToCell(...q, terrain))
                continue;
            const gridCells = geometryCells({ type: 'LineString', coordinates: geometry }, terrain);
            if (!gridCells.length)
                continue;
            const lengthMetres = Math.hypot(q[0] - p[0], q[1] - p[1]);
            if (lengthMetres === 0)
                continue;
            const startNodeId = `osm:node:${a.id}`, endNodeId = `osm:node:${b.id}`;
            nodes.set(startNodeId, { id: startNodeId, latitude: a.lat, longitude: a.lon });
            nodes.set(endNodeId, { id: endNodeId, latitude: b.lat, longitude: b.lon });
            segments.push({ id: `osm:way:${way.id}:${i - 1}`, osmWayId: String(way.id), startNodeId, endNodeId, geometry: { type: 'LineString', coordinates: geometry }, lengthMetres, speedLimitKmh: parseSpeed(tags.maxspeed), roadType: tags.highway, oneWay: direction.oneWay, isBridge: roadFlag(tags.bridge), isTunnel: roadFlag(tags.tunnel), deckElevationMetres: null, gridCells });
        }
    }
    return { nodes: [...nodes.values()], segments };
}
// Spatial buckets avoid scanning the whole road network for every building.
export class RoadAccessIndex {
    private buckets = new Map<string, {
        node: RoadNode;
        point: XY;
    }[]>();
    private size = geography.maxAccessDistanceMetres;
    constructor(nodes: RoadNode[]) {
        for (const node of nodes) {
            const point = project(node.longitude, node.latitude), k = this.bucket(point);
            const list = this.buckets.get(k) ?? [];
            list.push({ node, point });
            this.buckets.set(k, list);
        }
    }
    private bucket([x, y]: XY) { return `${Math.floor(x / this.size)},${Math.floor(y / this.size)}`; }
    nearest(point: XY, limit = 1): string[] {
        const bx = Math.floor(point[0] / this.size), by = Math.floor(point[1] / this.size);
        const candidates: {
            id: string;
            distance: number;
        }[] = [];
        for (let x = bx - 1; x <= bx + 1; x++)
            for (let y = by - 1; y <= by + 1; y++) {
                for (const { node, point: p } of this.buckets.get(`${x},${y}`) ?? []) {
                    const distance = Math.hypot(p[0] - point[0], p[1] - point[1]);
                    if (distance <= this.size)
                        candidates.push({ id: node.id, distance });
                }
            }
        return candidates.sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id)).slice(0, limit).map(c => c.id);
    }
    forGeometry(geometry: Geometry, limit = 1): string[] {
        const points: XY[] = [];
        const visit = (value: unknown) => { if (!Array.isArray(value))
            return; if (typeof value[0] === 'number' && typeof value[1] === 'number')
            points.push(project(value[0], value[1]));
        else
            value.forEach(visit); };
        if (geometry.type === 'GeometryCollection')
            return [...new Set(geometry.geometries.flatMap(g => this.forGeometry(g, limit)))].slice(0, limit);
        visit(geometry.coordinates);
        if (!points.length)
            return [];
        // Sample vertices and a centroid proxy, avoiding a full nearest-neighbour scan for large polygons.
        const stride = Math.max(1, Math.ceil(points.length / 32));
        const sampled = points.filter((_, i) => i % stride === 0);
        const centre: XY = [points.reduce((a, p) => a + p[0], 0) / points.length, points.reduce((a, p) => a + p[1], 0) / points.length];
        return [...new Set([centre, ...sampled].flatMap(p => this.nearest(p, 1)))].slice(0, limit);
    }
}
