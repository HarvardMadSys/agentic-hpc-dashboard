/* A self-check for folded panels (`src/components/Panel.tsx`, `src/lib/folds.ts`).
 *
 *   npm run check:folds          (node --test mock/check_folds.mjs)
 *
 * Like check_panels.mjs, it is not part of `npm run build` or `npm run typecheck`, and nothing under
 * `src/` imports it. Every panel folds by its title, and the detail behind another figure on its tab
 * starts folded; the reader's own fold or unfold is kept in their browser, and going to a panel opens
 * it. What a fold must never do is hide a missing body: a panel whose body says it is missing starts
 * open. The panels are rendered (mock/ssr.mjs) on the fixture, where the server's snapshot is each
 * panel's start, and the store is driven with a fake `localStorage`. The navigation that opens a
 * folded panel needs a browser, so its wiring is read as text.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { renderer, textOf } from './ssr.mjs';

const api = JSON.parse(readFileSync(fileURLToPath(new URL('./api.json', import.meta.url)), 'utf8'));
const FIX = api.panels.panels;
const ALL = ['agent', 'human', 'ide'];
const source = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

let ui;
before(async () => {
  ui = await renderer('folds');
});
after(() => ui?.close());

/** Each panel in some markup, by its title (or by its anchor, `by: 'id'`): whether it is folded. */
function foldsOf(html, by = 'title') {
  const out = {};
  for (const [, cls, id, title] of html.matchAll(/<section class="(panel[^"]*)" id="([^"]*)" data-title="([^"]*)"/g)) {
    out[by === 'id' ? id : title.replaceAll('&amp;', '&')] = cls.split(' ').includes('folded');
  }
  return out;
}
const panel = (props) => ui.render('components/Panel.tsx', 'Panel', { title: 'A panel', ...props });
const ok = { _feed: 'ebpfm', _status: 'ok', _present: true, _paths: [], _notice: null };

test('a panel folds by its title, and folded its body is drawn but not shown', async () => {
  const open = await panel({ children: 'the body' });
  assert.match(open, /<section class="panel" id="sec-a-panel" data-title="A panel">/);
  assert.match(open, /<h3><button type="button" class="ptitle" aria-expanded="true">A panel<\/button><\/h3>/);
  const folded = await panel({ fold: true, p: ok, children: 'the body' });
  assert.match(folded, /<section class="panel folded" id="sec-a-panel"/);
  assert.match(folded, /aria-expanded="false"/);
  // still drawn, so it keeps its state and a check reads it; styles.css keeps it from showing
  assert.match(textOf(folded), /the body/);
  const css = source('styles.css');
  assert.match(css, /\.panel\.folded > :not\(header\),\n\.panel\.folded > header \.wrapctl > :not\(\.pill\) \{\s*display: none;\s*\}/,
    'folded, a panel is its title and its status pills');
});

test('a panel that starts folded starts open when its body says it is missing, and stays folded while waited for', async () => {
  const { absent } = await ui.load('lib/panels.ts');
  const cases = [
    ['not returned', absent('ebpfm'), false, /not returned/],
    ['no data from its feed', { ...ok, _present: false, _paths: ['/var/log/ebpfm'] }, false, /no data from \/var\/log\/ebpfm/],
    ['not reduced', { ...ok, _error: 'division by zero' }, false, /not reduced/],
    // the first answer has not landed: no flicker open and shut as it does
    ['waited for', { ...absent('ebpfm', 'waiting for the dashboard service…'), _waiting: true }, true, /waiting for the dashboard service/],
    ['reduced', ok, true, /the body/],
  ];
  for (const [what, p, folded, says] of cases) {
    const html = await panel({ fold: true, p, children: 'the body' });
    assert.equal(foldsOf(html)['A panel'], folded, what);
    assert.match(textOf(html), says, what);
  }
});

