const { test } = require('node:test');
const assert = require('node:assert/strict');
const input = require('./fixtures/feasibleInput.json');
const output = require('./fixtures/feasibleOutput.json');
const { readWorkerOutput, responseStrategies } = require('../lib/assessment-ui/worker-output.ts');
const { presentResponse } = require('../lib/assessment-ui/presentation.ts');
const { buildAssessmentInput } = require('../lib/geodata/assessment-input.ts');
test('partner feasible fixture has actual routes and allocation references', () => {
  const result = readWorkerOutput(output, input);
  const map = presentResponse(result.emergencyResponse, input);
  assert.equal(result.emergencyResponse.evacuation[0].peopleToEvacuate,20);
  assert.equal(result.emergencyResponse.evacuation[0].vehiclesAllocated,2);
  assert.ok(map.features.features.some(f=>f.properties.role==='route' && f.geometry.type==='LineString'));
  assert.ok(map.features.features.some(f=>f.properties.role==='deployment' && f.geometry.type==='Point'));
  assert.ok(responseStrategies(result.emergencyResponse).length===1);
  const ids = new Set(map.features.features.map(f=>f.id));
  for (const section of map.sections) for (const action of section.actions) for (const ref of action.references) assert.ok(ids.has(ref.id));
});
test('input builder preserves GeoJSON road shape and supplies explicit shelter overrides', () => {
  const original=structuredClone(input);
  // Provider records additionally contain UI flags and duplicate property IDs.
  const data=structuredClone(input);
  data.infrastructure.features.forEach(f=>{f.properties.id=f.id; f.properties.candidateShelter=f.properties.type==='shelter';});
  const before=JSON.stringify(data);
  const result=buildAssessmentInput(data,data.scenario,{S1:40});
  assert.deepEqual(result.roads.segments[0].geometry,original.roads.segments[0].geometry);
  assert.deepEqual(result.scenario.shelterCapacityOverrides,[{facilityId:'S1',capacity:40}]);
  assert.ok(result.infrastructure.features.every(f=>typeof f.id==='string' && f.id===f.properties.id));
  assert.equal(JSON.stringify(data),before);
  assert.deepEqual(buildAssessmentInput(data,data.scenario).scenario.shelterCapacityOverrides,[]);
});
test('example opens supplied worker result on its own synthetic selection', async () => {
  const { openEngineExample } = require('../lib/assessment-ui/engine-example.ts');
  const session = await openEngineExample();
  assert.equal(session.dataKind, 'engine-fixture');
  assert.equal(session.mode, 'preview');
  assert.equal(session.output.emergencyResponse.evacuation[0].peopleToEvacuate,20);
  assert.deepEqual(session.selection.selectedBounds,input.region.selectedBounds);
});
