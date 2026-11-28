'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet-draw';
import 'leaflet-draw/dist/leaflet.draw.css';
import { MapContainer, TileLayer, GeoJSON, Marker, Rectangle, useMap } from 'react-leaflet';
import type { BoundingBox, RegionGeometry, RegionSelection } from '../../types/geography';
import AssessmentSetup from './AssessmentSetup';
import type { AssessmentSession } from '../../lib/assessment-ui/session';
import { geography } from '../../config/geography';
import { citySelection, clipSelection, mergeBoundary, selectionAreaKm2 } from '../../lib/geodata/selection';

const CENTER: L.LatLngTuple = geography.centre;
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
const tool = new L.Draw.Rectangle(map as L.DrawMap, {
  shapeOptions: {
    color: "#2563eb",
    fillOpacity: 0,
    dashArray: "5 5",
    weight: 2,
  },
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

function EditHandles({ bounds, onChange, onPreview }: { bounds: BoundingBox; onChange: (bounds: BoundingBox) => void; onPreview: (bounds: BoundingBox | null) => void }) {
  const centre = useMemo<L.LatLngTuple>(() => [(bounds.north + bounds.south) / 2, (bounds.east + bounds.west) / 2], [bounds]);
  const corners = useMemo(() => [
    { id: 'nw', title: 'Resize north-west corner', point: [bounds.north, bounds.west], opposite: [bounds.south, bounds.east] },
    { id: 'ne', title: 'Resize north-east corner', point: [bounds.north, bounds.east], opposite: [bounds.south, bounds.west] },
    { id: 'sw', title: 'Resize south-west corner', point: [bounds.south, bounds.west], opposite: [bounds.north, bounds.east] },
    { id: 'se', title: 'Resize south-east corner', point: [bounds.south, bounds.east], opposite: [bounds.north, bounds.west] },
  ], [bounds]);
  return <>
    {corners.map(corner => (
      <Marker key={corner.id} position={corner.point as L.LatLngTuple} icon={cornerIcon} title={corner.title} draggable
        eventHandlers={{ drag: (event) => {
          const p = (event.target as L.Marker).getLatLng();
          onPreview(extractBounds(L.latLngBounds(corner.opposite as L.LatLngTuple, p)));
        }, dragend: (event) => {
          onPreview(null);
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
      eventHandlers={{ drag: (event) => {
        const p = (event.target as L.Marker).getLatLng();
        const dy = p.lat - centre[0], dx = p.lng - centre[1];
        onPreview({ north: bounds.north + dy, south: bounds.south + dy, east: bounds.east + dx, west: bounds.west + dx });
      }, dragend: (event) => {
        onPreview(null);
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

function RefreshMap({ active }: { active: boolean }) {
  const map = useMap();
  useEffect(() => {
    if (active) {
      const frame = requestAnimationFrame(() => map.invalidateSize());
      return () => cancelAnimationFrame(frame);
    }
  }, [active, map]);
  return null;
}

export default function RegionSelector({ active, onComplete }: { active: boolean; onComplete: (session: AssessmentSession) => void }) {
  const [boundary, setBoundary] = useState<RegionGeometry | null>(null);
  const [boundaryError, setBoundaryError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [mode, setMode] = useState<'city' | 'custom'>('custom');
  const [rectangle, setRectangle] = useState<BoundingBox | null>(null);
  const [preview, setPreview] = useState<BoundingBox | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fitRequest, setFitRequest] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function loadBoundary() {
      setLoading(true);
      setBoundaryError('');
      try {
        const res = await fetch('/api/boundary', { signal: controller.signal });
        if (!res.ok) throw new Error('Could not load the municipal boundary.');
        const merged = mergeBoundary(await res.json());
        if (controller.signal.aborted) return;
        setBoundary(merged);
        // Begin with a small editable area around the configured centre.
        const [lat, lon] = geography.centre;
        const halfLat = 0.009, halfLon = halfLat / Math.cos(lat * Math.PI / 180);
        const initial = { north: lat + halfLat, south: lat - halfLat, east: lon + halfLon, west: lon - halfLon };
        if (clipSelection(merged, initial)) setRectangle(initial);
        else setMode('city');
      } catch (error) {
        if (!controller.signal.aborted) setBoundaryError(error instanceof Error ? error.message : 'Boundary unavailable.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadBoundary();
    return () => controller.abort();
  }, [retry]);

  const shownRectangle = preview ?? rectangle;
  const selection = useMemo(() => {
    if (!boundary) return null;
    try {
      return mode === 'city' ? citySelection(boundary) : shownRectangle ? clipSelection(boundary, shownRectangle) : null;
    } catch { return null; }
  }, [boundary, mode, shownRectangle]);
  const onDraw = useCallback((bounds: BoundingBox) => {
    setRectangle(bounds); setMode('custom'); setPreview(null); setDrawing(false);
  }, []);
  const onStop = useCallback(() => setDrawing(false), []);
  const onChange = useCallback((bounds: BoundingBox) => { setRectangle(bounds); setPreview(null); }, []);
  const shapeKey = mode === 'city' ? 'city' : JSON.stringify(shownRectangle);

  return <section className="space-y-5">
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div><h2 className="font-semibold">Assessment area</h2><p className="text-sm text-slate-500">{selection ? `${selectionAreaKm2(selection).toFixed(2)} km² selected` : 'No area selected'}</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BUTTON} disabled={!boundary || busy} onClick={() => { setMode('city'); setDrawing(false); setPreview(null); setFitRequest(v => v + 1); }}>Entire city</button>
          <button type="button" className={drawing ? PRIMARY : BUTTON} disabled={!boundary || busy} onClick={() => setDrawing(v => !v)}>{drawing ? 'Cancel drawing' : 'Draw new area'}</button>
        </div>
      </div>
      {loading && <p role="status" className="px-4 pb-3 text-sm text-slate-500">Loading city boundary…</p>}
      {boundaryError && <div role="alert" className="px-4 pb-3 text-sm text-red-700">{boundaryError} <button type="button" className="underline" onClick={() => setRetry(v => v + 1)}>Retry</button></div>}
      <div className="relative z-0 border-y border-slate-200">
        <MapContainer center={CENTER} zoom={geography.zoom} style={{ height: 'clamp(360px, 53vh, 610px)', width: '100%' }}>
          <TileLayer attribution={geography.tileAttribution} url={geography.tileUrl} />
          {boundary && <GeoJSON data={boundary} style={{ color: '#475569', weight: 2, fill: false, interactive: false }} />}
          {selection && <GeoJSON key={shapeKey} data={selection.geometry} style={{ color: '#2563eb', weight: 2, fillColor: '#2563eb', fillOpacity: 0.24, interactive: false }} />}
          {mode === 'custom' && rectangle && !drawing && !busy && <EditHandles bounds={rectangle} onChange={onChange} onPreview={setPreview} />}
          {mode === 'custom' && shownRectangle && !selection && <Rectangle bounds={toLeafletBounds(shownRectangle)} pathOptions={{ color: '#b91c1c', fill: false, dashArray: '5 5', interactive: false }} />}
          <DrawTool drawing={drawing && !busy} onDraw={onDraw} onStop={onStop} />
          <FitCity boundary={boundary} request={fitRequest} />
          <RefreshMap active={active} />
        </MapContainer>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-slate-600">
        <span>{drawing ? 'Drag on the map to draw an area.' : mode === 'city' ? 'Entire municipal boundary selected. Draw a smaller area if needed.' : 'Drag the corners to resize or the centre to move. Pan and zoom normally.'}</span>
        <span className="flex items-center gap-2"><span className="h-3 w-4 border border-slate-500" /> City <span className="ml-2 h-3 w-4 border border-blue-600 bg-blue-200" /> Selection</span>
      </div>
      {!loading && boundary && !selection && <p role="alert" className="px-4 pb-3 text-sm text-red-700">The selection must overlap {geography.name}.</p>}
    </div>
    <AssessmentSetup selection={selection} selectionInProgress={drawing || preview !== null} onBusy={setBusy} onComplete={onComplete} />
  </section>;
}