test('a panel opened and closed by what the reader picks does not fold by its title', async () => {
  const html = await panel({ foldable: false, fold: true, p: ok, children: 'the body' });
  assert.match(html, /<section class="panel" id="sec-a-panel" data-title="A panel"><header><div><h3>A panel<\/h3>/);
  for (const f of ['tabs/TrajectoryInspector.tsx', 'tabs/UsersTab.tsx']) {
    const s = source(f);
    const panels = [...s.matchAll(/<Panel\b[\s\S]*?>/g)].map(([m]) => m);
    assert.ok(panels.length, f);
    // the inspector, and a portrait with every part of it
    for (const m of panels.filter((m) => /id="(sec-session-inspector|portrait[a-z-]*)"/.test(m))) {
      assert.match(m, /foldable=\{false\}/, `${f}: ${m.match(/id="([^"]+)"/)[1]}`);
    }
  }
});

test("the reader's fold is kept, one that is the panel's start again is let go, and going to a panel keeps nothing", async () => {
  const kept = new Map([['rc.folds', JSON.stringify({ a: false, x: 'junk' })]]);
  globalThis.window = {
    localStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, String(v)) },
  };
  try {
    const F = await ui.load('lib/folds.ts');
    const stored = () => JSON.parse(kept.get('rc.folds'));
    assert.equal(F.isFolded('a', true), false, 'a kept unfold of a panel that starts folded');
    assert.equal(F.isFolded('x', true), true, 'a hand-edited value is not a choice');
    // no prototype: a panel's id can be a service's string (lib/lookup.ts)
    assert.equal(F.isFolded('constructor', false), false);
    assert.equal(F.isFolded('toString', true), true);
    F.setFolded('b', true, false);
    assert.equal(F.isFolded('b', false), true);
    assert.deepEqual(stored(), { a: false, b: true });
    F.setFolded('b', false, false);
    assert.deepEqual(stored(), { a: false }, 'its start again: let go');
    // going there opens it for the page, and keeps nothing
    F.openPanel('c');
    assert.equal(F.isFolded('c', true), false);
    assert.deepEqual(stored(), { a: false });
    // and the reader's own fold of it, after, is theirs
    F.setFolded('c', true, true);
    assert.equal(F.isFolded('c', true), true);
    assert.deepEqual(stored(), { a: false });
  } finally {
    delete globalThis.window;
  }
});

test('on the Security tab the checks start open and the panels behind them folded', async () => {
  const f = foldsOf(await ui.render('tabs/SecurityTab.tsx', 'SecurityTab', { P: FIX, cls: ALL }));
  assert.deepEqual(f, {
    'Security checks': false,
    'Tool calls — did they run sandboxed?': true,
    'Sandboxed — per process and per session': true,
    'Approval at launch — an independent axis': true,
    'Sandbox wrapper calls, by outcome': true,
    'Writes outside the start folder': true,
  });
  // the line that said no check is a score is the pill's tip now
  const checks = await ui.render('tabs/SecurityTab.tsx', 'SecurityChecks', { P: FIX, cls: ALL });
  assert.match(checks, /data-tip="[^"]*no check is a score, and none is weighed against another"/);
  // a check's "see →" goes to its panel, as Needs attention's does, and going there opens it (below)
  assert.match(source('tabs/SecurityTab.tsx'), /onClick=\{\(\) => go\(c\.to!\)\}/);
  assert.match(source('tabs/Attention.tsx'), /onClick=\{\(\) => go\(f\.to\)\}/);
});

test('on Resources the nodes and the window start open, and the series and bytes behind them folded', async () => {
  // by anchor: two of the titles name the window
  const f = foldsOf(await ui.render('tabs/ResourcesTab.tsx', 'ResourcesTab', { P: FIX, cls: ALL, part: 'main' }), 'id');
  for (const id of ['sec-node-health', 'sec-over-the-window', 'sec-node-response', 'sec-worst-individual-processes']) {
    assert.equal(f[id], false, id);
  }
  for (const id of ['sec-more-over-time', 'sec-reads-by-tool', 'sec-i-o-by-user']) assert.equal(f[id], true, id);
  // the fixture's I/O panel came without its endpoint list: the panel says so, open
  assert.equal(f['sec-network-bytes'], false, 'a body that says it is missing is not folded away');
});

test('on the Agents tab the tool mix starts open, and the tools one by one and their failures folded', async () => {
  const f = foldsOf(await ui.render('tabs/AgentsTab.tsx', 'AgentsTab', { P: FIX, cls: ALL }));
  assert.equal(f['Agents and their subagents'], false);
  assert.equal(f['Tool mix'], false);
  assert.equal(f['Top tools'], true);
  assert.equal(f['Commands that failed'], true);
});

