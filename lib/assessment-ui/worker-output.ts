import type { AssessmentInput, AssessmentOutput, AlternativePlan, ResponsePlan } from '../../types/assessment';

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isPlan(
  value: unknown,
): value is ResponsePlan & Record<string, unknown> {
  return (
    record(value) &&
    ["evacuation", "rescue", "medical", "supplies"].every((key) =>
      Array.isArray(value[key]),
    ) &&
    record(value.resourceUtilization) &&
    record(value.unmetNeeds)
  );
}

/** Validate the envelope before rendering. Do not convert worker failures into successful results. */
export function readWorkerOutput(value: unknown, input?: AssessmentInput): AssessmentOutput {
  if (!record(value)) throw new Error('Assessment engine returned an invalid response.');
  if (value.status === 'FAILED') {
    const messages = Array.isArray(value.errors) ? value.errors.map(String).filter(Boolean) : [];
    throw new Error(messages.length ? `Assessment rejected: ${messages.join(' • ')}` : 'Assessment input validation failed.');
  }
  if (value.status !== 'PARTIAL' || !record(value.metadata) || typeof value.metadata.assessmentId !== 'string'
    || !record(value.summary) || !record(value.floodAssessment) || !record(value.infrastructureAssessment)
    || !isPlan(value.emergencyResponse) || !record(value.emergencyResponse)
    || !Array.isArray(value.emergencyResponse.alternatives) || !value.emergencyResponse.alternatives.every(isPlan)
    || !Array.isArray(value.warnings) || !Array.isArray(value.assumptions) || !Array.isArray(value.errors)) {
    throw new Error('Assessment engine returned an incompatible output contract.');
  }
  const flood = value.floodAssessment;
  if (flood.affectedAreas !== null && (!record(flood.affectedAreas) || flood.affectedAreas.type !== 'FeatureCollection' || !Array.isArray(flood.affectedAreas.features))) {
    throw new Error('Invalid flood geometry returned by assessment engine.');
  }
  const grid = flood.gridMetadata;
  if (!record(grid) || !Array.isArray(flood.floodDepthGrid) || !Array.isArray(flood.floodSeverityGrid)
    || !Array.isArray(flood.affectedCommunities)) throw new Error('Invalid flood grid returned by assessment engine.');
  if (typeof grid.rows !== 'number' || typeof grid.columns !== 'number'
    || flood.floodDepthGrid.length !== grid.rows || flood.floodSeverityGrid.length !== grid.rows
    || ![...flood.floodDepthGrid, ...flood.floodSeverityGrid].every(row => Array.isArray(row) && row.length === grid.columns)) {
    throw new Error('Assessment output grid dimensions are invalid.');
  }
  if (input && (grid.rows !== input.terrain.rows || grid.columns !== input.terrain.columns || grid.crs !== input.terrain.crs
    || grid.cellSize !== input.terrain.cellSize || grid.verticalDatum !== input.terrain.verticalDatum
    || !record(grid.origin) || grid.origin.x !== input.terrain.origin.x || grid.origin.y !== input.terrain.origin.y)) {
    throw new Error('Assessment output grid is not aligned with the input terrain.');
  }
  for (const key of ['affectedBuildings','affectedFacilities','blockedRoads','indirectlyAffectedInfrastructure','uncertainInfrastructure']) {
    if (!Array.isArray(value.infrastructureAssessment[key])) throw new Error(`Assessment output missing ${key}.`);
  }
  return value as unknown as AssessmentOutput;
}

/** The primary plan is already present in alternatives; do not show it twice. */
export function responseStrategies(response: AssessmentOutput['emergencyResponse']): AlternativePlan[] {
  return response.alternatives.filter(plan => plan.id !== response.id);
}
