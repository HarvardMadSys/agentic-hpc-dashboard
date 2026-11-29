/* Panel chrome, and the different kinds of nothing.
 *
 * Rule: zero is not missing.
 *   `_present === false`  -> <EmptyState>: the frame, the title, the feed name,
 *                           and one line naming `_paths` verbatim.
 *   present, but no rows  -> <NoRows>: the word `none`, which looks NOTHING like
 *                           the empty state, because it is a different fact.
 *   no envelope at all    -> <NotReturned>: the backend did not return the panel.
 *                           It says so, names the feed, and blames nothing.
 *   `_error`              -> <NotReduced>: the service could not reduce the
 *                           panel. Its body is empty, which is not `none` and
 *                           not a 0: it says so, with what the reducer said.
 *
 * Rule: data only. A panel carries a title, the feed that fills it, and the
 * chart or table: no method notes. The service's `notes`, `basis` and
 * `*_basis` texts are not served to the page; Ask LLM reads them.
 *
 * Every panel folds by its title, to the title and its status pills, and the
 * detail behind another figure on its tab starts folded (`fold`). Folded, its
 * body is still drawn, only not shown -- as a closed <More> is -- so it keeps
 * its state, and opens as it was (lib/folds.ts).
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { FeedStatus, PanelEnvelope, WindowStatus } from '../api/types';
import { setFolded, useFolded } from '../lib/folds';
import { AskBox, canAsk, useAskScope } from './Ask';
import type { AskRef } from './Ask';
import { Boundary } from './Boundary';

export function StatusPill({
  status,
  text,
  beat,
  tip,
  focusable = false,
}: {
  /** a feed's status, `live`, or `degraded`: a collector's verdict (FeedsTab) */
  status: FeedStatus | 'degraded' | 'live';
  text?: string;
  beat?: boolean;
  tip?: string;
  /** Its tip holds facts the page shows nowhere beside it (the head's pill):
   *  a tab stop, so the tip shows on keyboard focus, and the tip's words are
   *  read to a screen reader, which the tip layer is hidden from. */
  focusable?: boolean;
}) {
  const cls = status === 'live' ? (beat ? '' : 'ok') : status;
  return (
    <span className={`pill ${cls}`} data-tip={tip} tabIndex={focusable ? 0 : undefined}>
      <i className="ld" />
      {text ?? status}
      {focusable && tip ? <span className="vh">{`: ${tip}`}</span> : null}
    </span>
  );
}

export function EmptyState({
  title,
  feed,
  paths,
  status,
  notice,
}: {
  title?: string;
  feed: string;
  paths: string[];
  status?: FeedStatus;
  notice?: string | null;
}) {
  const shown = paths && paths.length ? paths : null;
  return (
    <div className="nofeed">
      <div className="hd">
        {status && <StatusPill status={status} />}
        <span>
          {title ? title + ' · ' : ''}feed <b>{feed || 'unknown'}</b>
        </span>
      </div>
      <p className="paths">
        {shown ? (
          shown.map((p) => <span key={p}>no data from {p}</span>)
        ) : (
          <span>{'no data — the feed reported no configured path'}</span>
        )}
      </p>
      {notice && <p className="paths">{notice}</p>}
    </div>
  );
}

/** The service sent nothing for this panel: an answer without it (a service
 *  older than the page), or a request that failed. That is a fact about the
 *  response, not the feed, so it names the feed the panel reads and says
 *  nothing of that feed's health or paths, which are the Feeds tab's: "the
 *  feed reported no configured path" here would be a diagnosis nobody made.
 *  The dashed frame of the missing family, one line high. */
export function NotReturned({ feed, notice }: { feed: string; notice?: string | null }) {
  return (
    <div className="notreturned">
      <span className="pill">not returned</span>
      <span>
        {notice || 'the backend did not return this panel'}
        {feed && (
          <>
            {/* a no-break space before the dot: a wrapped line never opens with it */}
            {'\u00a0· '}
            <span className="feed">
              feed{'\u00a0'}
              <b>{feed}</b>
            </span>
          </>
        )}
      </span>
    </div>
  );
}

/** The service could not reduce this panel: its reducer raised (`_error`).
 *  The feed may be fine and the window built; this panel's body is empty
 *  because the reduction failed, which must read as neither `none` nor a
 *  missing feed. The dashed frame of the missing family, with what it said. */
