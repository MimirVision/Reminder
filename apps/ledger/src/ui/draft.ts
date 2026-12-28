import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';

/**
 * A field that is saved when it is left: by moving on, or by closing the panel or the page it is on. What was typed
 * stays in it until it is stored, and if it can't be stored it is still there to try again.
 */
export function useDraft(value: string, save: (v: string) => Promise<boolean | undefined>) {
  const [draft, setDraft] = useState<string | null>(null);
  const saving = useRef<string | null>(null);
  const now = useRef({ draft, value, save });
  now.current = { draft, value, save };
  const flush = useCallback(() => {
    const { draft: typed, value: stored, save: store } = now.current;
    if (typed === null || typed === saving.current) return;
    if (typed === stored) { setDraft(null); return; }
    saving.current = typed;
    void store(typed).then((ok) => {
      saving.current = null;
      if (ok) setDraft((d) => (d === typed ? null : d));
    });
  }, []);
  useEffect(() => flush, [flush]);
  return { value: draft ?? value, onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value), onBlur: flush };
}
