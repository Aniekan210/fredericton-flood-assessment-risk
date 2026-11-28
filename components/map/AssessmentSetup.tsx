'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { geography } from '../../config/geography';
import { initialScenario, initialWaterElevationMetres } from '../../config/scenario';
import { fetchGeography, runSelectedAssessment } from '../../lib/assessment-ui/run';
import { openEngineExample } from '../../lib/assessment-ui/engine-example';
import { responseOptions, defaultResponseSetup, buildResponseLocations, type ResponseSetup, type LocationOption } from '../../lib/assessment-ui/response-setup';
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
  const [locations, setLocations] = useState<ResponseSetup>({ shelters: {}, stagingId: '', supplyId: '' });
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
  const options = useMemo(() => result ? responseOptions(result.data) : null, [result]);
  const configured = Boolean(result && overrideKey === requestKey && cache && cache.expiresAt > Date.now());
  async function run(loadOnly = false) {
    if (!selection || selectionInProgress || controller.current) return;
    setError('');
    if (!water.trim() || !Number.isFinite(Number(water))) { setError('Enter a valid scenario water surface elevation.'); return; }
    if (!Number.isInteger(bufferMetres) || bufferMetres < 0 || bufferMetres > geography.maxBufferMetres) { setError('Enter a valid processing buffer.'); return; }
    const abort = new AbortController(); controller.current = abort;
    setBusy(true); onBusy(true);
    try {
      setProgress('Retrieving terrain, roads, buildings and population…');
      const cached = cache?.key === requestKey && cache.expiresAt > Date.now() ? cache : null;
      const collected = cached ? cached.result : await fetchGeography(selection, cellSize, bufferMetres, abort.signal, setProgress);
      if (abort.signal.aborted) return;
      setCache({ key: requestKey, result: collected, expiresAt: cached?.expiresAt ?? Date.now() + geography.cacheHours * 3600000 });
      const reuseSetup = Boolean(cached && overrideKey === requestKey);
      const setup = reuseSetup ? locations : defaultResponseSetup(collected.data, Number(water));
      if (!reuseSetup) { setLocations(setup); setOverrideKey(requestKey); }
      if (loadOnly || !reuseSetup) return;
      const { resourceLocations, shelters, supplies } = buildResponseLocations(collected.data, setup, scenario);
      const params: ScenarioParameters = { ...scenario, waterSurfaceElevationMetres: Number(water), resourceLocations };
      setProgress('Running flood assessment…');
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      const session = await runSelectedAssessment(selection, collected, params, shelters, supplies);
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
  function siteChoices(title: string, description: string, sites: LocationOption[], selected: string, choose: (id: string) => void, emptyLabel: string) {
    return <div className="rounded-md border border-slate-200 p-3"><h4 className="font-medium">{title}</h4><p className="mb-2 text-xs text-slate-500">{description}</p><div className="max-h-52 space-y-2 overflow-y-auto"><label className="flex items-center gap-2 text-sm"><input type="radio" name={title} checked={!selected} onChange={() => choose('')} />{emptyLabel}</label>{sites.map(site => <label key={site.id} className="flex items-start gap-2 text-sm"><input type="radio" name={title} className="mt-1" checked={selected === site.id} onChange={() => choose(site.id)} /><span>{site.name}<span className="block text-xs text-slate-500">{site.elevation === null ? 'Elevation unknown' : `Lowest mapped elevation: ${site.elevation.toFixed(1)} m${site.elevation <= Number(water) ? ' (at/below scenario water level)' : ''}`}</span></span></label>)}</div></div>;
  }
  function field([key, label, step]: [NumberKey, string, number]) {
    return <label key={key} className="block text-sm font-medium text-slate-700">{label}<input className={INPUT} type="number" min={0} step={step} required={key !== 'floodDurationHours'} value={scenario[key] ?? ''} onChange={e => { const value = e.target.value; setScenario(old => ({ ...old, [key]: key === 'floodDurationHours' && !value ? null : Number(value) })); }} /></label>;
  }
  return <form onSubmit={e => { e.preventDefault(); if (configured) void run(); }} className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
    <div className="mb-4"><h2 className="font-semibold">Scenario</h2><p className="text-sm text-slate-500">Defaults are hypothetical quantities for testing, not measured water levels or verified emergency resources.</p></div>
    <fieldset disabled={busy} className="space-y-5 disabled:opacity-70">
      <label className="block max-w-sm text-sm font-medium text-slate-700">Water surface elevation (m, {geography.terrain.verticalDatum})<input required type="number" step="0.1" className={INPUT} value={water} onChange={e => setWater(e.target.value)} /><span className="mt-1 block text-xs font-normal text-slate-500">Absolute elevation, not river gauge stage.</span></label>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{BASIC.map(field)}</div>
      <section className="border-t border-slate-200 pt-3"><h3 className="font-semibold">Timing and processing</h3>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">{ADVANCED.map(field)}
          <label className="text-sm font-medium">Grid resolution<select className={INPUT} value={cellSize} onChange={e => setCellSize(Number(e.target.value))}>{geography.terrain.resolutions.map(n => <option key={n} value={n}>{n} m</option>)}</select></label>
          <label className="text-sm font-medium">Processing buffer (m)<input required className={INPUT} type="number" min={0} max={geography.maxBufferMetres} step={100} value={bufferMetres} onChange={e => setBufferMetres(Number(e.target.value))} /></label>
        </div>
      </section>
      <section className="space-y-4 border-t border-slate-200 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="font-semibold">Emergency response locations</h3><p className="text-sm text-slate-500">Load mapped sites before running. Default capacities and resource placement are scenario assumptions, not verified availability.</p></div>
          <button type="button" disabled={!selection || selectionInProgress || busy || configured} onClick={() => void run(true)} className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{configured ? 'Locations loaded' : 'Load emergency locations'}</button>
        </div>
        {!configured && <p className="text-sm text-slate-500">Select an area and load locations to review origins and destinations. No assessment is run yet.</p>}
        {configured && result && options && <>
          <button type="button" className="text-sm font-medium text-blue-700 underline" onClick={() => setLocations(defaultResponseSetup(result.data, Number(water)))}>Reset to example assignments</button>
          <div className="grid gap-4 lg:grid-cols-2">
            {siteChoices('Response team staging', 'Vehicles, rescue teams, medical teams and ambulances start here.', options.staging, locations.stagingId, id => setLocations(old => ({ ...old, stagingId: id })), 'No staging location (resources unmapped)')}
            {siteChoices('Supply stockpile', 'Meals and water start at the selected supply site.', options.supplies, locations.supplyId, id => setLocations(old => ({ ...old, supplyId: id })), 'Store supplies at the response staging point')}
          </div>
          <div className="rounded-md border border-slate-200 p-3">
            <h4 className="font-medium">Evacuation destinations ({options.shelters.length})</h4>
            <p className="mb-2 text-xs text-slate-500">Enter assumed capacity. Zero excludes a site. Only sites with mapped road access appear. Elevation is a ranking hint, not proof of safety.</p>
            {!options.shelters.length && <p className="text-sm text-amber-800">No mapped shelter candidates. Select a larger area or increase the processing buffer.</p>}
            <div className="max-h-64 space-y-2 overflow-y-auto">{options.shelters.map(site => <label key={site.id} className="flex items-center justify-between gap-3 text-sm"><span>{site.name}<span className="block text-xs text-slate-500">{site.elevation === null ? 'Elevation unknown' : `Lowest mapped elevation: ${site.elevation.toFixed(1)} m${site.elevation <= Number(water) ? ' (at/below scenario water level)' : ''}`}</span></span><input className="w-24 rounded border border-slate-300 p-2" type="number" min={0} step={1} required aria-label={`Capacity for ${site.name}`} value={locations.shelters[site.id] ?? 0} onChange={e => setLocations(old => ({ ...old, shelters: { ...old.shelters, [site.id]: Number(e.target.value) } }))} /></label>)}</div>
          </div>
          <div className="rounded-md border border-slate-200 p-3"><h4 className="font-medium">Medical destinations</h4><p className="text-sm text-slate-500">The engine automatically evaluates mapped hospitals and clinics against the flood and road model.</p><p className="mt-1 text-sm">{result.data.infrastructure.features.filter(f => ['hospital','clinic'].includes(f.properties.type) && f.properties.accessNodeIds.length).length} mapped healthcare candidates</p></div>
          {(!locations.stagingId || !Object.values(locations.shelters).some(n => n > 0)) && <p role="status" className="text-sm text-amber-800">Missing staging or shelter capacity. You can still assess flood exposure, but some emergency response routes may be infeasible.</p>}
        </>}
      </section>
    </fieldset>
    {error && <div role="alert" className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-800"><p>{error}</p>{selection && <button type="button" className="mt-2 underline" onClick={previewWithoutData}>Open synthetic preview instead</button>}</div>}
    {busy && <div className="mt-4 overflow-hidden rounded bg-slate-100 p-3" aria-live="polite"><div className="flex items-center gap-3 text-sm text-slate-700"><span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" aria-hidden="true"/>{progress} <span className="ml-auto tabular-nums">{elapsed}s</span></div><p className="mt-1 text-xs text-slate-500">External data providers may take longer for large areas. Matching queries are cached.</p></div>}
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
      <p role="status" className="text-sm text-slate-600">{busy ? `${progress} (${elapsed}s)` : configured ? 'Geographical data ready to reuse for this area.' : 'Load emergency locations before running the assessment.'}</p>
      <div className="flex flex-wrap gap-2">{!busy && <button type="button" className="rounded-md border border-slate-300 px-3 py-2 text-sm" onClick={() => { void openEngineExample().then(onComplete).catch(e => setError(e instanceof Error ? e.message : 'Could not open test example.')); }}>View engine test example</button>}{busy && <button type="button" className="rounded-md border border-slate-300 px-3 py-2 text-sm" onClick={() => { controller.current?.abort(); setError('Operation cancelled. Retry or open a synthetic preview.'); }}>Cancel</button>}<button type="submit" disabled={!selection || selectionInProgress || busy || !configured} className="rounded-md bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-40">{busy ? 'Working…' : 'Run assessment'}</button></div>
    </div>
  </form>;
}
