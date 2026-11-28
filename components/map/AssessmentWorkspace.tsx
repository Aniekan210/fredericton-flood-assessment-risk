'use client';

import { useState } from 'react';
import { geography } from '../../config/geography';
import type { AssessmentSession } from '../../lib/assessment-ui/session';
import RegionSelector from './RegionSelector';
import AssessmentResults from './AssessmentResults';

export default function AssessmentWorkspace() {
  const [view, setView] = useState<'setup' | 'results'>('setup');
  const [session, setSession] = useState<AssessmentSession | null>(null);
  function show(next: 'setup' | 'results') {
    setView(next);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  function complete(next: AssessmentSession) {
    setSession(next);
    show('results');
  }
  const nav = (active: boolean) => `rounded-md px-3 py-2 text-sm font-medium ${active ? 'bg-slate-100 text-slate-950' : 'text-slate-600 hover:bg-slate-50'} disabled:opacity-40`;
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <div><h1 className="text-xl font-semibold tracking-tight">Flood assessment</h1><p className="text-sm text-slate-500">{geography.name}</p></div>
          <nav aria-label="Assessment navigation" className="flex gap-1">
            <button type="button" className={nav(view === 'setup')} aria-current={view === 'setup' ? 'page' : undefined} onClick={() => show('setup')}>Setup</button>
            <button type="button" className={nav(view === 'results')} disabled={!session} aria-current={view === 'results' ? 'page' : undefined} onClick={() => show('results')}>Results</button>
          </nav>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-5 py-5 sm:px-8">
        {/* Keep setup mounted so returning preserves the region, parameters and downloaded data. */}
        <div hidden={view !== 'setup'}><RegionSelector active={view === 'setup'} onComplete={complete} /></div>
        {view === 'results' && session && <AssessmentResults key={session.output.metadata.assessmentId} session={session} onBack={() => show('setup')} />}
      </div>
    </main>
  );
}
