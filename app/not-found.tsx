import Link from 'next/link';
export default function NotFound() {
  return <main className="page"><div className="empty"><h1 className="title">Story not found</h1><p>Unsaved stories are cleared after 90 days.</p><Link className="btn solid" href="/">Back to news</Link></div></main>;
}
