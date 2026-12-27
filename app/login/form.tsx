'use client';
import { useActionState } from 'react';
import { signIn } from '@/app/actions';

export function LoginForm() {
  const [state, action, busy] = useActionState(signIn, { message: '' });
  return (
    <form action={action} className="stack">
      <label className="stacked">Email<input className="field" type="email" name="email" autoComplete="email" required /></label>
      <label className="stacked">Password<input className="field" type="password" name="password" autoComplete="current-password" required /></label>
      {state.message && <p className="error" role="alert">{state.message}</p>}
      <button className="btn solid full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  );
}
