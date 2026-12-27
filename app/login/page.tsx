import { missingEnv } from '@/lib/supabase';
import { LoginForm } from './form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign in' };
export default async function Login({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const missing = missingEnv();
  const { denied } = await searchParams;
  return (
    <main className="login">
      <div><h1 className="title">Newsly</h1><p className="quiet">A private newspaper for one reader</p></div>
      {missing.length ? <div className="note-box"><strong>Setup is not finished</strong><p>Add or correct these in Vercel under Settings, Environment Variables, then redeploy: {missing.join(', ')}</p></div> : <>
        {denied && <p className="error" role="alert">This account is not the owner. The email must match the one used in 01_setup.sql.</p>}
        <LoginForm />
      </>}
    </main>
  );
}
