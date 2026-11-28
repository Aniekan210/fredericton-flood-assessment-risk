'use client';
import { useState } from 'react';
import type { RegionSelection } from '../../types/geography';
import type { TerrainResponse } from '../../types/terrain';

export default function TerrainPreview({selection}:{selection:RegionSelection}) {
  const [cellSize,setCellSize]=useState(20);
  const [bufferMetres,setBufferMetres]=useState(1000);
  const [result,setResult]=useState<TerrainResponse|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function load() {
    setBusy(true);setError('');setResult(null);
    try {
      const res=await fetch('/api/terrain',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({selection,cellSize,bufferMetres})});
      const body=await res.json();
      if(!res.ok) throw new Error(body.error??'Terrain request failed.');
      setResult(body as TerrainResponse);
      console.log('Terrain data (partial assessment input):',body);
    } catch(e) {setError(e instanceof Error?e.message:'Unable to load terrain.');}
    finally {setBusy(false);}
  }
  function download() {
    if(!result) return;
    const {region,terrain,metadata}=result;
    const url=URL.createObjectURL(new Blob([JSON.stringify({region,terrain,metadata})],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='terrain-input.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <h2 className="text-lg font-semibold">3. Retrieve terrain data</h2>
    <p className="text-sm text-slate-600">Retrieve bare-earth elevations from GeoNB. The surrounding buffer is included for propagation and routing, but excluded from selected-area statistics.</p>
    <div className="flex flex-wrap items-end gap-4">
      <label className="space-y-1 text-sm font-medium">Grid resolution
        <select disabled={busy} value={cellSize} onChange={e=>{setCellSize(Number(e.target.value));setResult(null);}} className="block rounded-lg border border-slate-300 bg-white p-2">
          <option value={10}>10 m (detailed)</option><option value={20}>20 m (default)</option><option value={30}>30 m (coarse)</option>
        </select>
      </label>
      <label className="space-y-1 text-sm font-medium">Processing buffer
        <select disabled={busy} value={bufferMetres} onChange={e=>{setBufferMetres(Number(e.target.value));setResult(null);}} className="block rounded-lg border border-slate-300 bg-white p-2">
          {[0,500,1000,1500,2000].map(n=><option key={n} value={n}>{n} m</option>)}
        </select>
      </label>
      <button type="button" disabled={busy} onClick={load} className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-50">{busy?'Loading terrain…': 'Load terrain'}</button>
    </div>
    {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {result&&<div className="space-y-3">
      <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Terrain ready · Cache {result.diagnostics.cache} · Expires {new Date(result.diagnostics.expiresAt).toLocaleString()}</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {Object.entries({'Grid dimensions':`${result.terrain.rows} × ${result.terrain.columns}`,'Selected cells':result.diagnostics.selectedCells.toLocaleString(),'Missing cells (selected)':result.diagnostics.selectedMissingCells.toLocaleString(),'Min elevation (selected)':result.diagnostics.minimumElevation?.toFixed(2)??'Unknown','Max elevation (selected)':result.diagnostics.maximumElevation?.toFixed(2)??'Unknown','Vertical datum':result.terrain.verticalDatum}).map(([k,v])=><div key={k} className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">{k}</p><p className="font-semibold tabular-nums">{v}</p></div>)}
      </div>
      <p className="text-xs text-slate-600">Elevations are in metres. Missing elevations are null. This is a partial engine input, not a flood assessment.</p>
      <button type="button" onClick={download} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">Download terrain JSON</button>
    </div>}
  </div>;
}
