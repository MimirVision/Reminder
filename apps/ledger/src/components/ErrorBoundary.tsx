// If a screen fails while drawing itself, it shows what happened and a way on, instead of a blank app. Around each
// page (cleared when you go to another one) and around the whole app. Nothing is lost: data is in the database.
import { Component, type ReactNode } from 'react';
import { AlertTriangle, Copy, Home, RotateCcw } from 'lucide-react';
import { Button } from '../ui/button';

interface Props { children: ReactNode; resetKey?: string; onHome?: () => void }
interface State { error: Error | null; copied: boolean }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, copied: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null, copied: false });
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    console.error('Ledger screen failed', error, info.componentStack);
  }

  render() {
    const { error, copied } = this.state;
    if (!error) return this.props.children;
    const details = `${error.name}: ${error.message}\n${error.stack ?? ''}\n${__BUILD__}\n${location.href}`;
    return (
      <main id="main" className="mx-auto flex max-w-md flex-1 flex-col justify-center px-6 py-16 text-center"><div role="alert" className="flex flex-col items-center">
        <span className="flex size-12 items-center justify-center rounded-xl border border-line bg-surface text-danger shadow-soft"><AlertTriangle className="size-5" strokeWidth={1.8} /></span>
        <h1 className="mt-5 text-heading font-semibold">This screen hit a problem</h1>
        <p className="mt-1.5 text-body text-pretty text-ink-2">Your data is safe. Reloading usually fixes it; if it keeps happening, copy the details and send them on.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={() => location.reload()}><RotateCcw /> Reload</Button>
          {this.props.onHome && <Button onClick={() => { this.setState({ error: null }); this.props.onHome!(); }}><Home /> Go to Home</Button>}
          <Button variant="ghost" onClick={() => void navigator.clipboard?.writeText(details).then(() => this.setState({ copied: true }), () => {})}><Copy /> {copied ? 'Copied' : 'Copy details'}</Button>
        </div>
        <p className="code mt-5 max-w-full truncate text-caption text-ink-3">{error.message}</p>
      </div></main>
    );
  }
}
