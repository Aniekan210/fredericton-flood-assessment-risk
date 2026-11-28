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
assert.equal(JSON.stringify(input), original);
writeFileSync(new URL('./fixtures/sampleOutput.json', import.meta.url), JSON.stringify(result, null, 2));
console.log('All assessment tests passed.');
