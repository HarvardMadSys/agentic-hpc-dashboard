/* The open tab's sections, for "go to" (CommandPalette.tsx): what is on this
 * page, and a jump to it.
 *
 * Read off the page itself -- every <Panel> is a `section.panel` carrying its
 * title and an anchor -- so a tab never keeps a second list that could drift
 * from what it renders, and a panel that appears late (a window still
 * building, a section shown only with data) joins the list when it appears.
 */
import { useCallback, useEffect, useState } from 'react';
import type { RefObject } from 'react';
import { openPanel } from '../lib/folds';

interface Sec {
  id: string;
  title: string;
}

export function useSections(
  root: RefObject<HTMLElement | null>,
  key: string,
): { secs: Sec[]; go: (id: string, behavior?: ScrollBehavior) => void } {
  const [secs, setSecs] = useState<Sec[]>([]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let raf = 0;
    const read = () => {
      raf = 0;
      const next = Array.from(el.querySelectorAll<HTMLElement>('section.panel[data-title]')).map((s) => ({
        id: s.id,
        title: s.dataset.title ?? '',
      }));
      // a live frame re-renders the page several times a second; only a real
      // change in the list is a state change
      setSecs((prev) =>
        prev.length === next.length && prev.every((p, i) => p.id === next[i].id && p.title === next[i].title)
          ? prev
          : next,
      );
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    read();
    const mo = new MutationObserver(schedule);
    mo.observe(el, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [root, key]);

  /** Scroll to a section: it lands just under the sticky bar (styles.css),
   *  opened if it was folded (lib/folds.ts). A folded one opens first and is
   *  gone to once it is drawn open: folded at the foot of a tab, the page is
   *  too short to bring it up, and a scroll measured then stops where the
   *  folded page ends, its body left below the screen. */
  const go = useCallback((id: string, behavior: ScrollBehavior = 'smooth') => {
    const el = document.getElementById(id);
    if (!el) return;
    const to = () => el.scrollIntoView({ behavior, block: 'start' });
    if (!el.matches('section.panel.folded')) return to();
    openPanel(id);
    requestAnimationFrame(() => requestAnimationFrame(to));
  }, []);

  return { secs, go };
}
