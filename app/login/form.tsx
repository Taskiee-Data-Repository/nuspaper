'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { signIn, signInGoogle } from '@/app/actions';

const Mark = ({ d }: { d: string }) => <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
export function LoginForm({ google }: { google: boolean }) {
  const [state, action, busy] = useActionState(signIn, { message: '' });
  const [seen, setSeen] = useState(false);
  const [caps, setCaps] = useState(false);
  const pass = useRef<HTMLInputElement>(null);
  // After a wrong password only that box needs another try.
  useEffect(() => { if (state.message) pass.current?.focus(); }, [state]);
  return (<>
    <form action={action} className="stack signin">
      <label className="stacked"><span className="label"><Mark d="M3 5h18v14H3zM3 6l9 7 9-7" />Email</span><input key={state.email} className="field" type="email" name="email" placeholder="Enter your email" autoComplete="email" inputMode="email" defaultValue={state.email} required /></label>
      <div className="stacked"><label className="label" htmlFor="password"><Mark d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4" />Password</label>
        <div className="secret"><input ref={pass} id="password" className="field" type={seen ? 'text' : 'password'} name="password" placeholder="Enter your password" autoComplete="current-password" aria-describedby="login-says" required onKeyUp={(e) => setCaps(e.getModifierState?.('CapsLock') ?? false)} onBlur={() => setCaps(false)} /><button type="button" aria-pressed={seen} onClick={() => { setSeen(!seen); pass.current?.focus(); }}>{seen ? 'Hide' : 'Show'}<span className="sr"> password</span></button></div>
      </div>
      <div id="login-says" aria-live="polite">{state.message && !busy ? <p className="error" role="alert">{state.message}</p> : caps ? <p className="quiet">Caps Lock is on</p> : null}</div>
      <button type="submit" className="btn solid full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
    {google && <form action={signInGoogle} className="stack other-way"><p><span>or</span></p><button className="btn full">Continue with Google</button></form>}
  </>);
}
