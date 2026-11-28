import { buildAssessmentInput } from '../geodata/assessment-input';
import type { GeodataResponse, ScenarioParameters } from '../../types/assessment';
import type { RegionSelection } from '../../types/geography';
import type { AssessmentSession } from './session';
import { runInWorker } from '@/lib/assessment-engine/runInWorker';
import { readWorkerOutput } from './worker-output';

export async function fetchGeography(selection: RegionSelection, cellSize: number, bufferMetres: number, signal?: AbortSignal, onProgress: (message: string) => void = () => {}): Promise<GeodataResponse> {
  const timeout = AbortSignal.timeout(110000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const response = await fetch('/api/geodata', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/x-ndjson' },
      body: JSON.stringify({ selection, cellSize, bufferMetres }), signal: requestSignal,
    });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/x-ndjson')) {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? 'Unable to retrieve geographical data.');
      return body as GeodataResponse;
    }
    if (!response.body) throw new Error('Geographical data stream unavailable.');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending: string[] = [];
    try {
      while (true) {
        const { value, done } = await reader.read();
        const lines = decoder.decode(value, { stream: !done }).split('\n');
        const tail = lines.pop() ?? '';
        if (lines.length) { pending.push(lines[0]); lines[0] = pending.join(''); pending = []; }
        pending.push(tail);
        if (done) lines.push(pending.join(''));
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line);
          if (event.type === 'progress') onProgress(event.message);
          if (event.type === 'error') throw new Error(event.message);
          if (event.type === 'result') return event.result as GeodataResponse;
        }
        if (done) break;
      }
      throw new Error('Geographical data stream ended before returning a result.');
    } finally { await reader.cancel().catch(() => undefined); }
  } catch (error) {
    if (timeout.aborted && !signal?.aborted) throw new Error('Geographical data request timed out. Try a smaller area or a 30 m grid.');
    throw error;
  }
}

export async function runSelectedAssessment(selection: RegionSelection, collected: GeodataResponse, scenario: ScenarioParameters, shelters: Record<string, number>, supplies: string[]): Promise<AssessmentSession> {
  const input = buildAssessmentInput(collected.data, scenario, shelters, supplies);
  const output = readWorkerOutput(await runInWorker(input), input);
  return { selection, input, output, mode: 'assessment', dataKind: 'collected', dataWarnings: collected.warnings };
}
