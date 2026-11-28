'use client';

import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { MapContainer, TileLayer, GeoJSON, useMap } from 'react-leaflet';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { geography } from '../../config/geography';
import type { AssessmentSession } from '../../lib/assessment-ui/session';
import { impactIds, presentResponse, type MapReference } from '../../lib/assessment-ui/presentation';

const LAYERS = [
  ['flood', 'Affected areas'], ['population', 'Population density'], ['buildings', 'Buildings'],
  ['roads', 'Road network'], ['facilities', 'Critical facilities'], ['rivers', 'Rivers'], ['response', 'Emergency response'],
] as const;
type Layer = typeof LAYERS[number][0];
const collection = (features: Feature[]): FeatureCollection => ({ type: 'FeatureCollection', features });
const geometryFeature = (geometry: Geometry): Feature => ({ type: 'Feature', geometry, properties: {} });
const fmt = (value: number | null | undefined, digits = 1) => value == null ? 'Unknown' : value.toLocaleString(undefined, { maximumFractionDigits: digits });
const BUTTON = 'rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50';

function FitSelection({ session, focus }: { session: AssessmentSession; focus: MapReference | null }) {
  const map = useMap();
  useEffect(() => {
    if (focus) {
      const bounds = L.geoJSON(geometryFeature(focus.geometry)).getBounds();
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [45,45], maxZoom: 17 });
    } else {
      const b = session.selection.selectedBounds;
      map.fitBounds([[b.south,b.west],[b.north,b.east]], { padding: [24,24] });
    }
  }, [map, session, focus]);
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
  const [active, setActive] = useState<Layer[]>(['flood','roads','response']);
  const [strategy, setStrategy] = useState('primary');
  const [focus, setFocus] = useState<MapReference | null>(null);
  const selectedPlan = output.emergencyResponse.alternatives.find(a => a.id === strategy) ?? output.emergencyResponse;
  const presented = useMemo(() => presentResponse(selectedPlan, input), [selectedPlan,input]);
  const blocked = useMemo(() => impactIds(output.infrastructureAssessment.blockedRoads), [output]);
  const direct = useMemo(() => impactIds([...output.infrastructureAssessment.affectedBuildings, ...output.infrastructureAssessment.affectedFacilities]), [output]);
  const indirect = useMemo(() => impactIds(output.infrastructureAssessment.indirectlyAffectedInfrastructure), [output]);
  const uncertain = useMemo(() => impactIds(output.infrastructureAssessment.uncertainInfrastructure), [output]);
  const roadFeatures = useMemo(() => collection(input.roads.segments.map(r => ({ type: 'Feature', id: r.id, geometry: { type: 'LineString', coordinates: r.geometry }, properties: { id:r.id, blocked:blocked.has(r.id) } }))), [input,blocked]);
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
    setFocus({ ...ref });
    document.getElementById('results-map')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  const summary = output.summary;
  const stats = [ ['Affected area', summary.affectedAreaSqMetres == null ? 'Unknown' : `${fmt(summary.affectedAreaSqMetres / 1000000, 3)} km²`], ['People at risk', fmt(summary.populationAtRisk,0)], ['Affected buildings', fmt(summary.affectedBuildings,0)], ['Critical facilities', fmt(summary.affectedCriticalFacilities,0)], ['Blocked road segments', fmt(summary.blockedRoadSegments,0)], ['Maximum depth', summary.maximumFloodDepthMetres == null ? 'Unknown' : `${fmt(summary.maximumFloodDepthMetres,2)} m`] ];
  return <section className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-2xl font-semibold tracking-tight">Assessment results</h2><p className="text-sm text-slate-500">{geography.name} · Water elevation {input.scenario.waterSurfaceElevationMetres} m ({input.scenario.waterSurfaceVerticalDatum})</p></div><button type="button" className={BUTTON} onClick={onBack}>← Edit scenario</button></div>
    {session.mode === 'preview' && <p role="status" className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"><strong>Preview only.</strong> {session.dataKind === 'collected' ? 'Geographical data is collected from providers; flood impacts, routes and allocations are illustrative.' : 'The map features and numerical results are synthetic.'} The assessment engine has not run. Do not use these results for emergency decisions.</p>}
    {session.mode === 'assessment' && output.errors.length > 0 && <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-900">{output.errors.map((e,i)=><p key={i}>{textOf(e)}</p>)}</div>}
    <div className="grid grid-cols-2 divide-x divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white sm:grid-cols-3 lg:grid-cols-6">{stats.map(([name,value]) => <div key={name} className="p-4"><p className="text-xs text-slate-500">{name}</p><p className="mt-1 text-xl font-semibold tabular-nums">{value}</p></div>)}</div>
    <div id="results-map" className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"><h3 className="font-semibold">Impact map</h3><button className={BUTTON} type="button" onClick={() => setFocus(null)}>Reset map view</button></div>
      <div className="grid lg:grid-cols-[220px_minmax(0,1fr)] border-t border-slate-200">
        <aside className="space-y-3 p-4 lg:border-r lg:border-slate-200"><p className="text-sm font-medium">Map layers</p><div className="grid grid-cols-2 gap-3 lg:grid-cols-1">{LAYERS.map(([id,name]) => <label key={id} className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-blue-700" checked={active.includes(id)} onChange={e => setActive(old => e.target.checked ? [...old,id] : old.filter(v => v !== id))} />{name}</label>)}</div><div className="space-y-2 border-t border-slate-200 pt-3 text-xs text-slate-600"><p><span className="mr-2 inline-block h-2.5 w-3 bg-red-500"/>Affected / blocked</p><p><span className="mr-2 inline-block h-2.5 w-3 bg-amber-600"/>Indirect impact</p><p><span className="mr-2 inline-block h-2.5 w-3 bg-purple-600"/>Uncertainty / response zones</p><p><span className="mr-2 inline-block h-2.5 w-3 bg-blue-700"/>Response routes</p><p>Population shading is census-area density, not household locations.</p></div></aside>
        <div className="relative z-0 min-w-0"><MapContainer center={geography.centre} zoom={geography.zoom} preferCanvas style={{ height:'clamp(400px, 60vh, 680px)', width:'100%' }}>
          <TileLayer attribution={geography.tileAttribution} url={geography.tileUrl} />
          {active.includes('population') && <GeoJSON data={population} style={f => ({ color:'#7c3aed', weight:0.7, fillColor:'#7c3aed', fillOpacity:f?.properties?.density == null ? 0.04 : 0.08 + 0.45 * Math.sqrt(Number(f.properties.density)/densityMax) })} />}
          {active.includes('rivers') && <GeoJSON data={input.rivers.geometry} style={{ color:'#0284c7', fillColor:'#38bdf8', fillOpacity:0.35, weight:2 }} />}
          {active.includes('flood') && <GeoJSON data={output.floodAssessment.affectedAreas} style={f => ({ color:'#b91c1c', weight:0.5, fillColor:'#ef4444', fillOpacity:Math.min(0.75,0.18 + Math.max(0, Number(f?.properties?.depthMetres ?? 1) || 0)*0.2) })} />}
          {active.includes('roads') && <GeoJSON data={roadFeatures} style={f => ({ color:f?.properties?.blocked ? '#b91c1c' : '#64748b', weight:f?.properties?.blocked ? 3.5 : 1.4, opacity:0.85 })} />}
          {active.includes('buildings') && <GeoJSON data={buildingFeatures} style={assetStyle} pointToLayer={(f,p) => L.circleMarker(p,{ ...assetStyle(f), radius:3 })} />}
          {active.includes('facilities') && <GeoJSON data={facilityFeatures} style={assetStyle} pointToLayer={(f,p) => L.circleMarker(p,{ ...assetStyle(f), radius:6, fillOpacity:0.8 })} />}
          <GeoJSON data={session.selection.geometry} style={{ color:'#0f172a', weight:2, dashArray:'5 5', fill:false, interactive:false }} />
          {active.includes('response') && <GeoJSON key={strategy} data={presented.features} style={responseStyle} pointToLayer={(f,p) => L.circleMarker(p,{ ...responseStyle(f), radius:7, fillOpacity:0.85 })} onEachFeature={(feature,layer) => { const label = document.createElement('span'); label.textContent = String(feature.properties?.label ?? ''); layer.bindTooltip(label,{ permanent:true, direction:'center', className:'response-map-label' }); }} />}
          {focus && active.includes('response') && <GeoJSON key={`${strategy}:${focus.id}`} data={geometryFeature(focus.geometry)} style={{ color:'#0f172a', weight:4, fillOpacity:0.04 }} pointToLayer={(_,p)=>L.circleMarker(p,{ color:'#0f172a', radius:11, fillOpacity:0 })} />}
          <FitSelection session={session} focus={focus} />
        </MapContainer></div>
      </div>
    </div>
    <div className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div><h3 className="text-lg font-semibold">Emergency response</h3><p className="text-sm text-slate-500">Select a map reference to locate it.</p></div>{output.emergencyResponse.alternatives.length > 0 && <label className="text-sm font-medium">Strategy <select className="ml-2 rounded-md border border-slate-300 bg-white p-2 text-sm" value={strategy} onChange={e=>{setStrategy(e.target.value);setFocus(null);}}><option value="primary">Primary plan</option>{output.emergencyResponse.alternatives.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}</div>
      <div className="divide-y divide-slate-200">{presented.sections.map(section => <section key={section.id} className="py-4"><h4 className="font-semibold">{section.title}</h4>{section.actions.length === 0 ? <p className="mt-2 text-sm text-slate-500">No actions returned for this category.</p> : <div className="mt-2 divide-y divide-slate-100">{section.actions.map(({ action,title,text,details,references }) => <article className="py-3" key={action.id}><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">{title}</p><span className="text-xs text-slate-600">{action.priority} · {action.status.replaceAll('_',' ')}</span></div><p className="mt-1 text-sm">{text}</p>{action.reason && <p className="mt-1 text-sm text-slate-500">{action.reason}</p>}{details.length > 0 && <p className="mt-2 text-xs text-slate-600">{details.join(' · ')}</p>}<div className="mt-2 flex flex-wrap gap-2">{references.map(ref => <button className="rounded border border-blue-200 px-2 py-1 text-xs font-medium text-blue-800 hover:bg-blue-50" type="button" key={ref.id} onClick={() => focusReference(ref)}>{ref.label} · {ref.name}</button>)}</div></article>)}</div>}</section>)}</div>
    </div>
    <details className="rounded-lg border border-slate-200 bg-white p-4 text-sm"><summary className="cursor-pointer font-medium">Data, assumptions and limitations</summary><div className="mt-3 space-y-3 text-slate-600">{[...session.dataWarnings,...output.warnings].map((w,i)=><p key={`${w.code}:${i}`}>{w.message}</p>)}{output.assumptions.map((a,i)=><p key={`assumption-${i}`}>{textOf(a)}</p>)}{input.metadata.sources.map((s,i)=><p key={`${s.dataset}:${i}`}><a className="underline" href={s.sourceUrl} target="_blank" rel="noreferrer">{s.dataset}</a> · {s.provider} · {s.referenceDate ?? 'Reference date unknown'}</p>)}<div className="flex flex-wrap gap-2"><button type="button" className={BUTTON} onClick={()=>exportJson(input,'assessment-input.json')}>Download input JSON</button><button type="button" className={BUTTON} onClick={()=>exportJson(output,session.mode === 'preview'?'preview-output.json':'assessment-output.json')}>Download results JSON</button></div></div></details>
  </section>;
}
