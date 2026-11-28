'use client';

import dynamic from 'next/dynamic';
import { geography } from '../config/geography';

const RegionSelector = dynamic(() => import('../components/map/RegionSelector'), {
  ssr: false,
  loading: () => <p className="rounded-xl border border-slate-200 bg-white p-6 text-slate-600">Loading interactive map…</p>,
});

export default function Home() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
        <header className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">FEC 2026 · River flooding</p>
          <h1 className="text-3xl font-bold tracking-tight">{geography.name} Flood Assessment</h1>
          <p className="text-sm text-slate-600 sm:text-base">Define the geographical area for a simulated flood risk and emergency response assessment.</p>
        </header>
        <RegionSelector />
      </div>
    </main>
  );
}
