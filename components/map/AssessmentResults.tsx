'use client';

import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { MapContainer, TileLayer, GeoJSON, Pane, useMap } from 'react-leaflet';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { difference, featureCollection, polygon } from '@turf/turf';
import { geography } from '../../config/geography';
import type { AssessmentSession } from '../../lib/assessment-ui/session';
import { responseStrategies } from '../../lib/assessment-ui/worker-output';
import { impactIds, presentActionableResponse, type MapReference } from '../../lib/assessment-ui/presentation';

const LAYERS = [
  ['flood', 'Affected areas'], ['population', 'Population density'], ['buildings', 'Buildings'],
  ['roads', 'Road network'], ['facilities', 'Critical facilities'], ['rivers', 'Rivers'], ['response', 'Emergency response'],
] as const;
type Layer = typeof LAYERS[number][0];
const collection = (features: Feature[]): FeatureCollection => ({ type: 'FeatureCollection', features });
const geometryFeature = (geometry: Geometry): Feature => ({ type: 'Feature', geometry, properties: {} });
const fmt = (value: number | null | undefined, digits = 1) => value == null ? 'Unknown' : value.toLocaleString(undefined, { maximumFractionDigits: digits });
const BUTTON = 'rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50';

function FitSelection({ session, focus, reset }: { session: AssessmentSession; focus: MapReference | null; reset: number }) {
  const map = useMap();
  useEffect(() => {
    if (focus) {
      const bounds = L.geoJSON(geometryFeature(focus.geometry)).getBounds();
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [45,45], maxZoom: 17 });
    } else {
      const b = session.selection.selectedBounds;
      map.fitBounds([[b.south,b.west],[b.north,b.east]], { padding: [24,24] });
    }
  }, [map, session, focus, reset]);
  return null;
}
function exportJson(value: unknown, name: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'message' in value && typeof value.message === 'string') return value.message;
  return JSON.stringify(value) ?? String(value);
}
function responseStyle(feature?: Feature): L.PathOptions {
  const role = feature?.properties?.role;
  return role === 'route' ? { color: '#1d4ed8', weight: 4, dashArray: '8 4' }
    : role === 'community' || role === 'target' ? { color: '#7c3aed', fillColor: '#7c3aed', fillOpacity: 0.1, weight: 2, dashArray: '5 4' }
      : { color: '#0f766e', fillColor: '#0f766e', fillOpacity: 0.35, weight: 2 };
}

