import { useEffect, useRef, useState, type RefObject } from 'react';

/** Less than this is a bar of the browser coming or going, not a keyboard. */
const KEYBOARD_MIN = 140;

/**
 * Keeps a screen inside the part of the phone the keyboard leaves free. A phone lays its keyboard over the page and slides the page up to show the line
 * that is being typed, which takes the bar at the top (Cancel, Send) off the screen and leaves the end of a long text behind the keyboard. While the
 * keyboard is up the screen is exactly as big as what can be seen. Nothing changes where there is no such keyboard, or while the page is zoomed in.
 * `after` runs when the size has changed (to bring the cursor back into view). Gives back whether the keyboard is up.
 */
export function useKeyboardRoom(ref: RefObject<HTMLElement | null>, after: () => void): boolean {
  const [up, setUp] = useState(false);
  const afterRef = useRef(after);
  afterRef.current = after;
  useEffect(() => {
    const vv = window.visualViewport, el = ref.current, box = el?.offsetParent;
    if (!vv || !el || !box) return;
    let last = '';
    const fit = () => {
      const r = box.getBoundingClientRect();
      const on = Math.abs(vv.scale - 1) < 0.05 && r.height - vv.height > KEYBOARD_MIN;
      const top = Math.max(0, Math.round(vv.offsetTop - r.top)), height = Math.round(Math.min(r.bottom, vv.offsetTop + vv.height) - r.top - top);
      const now = on && height > 0 ? `${top}|${height}` : '';
      if (now === last) return;
      const resized = now.split('|')[1] !== last.split('|')[1];
      last = now;
      el.style.top = now ? `${top}px` : ''; el.style.height = now ? `${height}px` : ''; el.style.bottom = now ? 'auto' : '';
      setUp(!!now);
      if (now && resized) requestAnimationFrame(() => afterRef.current());
    };
    fit();
    vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); el.style.top = el.style.height = el.style.bottom = ''; };
  }, [ref]);
  return up;
}
