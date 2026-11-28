'use client';

import { useEffect, useRef, useState } from 'react';
import { geography } from '../../config/geography';
import { initialScenario, initialWaterElevationMetres } from '../../config/scenario';
import { fetchGeography, runSelectedAssessment } from '../../lib/assessment-ui/run';
import { openEngineExample } from '../../lib/assessment-ui/engine-example';
import { syntheticPreview } from '../../lib/assessment-ui/synthetic';
import type { AssessmentSession } from '../../lib/assessment-ui/session';
import type { RegionSelection } from '../../types/geography';
import type { GeodataResponse, ScenarioParameters } from '../../types/assessment';

const INPUT = 'mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none';
type NumberKey = { [K in keyof typeof initialScenario]: (typeof initialScenario)[K] extends number | null ? K : never }[keyof typeof initialScenario];
const BASIC: [NumberKey, string, number][] = [
  ['evacuationTimeMinutes', 'Evacuation time (min)', 1],
  ['evacuationVehicles', 'Evacuation vehicles', 1],
  ['capacityPerVehicle', 'People per vehicle', 1],
  ['rescueTeams', 'Rescue teams', 1],
  ['medicalTeams', 'Medical teams', 1],
  ['ambulances', 'Ambulances', 1],
  ['foodSupplies', 'Meals available', 1],
  ['waterLitres', 'Drinking water (L)', 1],
];
const ADVANCED: [NumberKey, string, number][] = [
  ['floodDurationHours', 'Flood duration (h, optional)', 0.5],
  ['responseDurationHours', 'Response duration (h)', 0.5],
  ['loadingTimeMinutes', 'Loading time (min)', 1],
  ['unloadingTimeMinutes', 'Unloading time (min)', 1],
  ['waterPerPersonPerDayLitres', 'Water per person per day (L)', 0.1],
  ['mealsPerPersonPerDay', 'Meals per person per day', 1],
];

type Props = { selection: RegionSelection | null; selectionInProgress: boolean; onBusy: (busy: boolean) => void; onComplete: (session: AssessmentSession) => void };
type Cached = { key: string; result: GeodataResponse; expiresAt: number };

