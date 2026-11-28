'use client';

import dynamic from 'next/dynamic';

const AssessmentWorkspace = dynamic(() => import('../components/map/AssessmentWorkspace'), {
  ssr: false,
  loading: () => <main className="p-8 text-sm text-slate-600">Loading map…</main>,
});

export default function Home() {
  return <AssessmentWorkspace />;
}
