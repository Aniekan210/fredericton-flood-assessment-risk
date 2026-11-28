const { test } = require('node:test');
const assert = require('node:assert/strict');
const sample = require('./fixtures/worker-sample.json');
const { readWorkerOutput, responseStrategies } = require('../lib/assessment-ui/worker-output.ts');
const { presentResponse, impactIds } = require('../lib/assessment-ui/presentation.ts');
const copy = () => structuredClone(sample);
function fixtureInput() {
  return {
    terrain: sample.floodAssessment.gridMetadata,
    communities: sample.floodAssessment.affectedCommunities.map(c => ({id:c.id,name:c.name,boundary:c.geometry})),
    infrastructure: {features: sample.infrastructureAssessment.buildings.map(b => ({geometry:b.geometry,properties:{id:b.id,name:b.name}}))},
    roads: {nodes:[{id:'N4',longitude:-66.41847,latitude:45.93377}]},
    scenario:{resourceLocations:[{id:'depot',nodeId:'N4'}]}
  };
}
test('accepts the actual supplied engine sample without mutating it', () => {
  const value = copy(); const before = JSON.stringify(value);
  const result = readWorkerOutput(value, fixtureInput());
  assert.equal(result.summary.populationAtRisk,90);
  assert.equal(result.summary.affectedAreaSqMetres,2000);
  assert.equal(JSON.stringify(value),before);
  assert.deepEqual([...impactIds(result.infrastructureAssessment.blockedRoads)],['R1']);
});
test('a FAILED result does not become a renderable successful session', () => {
  assert.throws(()=>readWorkerOutput({status:'FAILED',errors:['Datum mismatch'],warnings:[],assumptions:[]}), /Datum mismatch/);
});
test('supports null flood polygons and rejects malformed envelopes', () => {
  const value=copy(); value.floodAssessment.affectedAreas=null;
  assert.equal(readWorkerOutput(value).floodAssessment.affectedAreas,null);
  assert.throws(()=>readWorkerOutput({status:'PARTIAL'}), /incompatible/);
});
test('detects mismatched coordinate systems and grid dimensions', () => {
  const input=fixtureInput(); input.terrain={...input.terrain,crs:'EPSG:2953'};
  assert.throws(()=>readWorkerOutput(copy(),input),/not aligned/);
});
test('primary strategy does not appear twice', () => {
  assert.deepEqual(responseStrategies(sample.emergencyResponse).map(a=>a.id),['MAXIMUM_COVERAGE']);
});
test('infeasible response actions retain zero allocations and have no invented routes', () => {
  const result=presentResponse(sample.emergencyResponse,fixtureInput());
  assert.equal(result.sections.length,4);
  assert.ok(result.sections.every(s=>s.actions.every(a=>a.action.status==='INFEASIBLE')));
  assert.ok(result.features.features.every(f=>f.properties.role!=='route'));
  assert.match(result.sections[0].actions[0].text,/No route established/);
  assert.match(result.sections[3].actions[0].text,/reserved \(delivery not confirmed\)/);
});
test('deployment references resolve to resource road nodes, not facility IDs', () => {
  const plan=copy().emergencyResponse; plan.rescue[0].deploymentLocationId='depot';
  const result=presentResponse(plan,fixtureInput());
  const point=result.features.features.find(f=>f.id==='deployment:depot');
  assert.deepEqual(point.geometry,{type:'Point',coordinates:[-66.41847,45.93377]});
  assert.ok(result.sections[1].actions[0].references.some(r=>r.id===point.id));
});
