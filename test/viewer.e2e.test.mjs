/**
 * G4: the logic flow chart. The layout and the click answers are pure and
 * always tested; the page itself is driven in a real browser when Playwright
 * is installed (skipped otherwise, e.g. in CI).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { layoutFlow, drill, trace } from '../public/flowchart.mjs';
import { buildArgumentMap, drill as drill2 } from '../src/services/argument-map.mjs';
import { loadFixture } from '../src/adapters/local-fixture-store.mjs';
import { fixture, root } from './helpers.mjs';

async function mapOf(name, ksgIds = {}) {
  const { store, commits } = await loadFixture(fixture(name));
  const id = commits.at(-1).id;
  return buildArgumentMap({ snapshot: store.getSnapshot(id), evaluation: store.evaluate(id).result, ksgIds });
}

test('VIEW-001 layout: premises sit above the inference, the inference above its conclusion, nothing overlaps, and it is deterministic', async () => {
  for (const name of ['hermione', 'forms', 'ai-risk']) {
    const map = await mapOf(name);
    const L = layoutFlow(map);
    const at = Object.fromEntries(L.nodes.map((n) => [n.id, n]));
    for (const e of map.edges.filter((x) => x.role === 'premise' || x.role === 'concludes')) {
      assert.ok(at[e.from].y + at[e.from].h <= at[e.to].y, `${name}: ${e.from} is above ${e.to}`);
    }
    for (const a of L.nodes) for (const b of L.nodes) {
      if (a.id >= b.id) continue;
      const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      assert.ok(apart, `${name}: ${a.id} overlaps ${b.id}`);
    }
    // Claims and inferences are drawn; terms are shown on click, not as boxes.
    assert.deepEqual(L.nodes.map((n) => n.id).sort(), map.nodes.filter((n) => n.kind !== 'term').map((n) => n.id).sort());
    assert.ok(L.nodes.every((n) => n.x >= 0 && n.y >= 0 && n.x + n.w <= L.width && n.y + n.h <= L.height));
    assert.deepEqual(layoutFlow(map), L);
    assert.ok(L.width <= 1400, `${name}: ${L.width}px wide; a long row wraps`);
  }
  const m = await mapOf('hermione');
  assert.equal(drill, drill2, 'one drill, shared by the map service and the component');
  assert.deepEqual(trace(m, 'claim:C3').restsOn.map((c) => c.id), ['claim:C1', 'claim:C2']);
});

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { try { chromium = createRequire('/')('playwright').chromium; } catch { chromium = null; } }
const skip = chromium ? false : 'Playwright is not installed';
const PORT = 8911;
let server; let browser; let page;

before(async () => {
  if (skip) return;
  server = spawn('node', [join(root, 'scripts', 'serve.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve) => server.stdout.once('data', resolve));
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
});
after(async () => { await browser?.close(); server?.kill(); });

const open = async (q) => { await page.goto(`http://127.0.0.1:${PORT}/flow.html?${q}`); await page.waitForSelector('.tf-node'); };
const detail = () => page.locator('.tf-detail').textContent(); // the text as written, before CSS upper-cases headings

test('VIEW-002 every claim and inference is a box; clicking an inference opens its form, verdict, fallacy and counterexample', { skip }, async () => {
  await open('case=forms');
  const map = await mapOf('forms');
  assert.equal(await page.locator('.tf-node').count(), map.nodes.filter((n) => n.kind !== 'term').length);
  assert.match(await page.locator('.tf-node[data-id="argument:A1"]').getAttribute('class'), /tf-red/);
  assert.match(await page.locator('.tf-node[data-id="argument:A2"]').getAttribute('class'), /tf-green/);
  await page.click('.tf-node[data-id="argument:A1"]');
  const d = await detail();
  assert.match(d, /deductive/i);
  assert.match(d, /invalid/i);
  assert.match(d, /Affirming the consequent/);
  assert.match(d, /Counterexample[\s\S]*it is raining[\s\S]*false[\s\S]*the ground is wet[\s\S]*true/i);
  assert.match(d, /defeated/i);
  await page.click('.tf-node[data-id="argument:A5"]');
  const i = await detail();
  assert.match(i, /inductive/i);
  assert.match(i, /moderate/i);
  assert.match(i, /Open questions/i);
});

test('VIEW-003 clicking a conclusion opens what it rests on and lights the path; a term opens its definition and every claim using it', { skip }, async () => {
  await open('case=hermione');
  await page.click('.tf-node[data-id="claim:C3"]');
  const d = await detail();
  assert.match(d, /Hermione is warm-blooded/);
  assert.match(d, /Supported by[\s\S]*AAA-1 Barbara/);
  assert.match(d, /Rests on[\s\S]*Every mammal is warm-blooded[\s\S]*Hermione is a mammal/);
  const lit = await page.locator('.tf-node.tf-path').evaluateAll((els) => els.map((e) => e.dataset.id).sort());
  assert.deepEqual(lit, ['argument:A1', 'claim:C1', 'claim:C2', 'claim:C3']);
  assert.match(await page.locator('.tf-node[data-id="claim:C5"]').getAttribute('class'), /tf-dim/);
  // Walk up by clicking a premise in the panel.
  await page.click('.tf-detail [data-go="claim:C1"]');
  assert.match(await detail(), /definition/i);
  // Open a term.
  await page.click('.tf-detail [data-go="concept:mammal"]');
  const t = await detail();
  assert.match(t, /An animal of the class Mammalia/);
  assert.match(t, /Used in/);
  const used = await page.locator('.tf-node.tf-path').evaluateAll((els) => els.map((e) => e.dataset.id).sort());
  assert.deepEqual(used, ['claim:C1', 'claim:C2', 'claim:C6']);
  // The address carries the selection, so a view can be linked.
  assert.match(page.url(), /node=concept(:|%3A)mammal/);
});

test('VIEW-004 attacks are drawn, and an inference lists its attackers, each a click away', { skip }, async () => {
  await open('case=ai-risk&node=argument:A1&view=all');
  const map = await mapOf('ai-risk');
  assert.equal(await page.locator('.tf-edge.tf-attacks').count(), map.edges.filter((e) => e.role === 'attacks').length);
  const d = await detail();
  assert.match(d, /Attacked by/);
  assert.match(d, /equivocation/i);
  await page.click('.tf-detail [data-go="argument:B11"]');
  assert.match(await detail(), /Attacks[\s\S]*A1/);
  assert.match(await page.locator('.tf-node[data-id="argument:B11"]').getAttribute('class'), /tf-selected/);
});

test('VIEW-005 the component draws any map handed to it and shows KnowShowGo ids when the map has them', { skip }, async () => {
  await open('case=hermione');
  const map = await mapOf('hermione', { 'claim:C1': '11111111-2222-3333-4444-555555555555' });
  await page.evaluate((m) => window.truthFlow.show(m, 'claim:C1'), map);
  assert.match(await detail(), /KnowShowGo[\s\S]*11111111-2222-3333-4444-555555555555/);
  assert.match(await detail(), /claim:C1/);
});

test('VIEW-006 a case typed into the box is drawn without being saved', { skip }, async () => {
  await open('case=hermione');
  await page.click('.tf-compose summary');
  await page.fill('.tf-compose textarea', 'C1 [certain, definition]: All dogs are mammals.\nC2 [certain, definition]: All cats are mammals.\nC3 [certain, derived]: All cats are dogs.\nA1 [deductive]: C1, C2 => C3\n');
  await page.click('.tf-compose button');
  await page.waitForSelector('.tf-node[data-id="argument:A1"].tf-red');
  await page.click('.tf-node[data-id="argument:A1"]');
  assert.match(await detail(), /undistributed middle/i);
});

test('VIEW-007 a large case opens on one line of reasoning: the thesis, what it rests on and what attacks it; the whole case is one click away', { skip }, async () => {
  await open('case=ai-risk');
  const map = await mapOf('ai-risk');
  const all = map.nodes.filter((n) => n.kind !== 'term').length;
  const shown = await page.locator('.tf-node').evaluateAll((els) => els.map((e) => e.dataset.id));
  assert.ok(shown.length < all, `${shown.length} of ${all} boxes`);
  const t = trace(map, map.summary.thesis);
  for (const id of [map.summary.thesis, ...t.steps.map((s) => s.inference), ...t.restsOn.map((c) => c.id)]) assert.ok(shown.includes(id), `${id} is on the thesis line`);
  assert.ok(await page.locator('.tf-edge.tf-attacks').count() > 0, 'attacks on the line are drawn');
  // Clicking inside the line keeps it; stepping to an attacker moves to the attacker's line.
  await page.click(`.tf-node[data-id="${t.steps[0].inference}"]`);
  assert.equal(await page.locator('.tf-node').count(), shown.length);
  await page.click('.tf-views [data-view="all"]');
  assert.equal(await page.locator('.tf-node').count(), all);
  assert.match(page.url(), /view=all/);
  assert.ok(await page.evaluate(() => document.querySelector('.tf-canvas').offsetWidth) <= 1400);
});
