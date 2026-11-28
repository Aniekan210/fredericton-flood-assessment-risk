'use client';

import { useState } from 'react';
import { geography } from '../../config/geography';
import { initialScenario } from '../../config/scenario';
import { buildAssessmentInput } from '../../lib/geodata/assessment-input';
import type { RegionSelection } from '../../types/geography';
import type { AssessmentInput, GeodataResponse, ScenarioParameters } from '../../types/assessment';

const INPUT='block w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900';
const BUTTON='rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-40';
const PRIMARY='rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-50';
type NumberKey = { [K in keyof typeof initialScenario]: (typeof initialScenario)[K] extends number|null ? K : never }[keyof typeof initialScenario];
const BASIC: [NumberKey,string,number][] = [
  ['evacuationTimeMinutes','Evacuation time (minutes)',1],['evacuationVehicles','Evacuation vehicles',1],['capacityPerVehicle','People per vehicle',1],['rescueTeams','Rescue teams',1],['medicalTeams','Medical teams',1],['ambulances','Ambulances',1],['foodSupplies','Available meals',1],['waterLitres','Available drinking water (litres)',1],
];
const ADVANCED: [NumberKey,string,number][] = [
  ['floodDurationHours','Flood duration (hours, optional)',0.5],['responseDurationHours','Response duration (hours)',0.5],['loadingTimeMinutes','Loading time (minutes)',1],['unloadingTimeMinutes','Unloading time (minutes)',1],['waterPerPersonPerDayLitres','Water per person per day (litres)',0.1],['mealsPerPersonPerDay','Meals per person per day',1],
];
export default function AssessmentSetup({selection}:{selection:RegionSelection}) {
  const [cellSize,setCellSize]=useState(geography.terrain.defaultResolution);
  const [bufferMetres,setBufferMetres]=useState(geography.defaultBufferMetres);
  const [result,setResult]=useState<GeodataResponse|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [water,setWater]=useState('');
  const [scenario,setScenario]=useState(initialScenario);
  const [shelters,setShelters]=useState<Record<string,number>>({});
  const [supplyFacilities,setSupplyFacilities]=useState<string[]>([]);
  const [startNode,setStartNode]=useState('');
  const [prepared,setPrepared]=useState<AssessmentInput|null>(null);

  function invalidateData() { setResult(null);setPrepared(null);setShelters({});setSupplyFacilities([]);setStartNode('');setError(''); }
  async function load() {
    setBusy(true);invalidateData();
    try {
      const response=await fetch('/api/geodata',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({selection,cellSize,bufferMetres})});
      const body=await response.json();
      if(!response.ok)throw new Error(body.error??'Data acquisition failed.');
      setResult(body as GeodataResponse);
    } catch(e) {setError(e instanceof Error?e.message:'Unable to acquire geographical data.');}
    finally {setBusy(false);}
  }
  function prepare() {
    if(!result)return;
    setError('');setPrepared(null);
    try {
      if(!water.trim())throw new Error('Enter a scenario water surface elevation.');
      const resourceLocations=startNode?[{id:'scenario:resource:1',nodeId:startNode,evacuationVehicles:scenario.evacuationVehicles,rescueTeams:scenario.rescueTeams,medicalTeams:scenario.medicalTeams,ambulances:scenario.ambulances,foodSupplies:scenario.foodSupplies,waterLitres:scenario.waterLitres}]:[];
      const input=buildAssessmentInput(result.data,{...scenario,resourceLocations,waterSurfaceElevationMetres:Number(water)},shelters,supplyFacilities);
      setPrepared(input);
      // Integration point: const results = await runInWorker(input);
      // The teammate's module is intentionally not imported until it is available.
    } catch(e) {setError(e instanceof Error?e.message:'Invalid assessment input.');}
  }
  function download() {
    if(!prepared)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(prepared)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='assessment-input.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function field([key,label,step]:[NumberKey,string,number]) {
    return <label key={key} className="space-y-1 text-sm font-medium">{label}<input className={INPUT} type="number" min={0} step={step} value={scenario[key]??''} onChange={e=>{setPrepared(null);const value=e.target.value;setScenario(old=>({...old,[key]:key==='floodDurationHours'&&!value?null:Number(value)}));}}/></label>;
  }
  const candidateShelters=result?.data.infrastructure.features.filter(f=>f.properties.candidateShelter)??[];
  const supplyCandidates=result?.data.infrastructure.features.filter(f=>f.properties.candidateSupplyFacility)??[];
  const startCandidates=result?.data.infrastructure.features.filter(f=>f.properties.accessNodeIds.length&&['fire_station','police_station','hospital','school'].includes(f.properties.type))??[];
  return <section className="space-y-4">
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-lg font-semibold">3. Acquire geographical data</h2>
      <p className="text-sm text-slate-600">Load real terrain, roads, rivers, census areas and infrastructure for the selected area plus the processing buffer. Matching queries are cached for {geography.cacheHours} hours.</p>
      <div className="flex flex-wrap items-end gap-4">
        <label className="space-y-1 text-sm font-medium">Grid resolution<select className={INPUT} disabled={busy} value={cellSize} onChange={e=>{setCellSize(Number(e.target.value));invalidateData();}}>{geography.terrain.resolutions.map(n=><option key={n} value={n}>{n} m</option>)}</select></label>
        <label className="space-y-1 text-sm font-medium">Processing buffer (metres)<input className={INPUT} type="number" min={0} max={geography.maxBufferMetres} step={100} disabled={busy} value={bufferMetres} onChange={e=>{setBufferMetres(Number(e.target.value));invalidateData();}}/></label>
        <button type="button" className={PRIMARY} disabled={busy} onClick={load}>{busy?'Acquiring and processing…':'Load geographical data'}</button>
      </div>
      {busy&&<p role="status" className="text-sm text-slate-600">Downloading provider data and mapping features to the terrain grid. Large regions may take longer.</p>}
      {result&&<>
        <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Geographical data ready. {Object.entries(result.cache).map(([key,value])=>`${key}: ${value}`).join(' · ')}</div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{Object.entries({'Grid':`${result.data.terrain.rows} × ${result.data.terrain.columns}`,'River cells':result.data.rivers.cells.length,'Road nodes':result.data.roads.nodes.length,'Road segments':result.data.roads.segments.length,'Census areas':result.data.communities.length,'Infrastructure':result.data.infrastructure.features.length,'Candidate shelters':candidateShelters.length,'Vertical datum':result.data.terrain.verticalDatum}).map(([key,value])=><div key={key} className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">{key}</p><p className="font-semibold tabular-nums">{value}</p></div>)}</div>
        <details className="rounded-lg border border-slate-200 p-3 text-sm"><summary className="cursor-pointer font-medium">Data sources and limitations ({result.warnings.length})</summary><ul className="mt-2 list-disc space-y-1 pl-5 text-slate-600">{result.warnings.map(w=><li key={w.code}>{w.message}</li>)}{result.data.metadata.sources.map(s=><li key={s.dataset}><a className="underline" href={s.sourceUrl} target="_blank" rel="noreferrer">{s.dataset}</a> — {s.provider}; {s.referenceDate??'reference date unavailable'}</li>)}</ul></details>
      </>}
    </div>
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-lg font-semibold">4. Configure the flood scenario</h2>
      <p className="text-sm text-slate-600">All quantities are user-specified scenario assumptions, not claims about current emergency resources. Zero means none available.</p>
      <label className="block space-y-1 text-sm font-medium">Scenario water surface elevation (m, {geography.terrain.verticalDatum})<input type="number" step="0.1" className={INPUT} value={water} placeholder="Absolute water elevation; not gauge stage" onChange={e=>{setWater(e.target.value);setPrepared(null);}}/></label>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{BASIC.map(field)}</div>
      <details className="rounded-lg border border-slate-200 p-3"><summary className="cursor-pointer text-sm font-medium">Advanced operational parameters</summary><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{ADVANCED.map(field)}</div>
        {result&&<label className="mt-3 block space-y-1 text-sm font-medium">Resource starting location (optional)<select className={INPUT} value={startNode} onChange={e=>{setStartNode(e.target.value);setPrepared(null);}}><option value="">Unknown — aggregate resources only</option>{startCandidates.map(f=><option key={f.properties.id} value={f.properties.accessNodeIds[0]}>{f.properties.name??f.properties.id} ({f.properties.type})</option>)}</select><span className="block text-xs text-slate-500">Selecting a location assigns all scenario resources there; mapped road access is approximate.</span></label>}
      </details>
      {result&&<details className="rounded-lg border border-slate-200 p-3"><summary className="cursor-pointer text-sm font-medium">Designate scenario shelters ({candidateShelters.length} candidates)</summary><p className="mt-2 text-xs text-slate-600">Schools and other candidate sites are not automatically treated as shelters. Enter a positive assumed capacity to designate one for this scenario. This does not verify actual availability.</p><div className="mt-2 max-h-64 space-y-2 overflow-y-auto">{candidateShelters.map(f=><label className="flex items-center justify-between gap-3 text-sm" key={f.properties.id}><span>{f.properties.name??f.properties.id} ({f.properties.type})</span><input className="w-28 rounded border border-slate-300 p-2" aria-label={`Capacity for ${f.properties.name??f.properties.id}`} type="number" min={1} step={1} placeholder="Not set" value={shelters[f.properties.id]??''} onChange={e=>{setPrepared(null);setShelters(old=>{const next={...old};if(!e.target.value)delete next[f.properties.id];else next[f.properties.id]=Number(e.target.value);return next;});}}/></label>)}</div></details>}
      {result&&<details className="rounded-lg border border-slate-200 p-3"><summary className="cursor-pointer text-sm font-medium">Designate scenario supply distribution sites ({supplyCandidates.length} candidates)</summary><p className="mt-2 text-xs text-slate-600">Select stores to model as supply distribution facilities. This is a scenario assumption, not confirmation that they are operational.</p><div className="mt-2 max-h-64 space-y-2 overflow-y-auto">{supplyCandidates.map(f=><label key={f.properties.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={supplyFacilities.includes(f.properties.id)} onChange={e=>{setPrepared(null);setSupplyFacilities(old=>e.target.checked?[...old,f.properties.id]:old.filter(id=>id!==f.properties.id));}}/>{f.properties.name??f.properties.id}</label>)}</div></details>}
      <button type="button" disabled={!result||busy} onClick={prepare} className={PRIMARY}>Prepare assessment input</button>
      {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {prepared&&<div className="space-y-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900"><p>Assessment input prepared. This is the full input object for your teammate’s worker, not an assessment result.</p><button type="button" className={BUTTON} onClick={download}>Download assessment JSON</button></div>}
    </div>
  </section>;
}
