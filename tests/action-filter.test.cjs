const { test } = require('node:test');
const assert = require('node:assert/strict');
const { presentActionableResponse } = require('../lib/assessment-ui/presentation.ts');
const input = require('./fixtures/feasibleInput.json');
const output = require('./fixtures/feasibleOutput.json');
const sample = require('./fixtures/worker-sample.json');
const groups = ['evacuation', 'rescue', 'medical', 'supplies'];
const visibleStatuses = new Set(['FEASIBLE', 'PARTIAL', 'CONDITIONAL']);

test('all-infeasible plan produces no response cards or map references', () => {
  const plan = sample.emergencyResponse;
  const result = presentActionableResponse(plan, input);
  assert.equal(result.sections.length, 4);
  assert.ok(result.sections.every(section => section.actions.length === 0));
  assert.deepEqual(result.features.features, []);
  assert.equal(result.hiddenActionCount, groups.reduce((n, key) => n + plan[key].length, 0));
});

test('actionable allocations remain visible without changing the source plan', () => {
  const plan = structuredClone(output.emergencyResponse);
  const before = JSON.stringify(plan);
  const result = presentActionableResponse(plan, input);
  const actions = result.sections.flatMap(section => section.actions);
  assert.ok(actions.some(item => item.action.id === plan.evacuation[0].id));
  assert.ok(actions.every(item => visibleStatuses.has(item.action.status)));
  assert.ok(result.features.features.some(f => f.properties.role === 'route'));
  assert.equal(actions.length + result.hiddenActionCount, groups.reduce((n, key) => n + plan[key].length, 0));
  assert.equal(JSON.stringify(plan), before);
});

test('mixed plan hides non-actionable entries before creating map references', () => {
  const plan = structuredClone(output.emergencyResponse);
  const base = plan.evacuation[0];
  for (const status of ['INFEASIBLE', 'NOT_REQUIRED', 'UNKNOWN']) {
    plan.evacuation.push({...base, id: `hidden-${status}`, status, routeId: `hidden-${status}`});
  }
  const result = presentActionableResponse(plan, input);
  assert.ok(result.hiddenActionCount >= 3);
  assert.ok(result.sections.every(section => section.actions.every(item => !item.action.id.startsWith('hidden-'))));
  assert.ok(result.features.features.every(feature => !String(feature.id).includes('hidden-')));
});
