'use client';
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <main className="page"><div className="empty"><h1 className="title">This page could not load</h1><p>The database may be paused or unreachable. Free Supabase projects pause after a week without use, and can be resumed from the Supabase dashboard.</p><button className="btn solid" onClick={reset}>Try again</button></div></main>;
}
