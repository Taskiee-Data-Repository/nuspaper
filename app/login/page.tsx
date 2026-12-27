import Link from 'next/link';
import { missingEnv } from '@/lib/supabase';
import { longDate } from '@/lib/format';
import { PageArt } from './art';
import { LoginForm } from './form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign in' };
export default async function Login({ searchParams }: { searchParams: Promise<{ denied?: string; update?: string }> }) {
  const missing = missingEnv();
  const { denied, update } = await searchParams;
  return (
    <main className="login">
      <div className="login-art"><PageArt /></div>
      <div className="login-side">
      <div className="login-name"><p>{longDate()}</p><h1>Nuspaper</h1><p className="serif">Your newspapers, one complete story at a time.</p></div>
      {missing.length ? <div className="note-box"><strong>Setup is not finished</strong><p>Add or correct these in Vercel under Settings, Environment Variables, then redeploy: {missing.join(', ')}</p></div> : update ? <div className="note-box"><strong>One database update is needed</strong><p>In Supabase, open SQL Editor, paste the whole of supabase/03_full_articles.sql and press Run. Your saved stories and notes are kept.</p><p><Link className="btn solid small" href="/">I have run it</Link></p></div> : <>
        {denied && <p className="error" role="alert">This account is not the owner. The email must match the one used in 01_setup.sql.</p>}
        <LoginForm />
      </>}
      <p className="quiet">Private. Only the owner’s account can open it.</p>
      </div>
    </main>
  );
}
