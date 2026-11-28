import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { runAssessment } from './index';
import type { AssessmentInput } from './types';
const input: AssessmentInput = JSON.parse(readFileSync(new URL('./fixtures/syntheticInput.json', import.meta.url), 'utf8'));
const original = JSON.stringify(input);
const result = runAssessment(input);
if (result.status === 'FAILED') throw new Error(result.errors.join(', '));
assert.equal(result.summary.affectedAreaSqMetres, 2000);
assert.equal(result.summary.maximumFloodDepthMetres, 2);
assert.equal(result.summary.populationAtRisk, 90);
assert.equal(result.floodAssessment.floodDepthGrid[1][4], 0);
assert.equal(result.infrastructureAssessment.buildings.find(b => b.id === 'B1')?.status, 'DIRECTLY_AFFECTED');
assert.equal(result.infrastructureAssessment.buildings.find(b => b.id === 'B2')?.status, 'AVAILABLE');
assert.equal(result.infrastructureAssessment.buildings.find(b => b.id === 'S1')?.capacity, 40);
assert.equal(result.infrastructureAssessment.roads.find(r => r.id === 'R1')?.passable, false);
assert.equal(result.emergencyResponse.alternatives.length, 2);
for (const strategy of result.emergencyResponse.alternatives) {
    for (const resource of Object.values(strategy.resourceUtilization)) {
        assert.ok(resource.allocated >= 0);
        if (resource.available !== null) assert.ok(resource.allocated <= resource.available);
    }
    assert.ok(strategy.summary.peopleEvacuated <= 40);
    assert.ok(strategy.summary.peopleEvacuated <= 90);
}

// GeoJSON: every newly flooded cell has a closed geographic polygon.
const polygons = result.floodAssessment.affectedAreas;
assert.ok(polygons, 'Expected GeoJSON for the fixture CRS');
assert.equal(polygons.type, 'FeatureCollection');
assert.equal(polygons.features.length, result.floodAssessment.floodedCells.length);
assert.equal(polygons.features.filter(f => f.properties.insideSelectedRegion).length, 5);
for (const feature of polygons.features) {
    const ring = feature.geometry.coordinates[0];
    assert.equal(ring.length, 5);
    assert.deepEqual(ring[0], ring[4]);
    assert.ok(feature.properties.depthMetres > 0);
    for (const [longitude, latitude] of ring) {
        assert.ok(longitude > -67 && longitude < -66);
        assert.ok(latitude > 45 && latitude < 46);
    }
}
// Reference coordinate independently obtained using PROJ (EPSG:32619 → EPSG:4326).
const firstPolygon = polygons.features.find(f => f.id === 'flood-0-1');
assert.ok(firstPolygon);
const [lon, lat] = firstPolygon.geometry.coordinates[0][0];
assert.ok(Math.abs(lon - -66.41986749000182) < 0.000001);
assert.ok(Math.abs(lat - 45.934255492125835) < 0.000001);

// A missing projection must not be mistaken for an empty flood extent.
const unsupported = runAssessment({ ...input, terrain: { ...input.terrain, crs: 'EPSG:999999' } });
if (unsupported.status === 'FAILED') throw new Error('Unexpected assessment failure');
assert.equal(unsupported.floodAssessment.affectedAreas, null);
assert.ok(unsupported.warnings.some(w => w.code === 'FLOOD_GEOJSON_UNAVAILABLE'));

assert.equal(JSON.stringify(input), original);
writeFileSync(new URL('./fixtures/sampleOutput.json', import.meta.url), JSON.stringify(result, null, 2));
console.log('All assessment tests passed.');