test('on HPC the rules and the sessions start open, each class’s measures and the refusals folded', async () => {
  const slurm = {
    _feed: 'ebpfm', _status: 'ok', _present: true, _paths: [], _notice: null,
    by_class: {}, sessions: [], sessions_total: 0, sessions_busiest: 0, rejections: [],
    abnormal: { rules: [], sessions: 0, served: 0 }, series: { bin_s: 600, t: [], by_class: {} },
  };
  const html = await ui.render('tabs/SlurmTab.tsx', 'SlurmTab', { P: { ...FIX, slurm }, live: null, cls: ALL });
  assert.deepEqual(foldsOf(html), {
    'Abnormal Slurm activity': false,
    'Sessions at the scheduler': false,
    'How each class uses the scheduler': true,
    'Submissions the scheduler refused': true,
    'Latest submissions': false,
  });
  // on develop, a line between the panels sent the reader to Resources for the two series; the
  // plates' tips say where they are, on the tab named for the site's hosts
  assert.doesNotMatch(html, /class="intro"/);
  assert.match(html, /data-tip="squeue, sacct, scontrol, sinfo, … calls for every job submitted; over time, under More over time on Login nodes"/);
  assert.match(html, /data-tip="submissions that came back with a job id; over time, under More over time on Login nodes"/);
});

test('a panel with no envelope opens itself where its own request failed: Feeds’ Startup read and Configuration', async () => {
  const ok = (data) => ({ data, error: null, loading: false, reload() {} });
  const feeds = (backfill) => ok({ ...api.feeds, ebpf: { ...(api.feeds.ebpf ?? {}), backfill } });
  // the collectors' poll asks whether the page is shown as it is first drawn (api/hooks.ts useVisible)
  const draw = async (f, config) => {
    globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
    try {
      return await ui.render('tabs/FeedsTab.tsx', 'FeedsTab', { feeds: f, config, builtAt: null });
    } finally {
      delete globalThis.document;
    }
  };
  // both answered: both folded, about the service and not the data
  const fine = await draw(feeds({ state: 'done', records: 10, bytes: 1, retained_from: '2026-11-20' }), ok(api.config));
  assert.equal(foldsOf(fine)['Startup read'], true);
  assert.equal(foldsOf(fine)['Configuration'], true);
  // on develop, a failed /api/config was said only inside the folded panel
  const noConfig = await draw(feeds(null), { data: null, error: 'HTTP 502 from /api/config', loading: false, reload() {} });
  assert.equal(foldsOf(noConfig)['Configuration'], false);
  assert.match(textOf(noConfig), /HTTP 502 from \/api\/config/);
  // a read back that failed is said open, as a body that is missing is
  const failed = await draw(feeds({ state: 'error', error: 'a day-file vanished' }), ok(api.config));
  assert.equal(foldsOf(failed)['Startup read'], false);
  assert.match(textOf(failed), /failed: a day-file vanished/);
});

test('going to a folded panel opens it: "go to", a landing, a "see →"', () => {
  // "go to" and a landing -- `?tab=overview`, a Summary card's link (App.tsx) -- scroll through useSections().go
  // opened first, and gone to once drawn open: scrolled at once, a folded panel at a tab's foot
  // stopped where the folded page ended, its body below the screen
  assert.match(source('components/SectionNav.tsx'),
    /if \(!el\.matches\('section\.panel\.folded'\)\) return to\(\);\s*openPanel\(id\);\s*requestAnimationFrame\(\(\) => requestAnimationFrame\(to\)\);/);
  assert.match(source('App.tsx'), /if \(el\) goSec\(land\.sec, 'auto'\);/);
  const cites = source('lib/cites.ts');
  // a row hidden only by its folded panel is a target, and that panel opens before it is lit
  assert.match(cites, /const reachable = \(e: HTMLElement\) => e\.offsetParent !== null \|\| foldedPanelOf\(e\) != null;/);
  assert.match(cites, /\(r\) => !r\.closest\('thead'\) && reachable\(r\)/);
  assert.match(cites, /const folded = foldedPanelOf\(row\) \?\? \(panel\?\.matches\('section\.panel\.folded'\) \? panel : null\);\s*if \(folded\) \{\s*openPanel\(folded\.id\);/);
});