export default function AssessmentResults({ session, onBack }: { session: AssessmentSession; onBack: () => void }) {
  const { input, output } = session;
  const [active, setActive] = useState<Layer[]>(['flood','roads','facilities','response']);
  const [strategy, setStrategy] = useState('primary');
  const [focus, setFocus] = useState<MapReference | null>(null);
  const [context, setContext] = useState(false);
  const [reset, setReset] = useState(0);
  // The mask is visual only: it never clips the engine input or removes evacuation routes.
  const outsideSelection = useMemo(() => {
    const world = polygon([[[-180,-85], [180,-85], [180,85], [-180,85], [-180,-85]]]);
    return difference(featureCollection([world, ...session.selection.geometry.features]));
  }, [session.selection]);
  const selectedPlan = output.emergencyResponse.alternatives.find(a => a.id === strategy) ?? output.emergencyResponse;
  const presented = useMemo(() => presentActionableResponse(selectedPlan, input), [selectedPlan,input]);
  const blocked = useMemo(() => impactIds(output.infrastructureAssessment.blockedRoads), [output]);
  const direct = useMemo(() => impactIds([...output.infrastructureAssessment.affectedBuildings, ...output.infrastructureAssessment.affectedFacilities].filter(value => !value || typeof value !== 'object' || !('status' in value) || value.status === 'DIRECTLY_AFFECTED')), [output]);
  const indirect = useMemo(() => impactIds(output.infrastructureAssessment.indirectlyAffectedInfrastructure), [output]);
  const uncertain = useMemo(() => impactIds(output.infrastructureAssessment.uncertainInfrastructure), [output]);
  const roadFeatures = useMemo(() => {
    const records = new Map((output.infrastructureAssessment.roads ?? []).map(r => [r.id, r]));
    return collection(input.roads.segments.map(r => ({ type: 'Feature', id: r.id,
      geometry: records.get(r.id)?.geometry ?? r.geometry,
      properties: { id:r.id, blocked:blocked.has(r.id), uncertain:records.get(r.id)?.status === 'UNKNOWN' } })));
  }, [input,output,blocked]);
  const floodFeatures = useMemo(() => collection((output.floodAssessment.affectedAreas?.features ?? []).filter(f => context || f.properties?.insideSelectedRegion !== false)), [output, context]);
  const alternatives = responseStrategies(output.emergencyResponse);
  const population = useMemo(() => collection(input.communities.map(c => ({ type:'Feature', id:c.id, geometry:c.boundary, properties:{ id:c.id, density:c.population == null || c.totalAreaSqMetres <= 0 ? null : c.population / c.totalAreaSqMetres * 1000000, name:c.name, population:c.population } }))), [input]);
  const densityMax = useMemo(() => population.features.reduce((m,f) => Math.max(m, Number(f.properties?.density) || 0),1), [population]);
  const buildingFeatures = useMemo(() => collection(input.infrastructure.features.filter(f => f.properties.isBuilding)), [input]);
  const facilityFeatures = useMemo(() => collection(input.infrastructure.features.filter(f => !['residential','commercial','other'].includes(f.properties.type))), [input]);
  const assetStyle = (feature?: Feature): L.PathOptions => {
    const id = String(feature?.properties?.id ?? feature?.id ?? '');
    const color = direct.has(id) ? '#b91c1c' : indirect.has(id) ? '#b45309' : uncertain.has(id) ? '#7c3aed' : '#475569';
    return { color, fillColor: color, weight: 1.3, fillOpacity: 0.35 };
  };
  function focusReference(ref: MapReference) {
    setActive(old => old.includes('response') ? old : [...old,'response']);
    setContext(true); // A response may legitimately leave the selected area.
    setFocus({ ...ref });
    document.getElementById('results-map')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  const summary = output.summary;
  const stats = [ ['Affected area', summary.affectedAreaSqMetres == null ? 'Unknown' : `${fmt(summary.affectedAreaSqMetres / 1000000, 3)} km² (${fmt(summary.affectedAreaPercentage)}%)`], ['People at risk', fmt(summary.populationAtRisk,0)], ['Affected buildings', fmt(summary.affectedBuildings,0)], ['Critical facilities', fmt(summary.affectedCriticalFacilities,0)], ['Blocked road segments', fmt(summary.blockedRoadSegments,0)], ['Maximum depth', summary.maximumFloodDepthMetres == null ? 'Unknown' : `${fmt(summary.maximumFloodDepthMetres,2)} m`] ];
  return <section className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-2xl font-semibold tracking-tight">Assessment results</h2><p className="text-sm text-slate-500">{session.dataKind === 'engine-fixture' ? 'Engine test example' : geography.name} · Water elevation {input.scenario.waterSurfaceElevationMetres} m ({input.scenario.waterSurfaceVerticalDatum})</p></div><button type="button" className={BUTTON} onClick={onBack}>← Edit scenario</button></div>
    {session.mode === 'preview' && session.dataKind !== 'engine-fixture' && <p role="status" className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"><strong>Preview only.</strong> {session.dataKind === 'collected' ? 'Geographical data is collected from providers; flood impacts, routes and allocations are illustrative.' : 'The map features and numerical results are synthetic.'} The assessment engine has not run. Do not use these results for emergency decisions.</p>}
    {session.dataKind === 'engine-fixture' && <p role="status" className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"><strong>Engine test example.</strong> These are the supplied engine results for a synthetic scenario, not the region you selected or a live assessment.</p>}
    {session.mode === 'assessment' && <p role="status" className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">Model results are partial and subject to the stated assumptions. Routes and resource availability require operational verification.</p>}
    {session.mode === 'assessment' && output.errors.length > 0 && <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-900">{output.errors.map((e,i)=><p key={i}>{textOf(e)}</p>)}</div>}
    <div className="grid grid-cols-2 divide-x divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white sm:grid-cols-3 lg:grid-cols-6">{stats.map(([name,value]) => <div key={name} className="p-4"><p className="text-xs text-slate-500">{name}</p><p className="mt-1 text-xl font-semibold tabular-nums">{value}</p></div>)}</div>
    <div id="results-map" className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"><h3 className="font-semibold">Impact map</h3><div className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-blue-700" checked={context} onChange={e => { setContext(e.target.checked); if (!e.target.checked) { setFocus(null); setReset(n=>n+1); } }} />Show surrounding area</label><button className={BUTTON} type="button" onClick={() => { setFocus(null); setContext(false); setReset(n => n+1); }}>Reset map view</button></div></div>
      <div className="grid lg:grid-cols-[220px_minmax(0,1fr)] border-t border-slate-200">
        <aside className="space-y-3 p-4 lg:border-r lg:border-slate-200"><p className="text-sm font-medium">Map layers</p><div className="grid grid-cols-2 gap-3 lg:grid-cols-1">{LAYERS.map(([id,name]) => <label key={id} className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-blue-700" checked={active.includes(id)} onChange={e => setActive(old => e.target.checked ? [...old,id] : old.filter(v => v !== id))} />{name}</label>)}</div><div className="space-y-2 border-t border-slate-200 pt-3 text-xs text-slate-600"><p><span className="mr-2 inline-block h-2.5 w-3 bg-red-500"/>Affected / blocked</p><p><span className="mr-2 inline-block h-2.5 w-3 bg-amber-600"/>Indirect impact</p><p><span className="mr-2 inline-block h-2.5 w-3 bg-purple-600"/>Uncertainty / response zones</p><p><span className="mr-2 inline-block h-2.5 w-3 bg-blue-700"/>Response routes</p><p className="font-medium text-slate-700">Flood severity</p><div className="flex gap-1">{['#fca5a5','#f87171','#dc2626','#7f1d1d'].map(c=><span key={c} className="h-2 flex-1 rounded-sm" style={{background:c}} />)}</div><div className="flex justify-between"><span>Low</span><span>Critical</span></div><p>Population shading is census-area density, not household locations.</p><p>{context ? 'Surrounding processing area visible. Headline totals still use the selected region.' : 'Only the selected area is visible. Show surrounding area to inspect routes beyond it.'}</p></div></aside>
        <div className="relative z-0 min-w-0"><MapContainer center={geography.centre} zoom={geography.zoom} preferCanvas style={{ height:'clamp(480px, 68vh, 800px)', width:'100%' }}>
          <TileLayer attribution={geography.tileAttribution} url={geography.tileUrl} />
          {active.includes('population') && <GeoJSON data={population} style={f => ({ color:'#7c3aed', weight:0.7, fillColor:'#7c3aed', fillOpacity:f?.properties?.density == null ? 0.04 : 0.08 + 0.45 * Math.sqrt(Number(f.properties.density)/densityMax) })} />}
          {active.includes('rivers') && <GeoJSON data={input.rivers.geometry} style={{ color:'#0284c7', fillColor:'#38bdf8', fillOpacity:0.35, weight:2 }} />}
          {active.includes('flood') && output.floodAssessment.affectedAreas === null && <span className="absolute left-12 top-3 z-[1000] rounded bg-white px-3 py-2 text-xs shadow">Flood polygons unavailable. See warnings.</span>}
          {active.includes('flood') && <GeoJSON key={`flood:${context}`} data={floodFeatures} style={f => {
            const severity = String(f?.properties?.severity ?? 'UNKNOWN');
            const color = ({ LOW:'#fca5a5', MODERATE:'#f87171', HIGH:'#dc2626', CRITICAL:'#7f1d1d', UNKNOWN:'#64748b' } as Record<string,string>)[severity] ?? '#64748b';
            return { color, weight:0, fillColor:color, fillOpacity:0.65 };
          }} />}
          {active.includes('roads') && <GeoJSON data={roadFeatures} style={f => ({ color:f?.properties?.blocked ? '#b91c1c' : f?.properties?.uncertain ? '#7c3aed' : '#64748b', weight:f?.properties?.blocked ? 3.5 : 1.4, opacity:0.85 })} />}
          {active.includes('buildings') && <GeoJSON data={buildingFeatures} style={assetStyle} pointToLayer={(f,p) => L.circleMarker(p,{ ...assetStyle(f), radius:3 })} />}
          {active.includes('facilities') && <GeoJSON data={facilityFeatures} style={assetStyle} pointToLayer={(f,p) => L.circleMarker(p,{ ...assetStyle(f), radius:6, fillOpacity:0.8 })} />}
          <GeoJSON data={session.selection.geometry} style={{ color:'#0f172a', weight:2, dashArray:'5 5', fill:false, interactive:false }} />
          {active.includes('response') && <GeoJSON key={strategy} data={presented.features} style={responseStyle} pointToLayer={(f,p) => L.circleMarker(p,{ ...responseStyle(f), radius:7, fillOpacity:0.85 })} onEachFeature={(feature,layer) => { const label = document.createElement('span'); label.textContent = String(feature.properties?.label ?? ''); layer.bindTooltip(label,{ permanent:true, direction:'center', className:'response-map-label' }); }} />}
          {focus && active.includes('response') && <GeoJSON key={`${strategy}:${focus.id}`} data={geometryFeature(focus.geometry)} style={{ color:'#0f172a', weight:4, fillOpacity:0.04 }} pointToLayer={(_,p)=>L.circleMarker(p,{ color:'#0f172a', radius:11, fillOpacity:0 })} />}
          {!context && outsideSelection && <Pane name="selection-mask" style={{ zIndex: 690, pointerEvents:'none' }}><GeoJSON data={outsideSelection} style={{ stroke:false, fillColor:'#f8fafc', fillOpacity:1, fillRule:'evenodd', interactive:false }} /></Pane>}
          <FitSelection session={session} focus={focus} reset={reset} />
        </MapContainer></div>
      </div>
    </div>
    <div className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div><h3 className="text-lg font-semibold">Emergency response</h3><p className="text-sm text-slate-500">Showing actionable recommendations. Select a map reference to locate it.</p></div>{alternatives.length > 0 && <label className="text-sm font-medium">Strategy <select className="ml-2 rounded-md border border-slate-300 bg-white p-2 text-sm" value={strategy} onChange={e=>{setStrategy(e.target.value);setFocus(null);}}><option value="primary">{output.emergencyResponse.name ?? 'Primary plan'}</option>{alternatives.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}</div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">{[
        ['People scheduled', selectedPlan.evacuation.reduce((total,a)=>total+(a.peopleToEvacuate ?? 0),0), selectedPlan.evacuation.some(a=>a.peopleToEvacuate==null)],
        ['People remaining', selectedPlan.evacuation.reduce((total,a)=>total+(a.peopleRemaining ?? 0),0), selectedPlan.evacuation.some(a=>a.peopleRemaining==null)],
        ['Rescue teams allocated', selectedPlan.rescue.reduce((total,a)=>total+a.rescueTeamsAllocated,0),false],
        ['Ambulances allocated', selectedPlan.medical.reduce((total,a)=>total+a.ambulancesAllocated,0),false],
      ].map(([label,value,unknown])=><div key={String(label)} className="rounded-md border border-slate-200 p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{unknown?'Unknown':fmt(Number(value),0)}</p></div>)}</div>
      {presented.hiddenActionCount > 0 && <p className="mt-4 text-sm text-slate-500">{presented.hiddenActionCount} non-actionable {presented.hiddenActionCount === 1 ? 'entry' : 'entries'} hidden (infeasible, not required or unknown). Unmet needs and resource totals still include the full plan. Full details are available in the results JSON.</p>}
      <div className="divide-y divide-slate-200">{presented.sections.map(section => <section key={section.id} className="py-4"><h4 className="font-semibold">{section.title}</h4>{section.actions.length === 0 ? <p className="mt-2 text-sm text-slate-500">No actionable recommendations for this category.</p> : <div className="mt-2 divide-y divide-slate-100">{section.actions.map(({ action,title,text,details,references }) => <article className="py-3" key={action.id}><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">{title}</p><span className="text-xs text-slate-600">{action.priority} · {action.status.replaceAll('_',' ')}</span></div><p className="mt-1 text-sm">{text}</p>{action.reason && <p className="mt-1 text-sm text-slate-500">{action.reason}</p>}{details.length > 0 && <p className="mt-2 text-xs text-slate-600">{details.join(' · ')}</p>}<div className="mt-2 flex flex-wrap gap-2">{references.map(ref => <button className="rounded border border-blue-200 px-2 py-1 text-xs font-medium text-blue-800 hover:bg-blue-50" type="button" key={ref.id} onClick={() => focusReference(ref)}>{ref.label} · {ref.name}</button>)}</div></article>)}</div>}</section>)}</div>
      <div className="border-t border-slate-200 pt-4">
        <h4 className="font-semibold">Resource use</h4>
        <div className="mt-2 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="text-slate-500"><th>Resource</th><th>Available</th><th>Allocated</th><th>Remaining</th></tr></thead><tbody>{Object.entries(selectedPlan.resourceUtilization).map(([name,value]) => {
          if (!value || typeof value !== 'object') return null;
          const v = value as Record<string, unknown>;
          const display = (key: string) => typeof v[key] === 'number' ? fmt(v[key]) : 'Unknown';
          return <tr key={name} className="border-t border-slate-100"><td className="py-2">{name.replace(/([A-Z])/g,' $1').replace(/^./,c=>c.toUpperCase())}</td><td>{display('available')}</td><td>{display('allocated')}</td><td>{display('remaining')}</td></tr>;
        })}</tbody></table></div>
        <p className="mt-3 text-xs text-slate-600">Supply allocations are reservations, not confirmed deliveries.</p>
        <div className="mt-2 flex flex-wrap gap-3 text-sm">{Object.entries(selectedPlan.unmetNeeds).map(([key,value]) => <span key={key}>{key.replace(/([A-Z])/g,' $1')}: {typeof value === 'number' ? fmt(value) : 'Unknown'}</span>)}</div>
      </div>
    </div>
    <details className="rounded-lg border border-slate-200 bg-white p-4 text-sm"><summary className="cursor-pointer font-medium">Data, assumptions and limitations</summary><div className="mt-3 space-y-3 text-slate-600">{[...session.dataWarnings,...output.warnings].map((w,i)=><p key={`${w.code}:${i}`}>{w.message}</p>)}{output.assumptions.map((a,i)=><p key={`assumption-${i}`}>{textOf(a)}</p>)}{input.metadata.sources.map((s,i)=><p key={`${s.dataset}:${i}`}>{s.sourceUrl ? <a className="underline" href={s.sourceUrl} target="_blank" rel="noreferrer">{s.dataset}</a> : s.dataset} · {s.provider} · {s.referenceDate ?? 'Reference date unknown'}</p>)}<div className="flex flex-wrap gap-2"><button type="button" className={BUTTON} onClick={()=>exportJson(input,'assessment-input.json')}>Download input JSON</button><button type="button" className={BUTTON} onClick={()=>exportJson(output,session.mode === 'preview'?'preview-output.json':'assessment-output.json')}>Download results JSON</button></div></div></details>
  </section>;
}