export function NotReduced({ error }: { error: string }) {
  return (
    <div className="notreturned notreduced">
      <span className="pill">not reduced</span>
      <span>the service could not reduce this panel: {error || 'no reason given'}</span>
    </div>
  );
}

/** Feed IS present, but the selection/window holds no rows. */
export function NoRows({ what }: { what?: string }) {
  return <div className="none">none{what ? ` · ${what}` : ''}</div>;
}

/** The feed is fine and the rows exist -- we have not finished reducing them.
 *
 * A THIRD kind of nothing, and it has to look like neither of the other two.
 * Rendering this as `none` would assert a measurement over a window that has
 * not been read yet; rendering it as an empty state would blame the feed.
 */
export function Building({ w }: { w: WindowStatus }) {
  const p = w.progress || { pct: 0, records: 0, files: 0 };
  const resuming = p.mode === 'resume';
  const merging = p.mode === 'merge';
  return (
    <div className="building">
      <div className="hd">
        <span className="pill">
          <i className="ld" />
          {w.state === 'queued' ? 'queued' : merging ? 'merging' : resuming ? 'catching up' : 'reducing'} {w.label}
        </span>
        <span className="mono">{p.pct}%</span>
      </div>
      <div className="bar">
        <i style={{ width: `${Math.max(2, Math.min(100, p.pct))}%` }} />
      </div>
      <p className="paths">
        {w.state === 'error'
          ? `rebuild failed: ${w.error}`
          : merging
            ? `combining the saved hours of the ${w.label} window`
            : resuming
            ? `reading what was written since the saved ${w.label} build — ${p.records.toLocaleString()} records across ${p.files} file(s)`
            : `reading the ${w.label} window — ${p.records.toLocaleString()} records across ${p.files} file(s)`}
      </p>
    </div>
  );
}

export interface PanelProps {
  title: string;
  /** anchor for the tab's section list; defaults to a slug of the title */
  id?: string;
  /** The envelope. Omit only for panels that are not feed-backed (e.g. config). */
  p?: PanelEnvelope | null;
  /** Feed name override when there is no envelope. */
  feed?: string;
  span?: boolean;
  live?: boolean;
  /** Present-but-empty: renders <NoRows> instead of children. */
  empty?: boolean;
  emptyWhat?: string;
  header?: ReactNode;
  /** What an "ask" about this panel reads (components/Ask.tsx): the service's
   *  panel data it is drawn from, or one session. No button without it. */
  ask?: AskRef | null;
  /** Starts folded: the detail behind another figure on its tab, a click on
   *  its title away. The reader's own fold or unfold is kept (lib/folds.ts). */
  fold?: boolean;
  /** `false` for a panel the reader opens and closes by what they pick (a
   *  session's inspector, a user's portrait): its title does not fold it, so
   *  the next pick never opens it folded. */
  foldable?: boolean;
  children?: ReactNode;
}

