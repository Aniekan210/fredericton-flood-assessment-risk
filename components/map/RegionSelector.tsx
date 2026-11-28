'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet-draw';
import 'leaflet-draw/dist/leaflet.draw.css';
import { MapContainer, TileLayer, GeoJSON, Marker, useMap } from 'react-leaflet';
import type { BoundingBox, RegionGeometry, RegionSelection } from '../../types/geography';
import TerrainPreview from './TerrainPreview';
import { citySelection, clipSelection, mergeBoundary, selectionAreaKm2 } from '../../lib/geodata/selection';

const CENTER: L.LatLngTuple = [45.9636, -66.6431];
const BUTTON = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-40';
const PRIMARY = 'rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-40';

function extractBounds(bounds: L.LatLngBounds): BoundingBox {
  return { north: bounds.getNorth(), south: bounds.getSouth(), east: bounds.getEast(), west: bounds.getWest() };
}
function toLeafletBounds(b: BoundingBox): L.LatLngBoundsExpression {
  return [[b.south, b.west], [b.north, b.east]];
}

// Use Leaflet Draw only for creating a rectangle; our own labelled controls and
// handles edit the un-clipped rectangle without exposing its outside fill.
function DrawTool({ drawing, onDraw, onStop }: {
  drawing: boolean; onDraw: (bounds: BoundingBox) => void; onStop: () => void;
}) {
  const map = useMap();
  useEffect(() => {
    if (!drawing) return;
    const tool = new L.Draw.Rectangle(map, {
      shapeOptions: { color: '#2563eb', fillOpacity: 0, dashArray: '5 5', weight: 2 },
    });
    const created = (event: L.LeafletEvent) => {
      const layer = (event as L.DrawEvents.Created).layer;
      if (layer instanceof L.Rectangle) onDraw(extractBounds(layer.getBounds()));
    };
    map.on(L.Draw.Event.CREATED, created);
    map.on(L.Draw.Event.DRAWSTOP, onStop);
    tool.enable();
    return () => {
      map.off(L.Draw.Event.CREATED, created);
      map.off(L.Draw.Event.DRAWSTOP, onStop);
      tool.disable();
    };
  }, [map, drawing, onDraw, onStop]);
  return null;
}

const cornerIcon = L.divIcon({
  className: '', iconSize: [16, 16], iconAnchor: [8, 8],
  html: '<div style="width:16px;height:16px;background:white;border:2px solid #2563eb;border-radius:3px;box-shadow:0 1px 4px #0005;cursor:nwse-resize"></div>',
});
const moveIcon = L.divIcon({
  className: '', iconSize: [30, 30], iconAnchor: [15, 15],
  html: '<div style="width:30px;height:30px;background:#2563eb;color:white;border:2px solid white;border-radius:50%;display:grid;place-items:center;font-size:20px;box-shadow:0 1px 4px #0005;cursor:move">✥</div>',
});

function EditHandles({ bounds, onChange }: { bounds: BoundingBox; onChange: (bounds: BoundingBox) => void }) {
  const centre: L.LatLngTuple = [(bounds.north + bounds.south) / 2, (bounds.east + bounds.west) / 2];
  const corners = [
    { id: 'nw', title: 'Resize north-west corner', point: [bounds.north, bounds.west], opposite: [bounds.south, bounds.east] },
    { id: 'ne', title: 'Resize north-east corner', point: [bounds.north, bounds.east], opposite: [bounds.south, bounds.west] },
    { id: 'sw', title: 'Resize south-west corner', point: [bounds.south, bounds.west], opposite: [bounds.north, bounds.east] },
    { id: 'se', title: 'Resize south-east corner', point: [bounds.south, bounds.east], opposite: [bounds.north, bounds.west] },
  ];
  return <>
    {corners.map(corner => (
      <Marker key={corner.id} position={corner.point as L.LatLngTuple} icon={cornerIcon} title={corner.title} draggable
        eventHandlers={{ dragend: (event) => {
          const p = (event.target as L.Marker).getLatLng();
          const [lat, lng] = corner.opposite;
          const next = extractBounds(L.latLngBounds([lat, lng], p));
          // Reject zero-area rectangles, and return the handle to its old position.
          if (next.north - next.south < 0.000001 || next.east - next.west < 0.000001) {
            (event.target as L.Marker).setLatLng(corner.point as L.LatLngTuple);
            return;
          }
          onChange(next);
        } }} />
    ))}
    <Marker position={centre} icon={moveIcon} title="Move selection" draggable
      eventHandlers={{ dragend: (event) => {
        const p = (event.target as L.Marker).getLatLng();
        const dy = p.lat - centre[0], dx = p.lng - centre[1];
        onChange({ north: bounds.north + dy, south: bounds.south + dy, east: bounds.east + dx, west: bounds.west + dx });
      } }} />
  </>;
}

