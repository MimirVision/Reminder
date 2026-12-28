import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { cn } from './cn';

interface ToastOpts { tone?: 'default' | 'error'; undo?: () => void }
interface Toast extends ToastOpts { id: number; message: string }
interface ToastApi { show(message: string, opts?: ToastOpts): void }

const Ctx = createContext<ToastApi>({ show: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const show = useCallback((message: string, opts: ToastOpts = {}) => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-2), { id, message, ...opts }]);
    window.setTimeout(() => dismiss(id), opts.tone === 'error' ? 8000 : opts.undo ? 6000 : 3500);
  }, [dismiss]);
  const api = useMemo(() => ({ show }), [show]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[100] max-md:bottom-[72px] flex flex-col items-center gap-2 px-4 lg:items-end lg:px-6 print:hidden" aria-live="polite" role="status" data-toasts>
        {toasts.map((t) => (
          <div key={t.id} className={cn(
            'pointer-events-auto flex min-h-10 max-w-md animate-toast-in items-center gap-2.5 rounded-xl py-1.5 pr-1.5 pl-3.5 text-body shadow-dialog',
            t.tone === 'error' ? 'bg-surface text-danger' : 'bg-side-active text-side-ink',
          )}>
            {t.tone === 'error' ? <AlertCircle className="size-4 shrink-0" /> : <CheckCircle2 className="size-4 shrink-0 text-[#7ddba4]" />}
            <span className="min-w-0 flex-1 py-1">{t.message}</span>
            {t.undo && (
              <button className="ml-1 h-7 shrink-0 rounded-lg bg-white/10 px-2.5 text-small font-medium transition-colors hover:bg-white/20 focus-visible:outline-white" onClick={() => { t.undo!(); dismiss(t.id); }}>
                Undo
              </button>
            )}
            <button aria-label="Dismiss" className="flex size-7 shrink-0 items-center justify-center rounded-lg opacity-60 transition-opacity hover:opacity-100 focus-visible:outline-current" onClick={() => dismiss(t.id)}>
              <X className="size-3.5" />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
