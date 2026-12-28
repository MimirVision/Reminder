import { useEffect, useState } from 'react';
import { AlertCircle, Copy, Database, Loader2, RotateCcw } from 'lucide-react';
import { forgetSignIn, setDemoChoice, supabase } from '../data/config';
import { friendlyError } from '../data/repo';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Field, Input } from '../ui/field';
import { Logo } from '../ui/logo';

/** Before the workspace opens: the mark, and one card with what is needed. `foot` is the way around it, under the card. */
function Frame({ children, foot, bare }: { children: React.ReactNode; foot?: React.ReactNode; bare?: boolean }) {
  return (
    <main className="flex min-h-full items-center justify-center px-4 py-12">
      <div className="w-full max-w-[400px]">
        <div className="mb-5 flex items-center gap-3">
          <Logo size={34} />
          <span className="text-heading font-semibold">Ledger</span>
        </div>
        {bare ? children : <Card className="p-6">{children}</Card>}
        {foot && <div className="mt-5 flex flex-col items-start gap-2.5 px-1 text-small text-ink-3">{foot}</div>}
      </div>
    </main>
  );
}

const footLink = 'text-left hover:text-ink hover:underline';

/** True once `ms` have passed since the screen opened. */
export function useAfter(ms: number) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setDone(true), ms);
    return () => window.clearTimeout(t);
  }, [ms]);
  return done;
}

const signOutHere = () => { forgetSignIn(); location.reload(); };

/** While Ledger checks the saved sign-in: usually a blink. If the server doesn't answer, it says so and offers ways on. */
export function Starting() {
  const shown = useAfter(400);
  const slow = useAfter(8000);
  return (
    <Frame bare>
      <p role="status" className={`flex items-center gap-2 text-body text-ink-2 transition-opacity ${shown ? 'opacity-100' : 'opacity-0'}`}>
        <Loader2 className="size-4 animate-spin text-ink-3" aria-hidden /> Opening your workspace…
      </p>
      {slow && (
        <Card className="mt-5 p-6">
          <h1 className="text-title font-semibold">This is taking longer than usual</h1>
          <p className="mt-1.5 text-body leading-relaxed text-ink-2">Ledger is waiting for the server to confirm your sign-in. Check your connection and try again.</p>
          <p className="mt-1.5 text-small text-ink-3">If it keeps happening, sign in again. Your data stays in the database.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => location.reload()}><RotateCcw /> Try again</Button>
            <Button onClick={signOutHere}>Sign in again</Button>
          </div>
          <button className="mt-3 text-left text-small text-ink-3 hover:text-ink" onClick={() => { setDemoChoice(true); location.reload(); }}>
            Explore with fictional demo data instead
          </button>
        </Card>
      )}
    </Frame>
  );
}

export function SignIn() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null); setInfo(null);
    if (!/^\S+@\S+\.\S+$/.test(email)) { setError('Enter your email address.'); return; }
    if (password.length < (mode === 'up' ? 8 : 1)) { setError(mode === 'up' ? 'Use at least 8 characters.' : 'Enter your password.'); return; }
    setBusy(true);
    const auth = supabase().auth;
    const { data, error } = mode === 'in' ? await auth.signInWithPassword({ email, password }) : await auth.signUp({ email, password });
    setBusy(false);
    if (error) setError(/Invalid login/i.test(error.message) ? 'Email or password is incorrect.' : friendlyError(error));
    else if (mode === 'up' && !data.session) setInfo('Check your email to confirm the account, then sign in.');
  };

  return (
    <Frame foot={<>
      <button className={footLink} onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setError(null); }}>
        {mode === 'in' ? <>No account? <span className="font-medium text-accent">Create one</span></> : <>Have an account? <span className="font-medium text-accent">Sign in</span></>}
      </button>
      <button className={footLink} onClick={() => { setDemoChoice(true); location.reload(); }}>
        Explore with fictional demo data instead (stored in this browser only)
      </button>
    </>}>
      <h1 className="text-heading font-semibold">{mode === 'in' ? 'Sign in' : 'Create an account'}</h1>
      <p className="mt-1 mb-6 text-small text-pretty text-ink-3">Your accounting workspace. The same account as Home Memory works here; the data is kept separately.</p>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label="Email">{(p) => <Input {...p} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label="Password">{(p) => <Input {...p} type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        {error && <p role="alert" className="flex items-center gap-1.5 text-small text-danger"><AlertCircle className="size-3.5" />{error}</p>}
        {info && <p role="status" className="text-small text-ok">{info}</p>}
        <Button type="submit" variant="primary" loading={busy} className="mt-1 w-full">{mode === 'in' ? 'Sign in' : 'Create account'}</Button>
      </form>
    </Frame>
  );
}

/** Shown when the Supabase project is reachable but Ledger's tables have not been created yet. */
export function NotInstalled() {
  const [copied, setCopied] = useState(false);
  return (
    <Frame foot={<button className={footLink} onClick={() => void supabase().auth.signOut().then(() => location.reload())}>Sign out</button>}>
      <h1 className="flex items-center gap-2 text-heading font-semibold"><Database className="size-5 text-ink-3" /> One-time database setup</h1>
      <p className="mt-2 text-body leading-relaxed text-ink-2">
        You’re signed in, but Ledger’s tables don’t exist in this Supabase project yet. Open <strong>Supabase → SQL Editor → New query</strong>,
        paste the contents of <code className="code rounded bg-sunken px-1 [overflow-wrap:anywhere]">apps/ledger/supabase/ledger.sql</code> and press <strong>Run</strong>.
      </p>
      <p className="mt-2 text-small text-ink-3">It only creates objects named <code className="code">ledger_*</code> and never changes Home Memory or Post. It is safe to run again.</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => location.reload()}>I’ve run it, reload</Button>
        <Button onClick={() => { void navigator.clipboard?.writeText('apps/ledger/supabase/ledger.sql'); setCopied(true); }}><Copy /> {copied ? 'Copied' : 'Copy file path'}</Button>
      </div>
    </Frame>
  );
}

export function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <Frame>
      <h1 className="flex items-center gap-2 text-heading font-semibold"><AlertCircle className="size-5 text-danger" /> Couldn’t load your workspace</h1>
      <p className="mt-2 text-body text-ink-2">{message}</p>
      <p className="mt-1 text-small text-ink-3">Nothing has been changed. Your data is safe in the database.</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="primary" onClick={retry}><RotateCcw /> Try again</Button>
        <Button onClick={signOutHere}>Sign out</Button>
      </div>
    </Frame>
  );
}
