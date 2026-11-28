import { buildAssessmentInput } from '../geodata/assessment-input';
import { unproject } from '../geodata/coordinates';
import type { GeodataResponse, ScenarioParameters } from '../../types/assessment';
import type { RegionSelection } from '../../types/geography';
import type { AssessmentSession } from './session';
import { createPreviewOutput } from './preview';

export async function fetchGeography(selection: RegionSelection, cellSize: number, bufferMetres: number, signal?: AbortSignal): Promise<GeodataResponse> {
  const response = await fetch('/api/geodata', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ selection, cellSize, bufferMetres }), signal,
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? 'Unable to retrieve geographical data.');
  return body as GeodataResponse;
}

export async function runSelectedAssessment(selection: RegionSelection, collected: GeodataResponse, scenario: ScenarioParameters, shelters: Record<string, number>, supplies: string[]): Promise<AssessmentSession> {
  const input = buildAssessmentInput(collected.data, scenario, shelters, supplies);
  // Replace the next line with await runInWorker(input) and set mode to 'assessment'.
  const output = createPreviewOutput(input, unproject);
  return { selection, input, output, mode: 'preview', dataKind: 'collected', dataWarnings: collected.warnings };
}
