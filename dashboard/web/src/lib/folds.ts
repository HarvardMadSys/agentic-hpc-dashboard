/* Which panels are folded (components/Panel.tsx).
 *
 * A panel starts as its tab sets it -- the detail behind another figure on the
 * tab starts folded (`fold`) -- until the reader folds or unfolds it by its
 * title; from then on it keeps their choice, in this browser (`localStorage`,
 * a per-viewer convenience as the rail's fold is). Storage that is absent or
 * refuses, as in a private window, just leaves every panel as it starts. A
 * choice that is the panel's start again is let go, so a panel whose start
 * the page later changes follows it.
 *
 * Going to a panel -- "go to", a "see →", a citation, a link that lands on it
 * -- opens it for as long as the page is open, and keeps nothing: following a
 * link does not unfold a panel for good.
 *
 * A panel's id can be made of a service's string (a risk section's title), so
 * the choices are a table with no prototype, read with own() (lib/lookup.ts).
 */
import { useSyncExternalStore } from 'react';
import { own, table } from './lookup';

const KEY = 'rc.folds';

/** panel id -> folded, for the panels the reader folded or unfolded */
type Choices = Readonly<Record<string, boolean>>;

function load(): Choices {
  const t: Record<string, boolean> = table({});
  try {
    // no window: the page drawn for a check (mock/ssr.mjs), every panel as it starts
    if (typeof window === 'undefined') return t;
    const o: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
    if (o && typeof o === 'object' && !Array.isArray(o)) {
      for (const [k, v] of Object.entries(o)) if (typeof v === 'boolean') t[k] = v;
    }
  } catch {
    /* absent, refused or hand-edited: every panel as it starts */
  }
  return t;
}

let choices: Choices | null = null;
const chosen = (): Choices => (choices ??= load());
/** opened by going to them, until the page is left */
const opened = new Set<string>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

/** Whether panel `id` is folded: open while going to it opened it, else the
 *  reader's choice, else as it starts (`start`). */
export function isFolded(id: string, start: boolean): boolean {
  return !opened.has(id) && (own(chosen(), id) ?? start);
}

/** Whether panel `id` is folded, drawn again when it changes. */
export function useFolded(id: string, start: boolean): boolean {
  return useSyncExternalStore(subscribe, () => isFolded(id, start), () => start);
}

/** The reader folds or unfolds panel `id` by its title: kept in this browser,
 *  unless that is how the panel starts. */
export function setFolded(id: string, folded: boolean, start: boolean) {
  opened.delete(id);
  const next: Record<string, boolean> = table({ ...chosen() });
  if (folded === start) delete next[id];
  else next[id] = folded;
  choices = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* not kept: the panel starts as its tab sets it next time */
  }
  emit();
}

/** Going to panel `id` opens it, for as long as the page is open; nothing is kept. */
export function openPanel(id: string) {
  if (!id || opened.has(id)) return;
  opened.add(id);
  emit();
}

/** The folded panel an element is in, if any: a row a citation names may be
 *  hidden only by the panel it is in. */
export const foldedPanelOf = (el: Element | null): HTMLElement | null =>
  el?.closest<HTMLElement>('section.panel.folded') ?? null;