export default function AssessmentSetup({ selection, selectionInProgress, onBusy, onComplete }: Props) {
  const [cellSize, setCellSize] = useState(geography.terrain.defaultResolution);
  const [bufferMetres, setBufferMetres] = useState(geography.defaultBufferMetres);
  const [water, setWater] = useState(String(initialWaterElevationMetres));
  const [scenario, setScenario] = useState(initialScenario);
  const [shelters, setShelters] = useState<Record<string, number>>({});
  const [supplyFacilities, setSupplyFacilities] = useState<string[]>([]);
  const [startNode, setStartNode] = useState('');
  const [cache, setCache] = useState<Cached | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => { if (!busy) return; const started = Date.now(); setElapsed(0); const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000); return () => clearInterval(timer); }, [busy]);
  const [error, setError] = useState('');
  const [overrideKey, setOverrideKey] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const requestKey = selection ? JSON.stringify({ geometry: selection.geometry, cellSize, bufferMetres }) : '';
  const result = cache?.key === requestKey ? cache.result : null;
  const candidateShelters = result?.data.infrastructure.features.filter(f => f.properties.candidateShelter) ?? [];
  const supplyCandidates = result?.data.infrastructure.features.filter(f => f.properties.candidateSupplyFacility) ?? [];
  const startCandidates = result?.data.infrastructure.features.filter(f => f.properties.accessNodeIds.length && ['fire_station','police_station','hospital','school'].includes(f.properties.type)) ?? [];
  function changeOverrides() {
    if (overrideKey !== requestKey) { setShelters({}); setSupplyFacilities([]); setStartNode(''); setOverrideKey(requestKey); }
  }
  async function run() {
    if (!selection || selectionInProgress || controller.current) return;
    setError('');
    if (!water.trim() || !Number.isFinite(Number(water))) { setError('Enter a valid scenario water surface elevation.'); return; }
    if (!Number.isInteger(bufferMetres) || bufferMetres < 0 || bufferMetres > geography.maxBufferMetres) { setError('Enter a valid processing buffer.'); return; }
    const abort = new AbortController(); controller.current = abort;
    setBusy(true); onBusy(true);
    try {
      setProgress('Retrieving terrain, roads, buildings and population…');
      const collected = cache?.key === requestKey && cache.expiresAt > Date.now() ? cache.result : await fetchGeography(selection, cellSize, bufferMetres, abort.signal, setProgress);
      if (abort.signal.aborted) return;
      setCache({ key: requestKey, result: collected, expiresAt: cache?.key === requestKey && cache.expiresAt > Date.now() ? cache.expiresAt : Date.now() + geography.cacheHours * 3600000 });
      const chosenShelters = overrideKey === requestKey ? shelters : {};
      const chosenSupplies = overrideKey === requestKey ? supplyFacilities : [];
      const nodeId = overrideKey === requestKey && collected.data.roads.nodes.some(n => n.id === startNode) ? startNode : '';
      const resourceLocations = nodeId ? [{ id: 'scenario:resource:1', nodeId, evacuationVehicles: scenario.evacuationVehicles, rescueTeams: scenario.rescueTeams, medicalTeams: scenario.medicalTeams, ambulances: scenario.ambulances, foodSupplies: scenario.foodSupplies, waterLitres: scenario.waterLitres }] : [];
      const params: ScenarioParameters = { ...scenario, waterSurfaceElevationMetres: Number(water), resourceLocations };
      setProgress('Running flood assessment…');
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      const session = await runSelectedAssessment(selection, collected, params, chosenShelters, chosenSupplies);
      if (!abort.signal.aborted) onComplete(session);
    } catch (e) {
      if (!abort.signal.aborted) setError(e instanceof Error ? e.message : 'Assessment failed.');
    } finally {
      controller.current = null; setBusy(false); onBusy(false); setProgress('');
    }
  }
  function previewWithoutData() {
    if (!selection || !water.trim() || !Number.isFinite(Number(water))) return;
    try {
      onComplete(syntheticPreview(selection, { ...scenario, waterSurfaceElevationMetres: Number(water), resourceLocations: [] }, cellSize));
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to open preview.'); }
  }
  function field([key, label, step]: [NumberKey, string, number]) {
    return <label key={key} className="block text-sm font-medium text-slate-700">{label}<input className={INPUT} type="number" min={0} step={step} required={key !== 'floodDurationHours'} value={scenario[key] ?? ''} onChange={e => { const value = e.target.value; setScenario(old => ({ ...old, [key]: key === 'floodDurationHours' && !value ? null : Number(value) })); }} /></label>;
  }
  return <form onSubmit={e => { e.preventDefault(); void run(); }} className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
    <div className="mb-4"><h2 className="font-semibold">Scenario</h2><p className="text-sm text-slate-500">Defaults are hypothetical quantities for testing, not measured water levels or verified emergency resources.</p></div>
    <fieldset disabled={busy} className="space-y-5 disabled:opacity-70">
      <label className="block max-w-sm text-sm font-medium text-slate-700">Water surface elevation (m, {geography.terrain.verticalDatum})<input required type="number" step="0.1" className={INPUT} value={water} onChange={e => setWater(e.target.value)} /><span className="mt-1 block text-xs font-normal text-slate-500">Absolute elevation, not river gauge stage.</span></label>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{BASIC.map(field)}</div>
      <details className="border-t border-slate-200 pt-3"><summary className="cursor-pointer text-sm font-medium">Advanced settings</summary>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">{ADVANCED.map(field)}
          <label className="text-sm font-medium">Grid resolution<select className={INPUT} value={cellSize} onChange={e => setCellSize(Number(e.target.value))}>{geography.terrain.resolutions.map(n => <option key={n} value={n}>{n} m</option>)}</select></label>
          <label className="text-sm font-medium">Processing buffer (m)<input required className={INPUT} type="number" min={0} max={geography.maxBufferMetres} step={100} value={bufferMetres} onChange={e => setBufferMetres(Number(e.target.value))} /></label>
        </div>
        {result && <div className="mt-4 space-y-3 border-t border-slate-200 pt-3">
          <label className="block text-sm font-medium">Resource starting point<select className={INPUT} value={overrideKey === requestKey ? startNode : ''} onChange={e => { changeOverrides(); setStartNode(e.target.value); }}><option value="">Unknown (aggregate resources only)</option>{startCandidates.map(f => <option key={f.properties.id} value={f.properties.accessNodeIds[0]}>{f.properties.name ?? f.properties.id}</option>)}</select></label>
          <details><summary className="cursor-pointer text-sm font-medium">Scenario shelters ({candidateShelters.length})</summary><p className="my-2 text-xs text-slate-500">Enter assumed capacity to designate a candidate as a shelter for this scenario. Not verified availability.</p><div className="max-h-52 space-y-2 overflow-y-auto">{candidateShelters.map(f => <label key={f.properties.id} className="flex items-center justify-between gap-3 text-sm">{f.properties.name ?? f.properties.id}<input className="w-24 rounded border border-slate-300 p-2" type="number" min={1} step={1} aria-label={`Capacity for ${f.properties.name ?? f.properties.id}`} placeholder="People" value={overrideKey === requestKey ? shelters[f.properties.id] ?? '' : ''} onChange={e => { const value = e.target.value; changeOverrides(); setShelters(old => { const next = overrideKey === requestKey ? { ...old } : {}; if (value) next[f.properties.id] = Number(value); else delete next[f.properties.id]; return next; }); }} /></label>)}</div></details>
          <details><summary className="cursor-pointer text-sm font-medium">Scenario supply sites ({supplyCandidates.length})</summary><div className="mt-2 max-h-52 space-y-2 overflow-y-auto">{supplyCandidates.map(f => <label className="flex gap-2 text-sm" key={f.properties.id}><input type="checkbox" checked={overrideKey === requestKey && supplyFacilities.includes(f.properties.id)} onChange={e => { const checked = e.target.checked; changeOverrides(); setSupplyFacilities(old => { const list = overrideKey === requestKey ? old : []; return checked ? [...list, f.properties.id] : list.filter(id => id !== f.properties.id); }); }} />{f.properties.name ?? f.properties.id}</label>)}</div></details>
        </div>}
        {!result && <p className="mt-3 text-xs text-slate-500">Candidate shelters, supply sites and resource locations become configurable after the first assessment retrieves data. Return to Setup to configure them and rerun. Without mapped resources or verified capacities, some response plans may be infeasible.</p>}
      </details>
    </fieldset>
    {error && <div role="alert" className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-800"><p>{error}</p>{selection && <button type="button" className="mt-2 underline" onClick={previewWithoutData}>Open synthetic preview instead</button>}</div>}
    {busy && <div className="mt-4 overflow-hidden rounded bg-slate-100 p-3" aria-live="polite"><div className="flex items-center gap-3 text-sm text-slate-700"><span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" aria-hidden="true"/>{progress} <span className="ml-auto tabular-nums">{elapsed}s</span></div><p className="mt-1 text-xs text-slate-500">External data providers may take longer for large areas. Matching queries are cached.</p></div>}
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
      <p role="status" className="text-sm text-slate-600">{busy ? `${progress} (${elapsed}s)` : result ? 'Geographical data ready to reuse for this area.' : 'Data is retrieved automatically when you run the assessment.'}</p>
      <div className="flex flex-wrap gap-2">{!busy && <button type="button" className="rounded-md border border-slate-300 px-3 py-2 text-sm" onClick={() => { void openEngineExample().then(onComplete).catch(e => setError(e instanceof Error ? e.message : 'Could not open test example.')); }}>View engine test example</button>}{busy && <button type="button" className="rounded-md border border-slate-300 px-3 py-2 text-sm" onClick={() => { controller.current?.abort(); setError('Assessment cancelled. Retry or open a synthetic preview.'); }}>Cancel</button>}<button type="submit" disabled={!selection || selectionInProgress || busy} className="rounded-md bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-40">{busy ? 'Running…' : 'Run assessment'}</button></div>
    </div>
  </form>;
}