/** "Syscall bytes against disk bytes" -> "syscall-bytes-against-disk-bytes" */
export const slug = (s: string) =>
  'sec-' + s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function Panel({
  title,
  id,
  p,
  feed,
  span,
  live,
  empty,
  emptyWhat,
  header,
  ask,
  fold = false,
  foldable = true,
  children,
}: PanelProps) {
  const scope = useAskScope();
  const [asking, setAsking] = useState(false);
  const askable = !!ask && canAsk(scope.info);
  const feedName = p?._feed ?? feed ?? '';
  const pid = id ?? slug(title);
  // no body to show, ask about or qualify: an absent feed, or a panel the
  // service could not reduce (which reads its own state below)
  const missing = p != null && (p._present === false || p._error != null);
  // A panel that starts folded starts open when its body says the panel is
  // missing -- no data from its feed, not returned, not reduced: one line, and
  // a fact no reader should have to unfold. Still waited for, it stays folded,
  // so it does not open and close as the first answer lands.
  const start = fold && !(missing && !p?._waiting);
  const folded = useFolded(pid, start) && foldable;
  // Feed-absent outranks window-building: if the collector wrote nothing, no
  // amount of reducing will produce rows, and naming the path is the useful
  // answer. Only when the feed is fine does "still reading" become the story.
  const building = !missing && p?._window && p._window.state !== 'ready'
    ? p._window : null;
  // A FIRST build has nothing to show, so the body says so. A drift RE-build
  // still has the previous reduction, which is valid and older -- it keeps the
  // numbers and wears a pill, rather than blanking a panel that was fine.
  const blank = building != null && !building.has_payload;
  const askBtn = askable && !missing && !blank ? (
    <button
      className={`btn askbtn${asking ? ' on' : ''}`}
      aria-pressed={asking}
      onClick={() => setAsking(!asking)}
      data-tip={`ask ${scope.info?.agent ?? 'the LLM'} about ${
        Array.isArray(ask) ? 'this panel: it is sent this panel’s data and nothing else' : 'this session: it is sent this session’s process tree and nothing else'
      }`}
    >
      {Array.isArray(ask) ? 'ask' : 'ask about this session'}
    </button>
  ) : null;
  return (
    <section className={`panel${span ? ' span2' : ''}${folded ? ' folded' : ''}`} id={pid} data-title={title}>
      <header>
        <div>
          {/* No "process tracer · ok" line: which collector fed a panel, and
              whether it is healthy, is the Feeds tab's business. A panel whose
              feed is absent still says so in its body (EmptyState). */}
          <h3>
            {/* the title folds and unfolds the panel (styles.css `.panel.folded`) */}
            {foldable ? (
              <button type="button" className="ptitle" aria-expanded={!folded} onClick={() => setFolded(pid, !folded, start)}>
                {title}
              </button>
            ) : (
              title
            )}
          </h3>
        </div>
        <div className="wrapctl" style={{ gap: 6 }}>
          {/* a panel's "ask" sits at the end; a session's leads, so the
              inspector's "close" stays last */}
          {!Array.isArray(ask) && askBtn}
          {header}
          {building && !blank && (
            <span
              className="pill"
              data-tip={building.cache?.restored
                ? `${building.cache.restored} — ${building.progress.pct}% read`
                : `showing the previous ${building.label} reduction while a fresh one is built — ${building.progress.pct}% read`}
            >
              <i className="ld" />
              rebuilding {building.progress.pct}%
            </span>
          )}
          {live && !missing && <StatusPill status="live" text="live" beat />}
          {Array.isArray(ask) && askBtn}
        </div>
      </header>
      {askable && asking && !missing && !blank && (
        <AskBox
          what={ask!}
          title={title}
          threadKey={Array.isArray(ask) ? pid : `session:${ask!.session}`}
          onClose={() => setAsking(false)}
        />
      )}
      {p?._waiting ? (
        <div className="none">waiting for the dashboard service…</div>
      ) : p?._error != null ? (
        <NotReduced error={p._error} />
      ) : missing && p!._unsent ? (
        <NotReturned feed={feedName} notice={p!._notice} />
      ) : missing ? (
        <EmptyState
          feed={feedName}
          paths={p!._paths || []}
          status={p!._status}
          notice={p!._notice}
        />
      ) : blank ? (
        <Building w={building!} />
      ) : empty ? (
        <NoRows what={emptyWhat} />
      ) : (
        // a body that throws as it is drawn says so, and the rest of the tab stays;
        // new data for the panel draws it afresh
        <Boundary what="this panel" resetOn={p}>
          {children}
        </Boundary>
      )}
    </section>
  );
}

/** The table behind a chart, folded away until asked for: open, a panel's
 * tables push its chart out of line with the chart beside it. */
export function More({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="more">
      <summary>{label}</summary>
      {children}
    </details>
  );
}

export function Legend({
  items,
}: {
  /** `tip`: what an entry stands for, where its words alone do not say */
  items: { k: string; c: string; dashed?: boolean; solid?: boolean; tip?: string }[];
}) {
  if (!items.length) return null;
  return (
    <div className="legend">
      {items.map((i) => (
        <span key={i.k + i.c} data-tip={i.tip}>
          {i.dashed
            ? <i className="dash" style={{ borderTopColor: i.c }} />
            : <i className={i.solid ? 'solid' : undefined} style={{ background: i.c }} />}
          {i.k}
        </span>
      ))}
    </div>
  );
}
