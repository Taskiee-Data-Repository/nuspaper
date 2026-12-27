import Link from 'next/link';
import { longDate } from '@/lib/format';
import { googleOn } from '@/lib/google';
import { missingEnv } from '@/lib/supabase';
import { PageArt, Wave } from './art';
import { LoginForm } from './form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign in' };
const GOOD: [string, string][] = [['M4 5h16v14H4zM7 9h5v4H7zM15 9h2M15 13h2M7 16h10', 'Complete stories from your own papers'], ['M13 3 5 14h6l-1 7 8-11h-6z', 'Five to finish every day'], ['M6 3h12v18l-6-4-6 4z', 'Save, highlight and read offline']];
export default async function Login({ searchParams }: { searchParams: Promise<{ denied?: string; update?: string; google?: string }> }) {
  const missing = missingEnv();
  const { denied, update, google } = await searchParams;
  const withGoogle = !missing.length && !update && (await googleOn());
  return (
    <main className="login">
      <Wave />
      <div className="login-art">
        <p className="tagline">Your newspapers,<br />one <em>complete<svg viewBox="0 0 200 18" preserveAspectRatio="none" aria-hidden="true"><path d="M3 12 C 50 18, 90 2, 197 5" /></svg></em> story at a time.</p>
        <PageArt />
        <ul>{GOOD.map(([d, t]) => <li key={t}><svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>{t}</li>)}</ul>
      </div>
      <div className="login-side">
        <div className="login-name"><p>{longDate()}</p><h1>Nuspaper</h1></div>
        {missing.length ? <div className="note-box"><strong>Setup is not finished</strong><p>Add or correct these in Vercel under Settings, Environment Variables, then redeploy: {missing.join(', ')}</p></div> : update ? <div className="note-box"><strong>One database update is needed</strong><p>In Supabase, open SQL Editor, paste the whole of supabase/03_full_articles.sql and press Run. Your saved stories and notes are kept.</p><p><Link className="btn solid small" href="/">I have run it</Link></p></div> : <>
          {denied && <p className="error" role="alert">This account is not the owner. The email must match the one used in 01_setup.sql.</p>}
          {google && <p className="error" role="alert">Google sign-in did not finish. Try again, or use your password.</p>}
          <LoginForm google={withGoogle} />
        </>}
        <p className="private"><svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM8.500 12l2.500 2.500 4.500-5" /></svg>Private. Only the owner’s account can open it.</p>
      </div>
    </main>
  );
}
