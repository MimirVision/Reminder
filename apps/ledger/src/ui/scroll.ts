import { useEffect, useRef, useState } from 'react';

/**
 * `more`: there is more to scroll to below, so the last visible row can fade instead of being cut mid-line.
 * `alone`: it scrolls but holds nothing to press, so the keyboard must be able to reach the list itself.
 */
export function useScrollBody() {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const [alone, setAlone] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => {
      setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
      setAlone(el.scrollHeight - el.clientHeight > 4 && !el.querySelector('a[href], button, input, textarea, select, [tabindex]'));
    };
    check();
    el.addEventListener('scroll', check, { passive: true });
    // Its own size, and that of what is in it: text that grows, rows added or removed (a task done, a group folded).
    const ro = new ResizeObserver(check);
    const watch = () => {
      ro.disconnect();
      ro.observe(el);
      for (const child of el.children) ro.observe(child);
      check();
    };
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(el, { childList: true, subtree: true });
    return () => { el.removeEventListener('scroll', check); ro.disconnect(); mo.disconnect(); };
  }, []);
  return { ref, more, alone };
}
