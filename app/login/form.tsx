'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { signIn } from '@/app/actions';

export function LoginForm() {
  const [state, action, busy] = useActionState(signIn, { message: '' });
  const [seen, setSeen] = useState(false);
  const [caps, setCaps] = useState(false);
  const pass = useRef<HTMLInputElement>(null);
  // After a wrong password only that box needs another try.
  useEffect(() => { if (state.message) pass.current?.focus(); }, [state]);
  return (
    <form action={action} className="stack signin">
      <label className="stacked">Email<input key={state.email} className="field" type="email" name="email" autoComplete="email" inputMode="email" defaultValue={state.email} required /></label>
      <div className="stacked"><label htmlFor="password">Password</label>
        <div className="secret"><input ref={pass} id="password" className="field" type={seen ? 'text' : 'password'} name="password" autoComplete="current-password" aria-describedby="login-says" required onKeyUp={(e) => setCaps(e.getModifierState?.('CapsLock') ?? false)} onBlur={() => setCaps(false)} /><button type="button" aria-pressed={seen} onClick={() => { setSeen(!seen); pass.current?.focus(); }}>{seen ? 'Hide' : 'Show'}<span className="sr"> password</span></button></div>
      </div>
      <div id="login-says" aria-live="polite">{state.message && !busy ? <p className="error" role="alert">{state.message}</p> : caps ? <p className="quiet">Caps Lock is on</p> : null}</div>
      <button type="submit" className="btn solid full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  );
}