function FitCity({ boundary, request }: { boundary: RegionGeometry | null; request: number }) {
  const map = useMap();
  useEffect(() => {
    if (boundary) map.fitBounds(toLeafletBounds(citySelection(boundary).selectedBounds), { padding: [24, 24] });
  }, [map, boundary, request]);
  return null;
}

export default function RegionSelector() {
  const [boundary, setBoundary] = useState<RegionGeometry | null>(null);
  const [boundaryError, setBoundaryError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [mode, setMode] = useState<'city' | 'custom' | null>(null);
  const [rectangle, setRectangle] = useState<BoundingBox | null>(null);
  const [editing, setEditing] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [fitRequest, setFitRequest] = useState(0);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function loadBoundary() {
      setLoading(true);
      setBoundaryError('');
      try {
        const res = await fetch('/api/boundary', { signal: controller.signal });
        if (!res.ok) throw new Error('Could not load the Fredericton boundary.');
        const data: RegionGeometry = await res.json();
        const merged = mergeBoundary(data);
        if (!controller.signal.aborted) setBoundary(merged);
      } catch (error) {
        if (!controller.signal.aborted) setBoundaryError(error instanceof Error ? error.message : 'Boundary unavailable');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadBoundary();
    return () => controller.abort();
  }, [retry]);

  // A rectangle is an editing tool, not the actual geographical selection.
  // All data queries and masks later use this clipped region instead.
  const { selection, clipError } = useMemo((): { selection: RegionSelection | null; clipError: string } => {
    if (!boundary || !mode) return { selection: null, clipError: '' };
    try {
      return { selection: mode === 'city' ? citySelection(boundary) : rectangle ? clipSelection(boundary, rectangle) : null, clipError: '' };
    } catch {
      return { selection: null, clipError: 'Could not intersect this region with the municipal boundary. Try a different area.' };
    }
  }, [boundary, mode, rectangle]);

  const onDraw = useCallback((bounds: BoundingBox) => {
    setRectangle(bounds); setMode('custom'); setEditing(true); setDrawing(false); setSubmitted(false);
  }, []);
  const onStop = useCallback(() => setDrawing(false), []);
  const updateRectangle = useCallback((bounds: BoundingBox) => {
    setRectangle(bounds); setSubmitted(false);
  }, []);
  function selectCity() {
    setMode('city'); setRectangle(null); setDrawing(false); setEditing(false); setSubmitted(false); setFitRequest(v => v + 1);
  }
  function clear() {
    setMode(null); setRectangle(null); setDrawing(false); setEditing(false); setSubmitted(false);
  }
  function startDraw() {
    setEditing(false); setDrawing(true); setSubmitted(false);
  }
  function confirm() {
    if (!selection) return;
    setEditing(false); setSubmitted(true);
    console.log('Selected region:', selection);
    // Next stage: pass this selection to the geographical data pipeline.
  }

  const instruction = drawing ? 'Click and drag on the map to draw your rectangle. Release to select the overlap with Fredericton.'
    : editing ? 'Drag a white corner to resize, or the blue centre handle to move. The highlighted area updates when you release.'
    : mode === 'city' ? 'The complete municipal area is selected. Draw a custom area to narrow the assessment.'
    : mode === 'custom' ? 'Your custom region is selected. Use Edit area to move or resize it.'
    : 'Choose the entire municipality or draw a rectangle for a smaller assessment.';
  const shapeKey = mode === 'city' ? 'city' : `custom-${rectangle?.north}-${rectangle?.south}-${rectangle?.west}-${rectangle?.east}`;

  return (
    <section className="space-y-4 text-slate-900">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-lg font-semibold">1. Select assessment region</h2>
        <p className="mt-1 text-sm text-slate-600">Only land and water within the Fredericton municipal boundary can be selected.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={mode === 'city' && !drawing ? PRIMARY : BUTTON} disabled={!boundary} onClick={selectCity}>Entire Fredericton</button>
          <button type="button" className={drawing ? PRIMARY : BUTTON} disabled={!boundary} onClick={() => drawing ? setDrawing(false) : startDraw()}>{drawing ? 'Cancel drawing' : 'Draw custom area'}</button>
          <button type="button" className={editing ? PRIMARY : BUTTON} disabled={mode !== 'custom' || !rectangle || drawing} onClick={() => setEditing(v => !v)}>{editing ? 'Done editing' : 'Edit area'}</button>
          <button type="button" className={BUTTON} disabled={!mode && !drawing} onClick={clear}>Clear selection</button>
        </div>
        <p aria-live="polite" className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">{instruction}</p>
        {loading && <p role="status" className="mt-2 text-sm text-slate-600">Loading municipal boundary…</p>}
        {boundaryError && <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          <span>{boundaryError} Selection is disabled until the boundary is available.</span>
          <button type="button" className={BUTTON} onClick={() => setRetry(v => v + 1)}>Retry boundary</button>
        </div>}
        <div className="relative z-0 mt-4 overflow-hidden rounded-lg border border-slate-200" aria-label="Fredericton assessment map">
          <MapContainer center={CENTER} zoom={12} style={{ height: 'clamp(340px, 55vh, 640px)', width: '100%' }}>
            <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {boundary && <GeoJSON data={boundary} style={{ color: '#334155', weight: 2, fill: false, interactive: false }} />}
            {selection && <GeoJSON key={shapeKey} data={selection.geometry} style={{ color: '#2563eb', weight: 2.5, fillColor: '#2563eb', fillOpacity: 0.25, interactive: false }} />}
            {editing && rectangle && !drawing && <EditHandles bounds={rectangle} onChange={updateRectangle} />}
            <DrawTool drawing={drawing} onDraw={onDraw} onStop={onStop} />
            <FitCity boundary={boundary} request={fitRequest} />
          </MapContainer>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-700" aria-label="Map legend">
          <span className="flex items-center gap-2"><span className="h-3 w-5 rounded-sm border-2 border-slate-700" />Municipal boundary</span>
          <span className="flex items-center gap-2"><span className="h-3 w-5 rounded-sm border-2 border-blue-600 bg-blue-200" />Selected assessment area</span>
          {editing && <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm border-2 border-blue-600 bg-white" />Resize handles</span>}
        </div>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-lg font-semibold">2. Review selection</h2>
            <p className="mt-1 text-sm text-slate-600">{selection ? selection.mode === 'city' ? 'Entire Fredericton municipality' : 'Custom region clipped to the municipal boundary' : 'No valid assessment region selected yet.'}</p></div>
          {selection && <div className="rounded-lg bg-blue-50 px-4 py-2 text-right"><p className="text-xs text-blue-800">Selected area</p><p className="text-xl font-semibold tabular-nums text-blue-950">{selectionAreaKm2(selection).toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 })} km²</p></div>}
        </div>
        {clipError ? <p role="alert" className="mt-3 text-sm text-red-700">{clipError}</p> : mode === 'custom' && rectangle && !selection && <p role="alert" className="mt-3 text-sm text-amber-800">This rectangle does not overlap Fredericton. Move or resize it to continue.</p>}
        {selection && <><p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Data retrieval bounds · WGS84 degrees</p><div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(['north','south','east','west'] as const).map(key => <div key={key} className="rounded-lg bg-slate-50 p-2.5"><p className="text-xs capitalize text-slate-500">{key}</p><p className="font-mono text-sm tabular-nums">{selection.selectedBounds[key].toFixed(6)}</p></div>)}
        </div></>}
        <div className="mt-4 flex flex-wrap items-center gap-3"><button type="button" disabled={!selection || drawing} className={PRIMARY} onClick={confirm}>Confirm region</button>
          <p className="text-xs text-slate-500">Confirm the selection before loading its terrain data.</p></div>
        {submitted && <p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Region confirmed. You can now retrieve its terrain data.</p>}
      </div>
      {submitted && selection && <TerrainPreview key={shapeKey} selection={selection} />}
    </section>
  );
}
