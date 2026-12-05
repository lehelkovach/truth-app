import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildArgumentMap, drill, trace } from '../src/services/argument-map.mjs';
import { loadFixture } from '../src/adapters/local-fixture-store.mjs';
import { createKsgAdapter, createFakeKsgClient } from '../src/adapters/ksg.mjs';
import { fixture } from './helpers.mjs';

async function mapOf(name, { ref = null, ksg = null } = {}) {
  const { store, commits } = await loadFixture(fixture(name), { ksg });
  const id = ref ?? commits.at(-1).id;
  return buildArgumentMap({ snapshot: store.getSnapshot(id), evaluation: store.evaluate(id).result, ksgIds: ksg ? Object.fromEntries(ksg.objectUuids) : {} });
}
const node = (map, id) => map.nodes.find((n) => n.id === id);
const edges = (map, role) => map.edges.filter((e) => e.role === role).map((e) => `${e.from}>${e.to}`);

test('MAP-001 claims, inferences and terms are nodes; premise, concludes and uses are edges', async () => {
  const m = await mapOf('hermione');
  assert.equal(node(m, 'claim:C1').kind, 'claim');
  assert.equal(node(m, 'argument:A1').kind, 'inference');
  assert.equal(node(m, 'concept:mammal').kind, 'term');
  assert.ok(edges(m, 'premise').includes('claim:C1>argument:A1'));
  assert.ok(edges(m, 'premise').includes('claim:C2>argument:A1'));
  assert.ok(edges(m, 'concludes').includes('argument:A1>claim:C3'));
  assert.ok(edges(m, 'uses').includes('claim:C1>concept:mammal'));
  // Every edge joins two nodes that exist, and ids are unique.
  const ids = new Set(m.nodes.map((n) => n.id));
  assert.equal(ids.size, m.nodes.length);
  for (const e of m.edges) assert.ok(ids.has(e.from) && ids.has(e.to), `${e.from} -> ${e.to}`);
});

test('MAP-002 an inference node carries its kind, form, verdict, fallacy and colour', async () => {
  const f = await mapOf('forms');
  const ac = node(f, 'argument:A1');
  assert.equal(ac.reasoning, 'deductive');
  assert.equal(ac.verdict, 'invalid');
  assert.equal(ac.fallacies[0].code, 'affirming_the_consequent');
  assert.equal(ac.fallacies[0].source, 'detected');
  assert.deepEqual(ac.counterexample, { 'it is raining': false, 'the ground is wet': true });
  assert.equal(ac.state, 'red');
  const mp = node(f, 'argument:A2');
  assert.equal(mp.form, 'Modus ponens');
  assert.equal(mp.verdict, 'valid');
  assert.equal(mp.state, 'green');
  const ind = node(f, 'argument:A5');
  assert.equal(ind.reasoning, 'inductive');
  assert.equal(ind.verdict, 'moderate');
  assert.equal(ind.state, 'yellow');
  assert.ok(ind.questions.length > 0);
  const s = await mapOf('syllogisms');
  assert.equal(node(s, 'argument:A1').form, 'AAA-1 Barbara');
  assert.equal(node(s, 'argument:A1').soundness, 'sound');
  assert.equal(node(s, 'argument:A2').fallacies[0].code, 'undistributed_middle');
});

test('MAP-003 a claim node says how it is held: assumption, evidence, definition or derived, and whether it stands', async () => {
  const m = await mapOf('forms');
  const c1 = node(m, 'claim:C1');
  assert.equal(c1.basis, 'assumption');
  assert.equal(c1.assumption, true);
  assert.equal(c1.label, 'If it is raining, the ground is wet.');
  assert.equal(node(m, 'claim:C5').assumption, false);
  assert.equal(node(m, 'claim:C5').thesis, true);
  assert.equal(node(m, 'claim:C5').standing, 'established');
  const h = await mapOf('hermione');
  assert.equal(node(h, 'claim:C2').basis, 'evidence');
  assert.deepEqual(node(h, 'claim:C2').sources, [], 'an evidence claim with no source shows none');
  const r = await mapOf('ai-risk');
  assert.deepEqual(node(r, 'claim:P1').sources, [{ id: 'source:bostrom2012', title: 'The Superintelligent Will', url: 'https://nickbostrom.com/superintelligentwill.pdf' }]);
});

test('MAP-004 a term node carries its definition and kind, and the claims that use it', async () => {
  const m = await mapOf('hermione');
  const t = node(m, 'concept:mammal');
  assert.equal(t.label, 'mammal');
  assert.equal(t.definition, 'An animal of the class Mammalia.');
  assert.equal(t.termKind, 'predicate');
  assert.deepEqual(drill(m, 'concept:mammal').usedBy.map((c) => c.id).sort(), ['claim:C1', 'claim:C2', 'claim:C6']);
  assert.equal(node(m, 'concept:hermione').termKind, 'entity');
});

test('MAP-005 attacks are edges between inferences, and hand-made fallacy annotations sit beside detected ones', async () => {
  const m = await mapOf('ai-risk');
  const atk = m.edges.filter((e) => e.role === 'attacks');
  assert.ok(atk.some((e) => e.from === 'argument:B1' && e.operator === 'undercut'));
  assert.ok(atk.every((e) => node(m, e.from).kind === 'inference'));
  const a1 = node(m, 'argument:A1');
  // The annotated equivocation is also detected (W001), so it is listed once, as detected, with the annotation's note.
  assert.ok(a1.fallacies.some((f) => f.code === 'equivocation' && f.source === 'detected' && f.alsoAnnotatedBy && f.note));
  assert.ok(a1.fallacies.some((f) => f.source === 'annotated'), 'other annotations sit beside it');
  assert.equal(a1.label, 'defeated');
  assert.equal(a1.state, 'red');
  assert.equal(a1.reasoning, 'unclassified');
});

test('MAP-006 drilling into a claim gives the inferences for it, each with its premises; drilling into an inference gives premises, conclusion and attackers', async () => {
  const m = await mapOf('hermione');
  const d = drill(m, 'claim:C3');
  assert.equal(d.node.id, 'claim:C3');
  assert.deepEqual(d.supportedBy.map((i) => i.id), ['argument:A1']);
  assert.deepEqual(d.supportedBy[0].premises.map((p) => p.id), ['claim:C1', 'claim:C2']);
  assert.deepEqual(d.terms.map((t) => t.id).sort(), ['concept:hermione', 'concept:warm_blooded']);
  const i = drill(m, 'argument:A1');
  assert.deepEqual(i.premises.map((p) => p.id), ['claim:C1', 'claim:C2']);
  assert.equal(i.conclusion.id, 'claim:C3');
  assert.deepEqual(i.attackers, []);
  assert.equal(drill(m, 'claim:nope'), null);
  const r = await mapOf('ai-risk');
  assert.ok(drill(r, 'argument:A1').attackers.some((a) => a.id === 'argument:B11'));
});

test('MAP-007 tracing a claim walks back to what it finally rests on, and stops on a cycle', async () => {
  const m = await mapOf('hermione');
  const t = trace(m, 'claim:C3');
  assert.deepEqual(t.restsOn.map((c) => c.id), ['claim:C1', 'claim:C2']);
  assert.deepEqual(t.restsOn.map((c) => c.basis), ['definition', 'evidence']);
  assert.deepEqual(t.steps.map((s) => s.inference), ['argument:A1']);
  const r = await mapOf('ai-risk');
  const big = trace(r, 'claim:P11');
  assert.ok(big.restsOn.length > 2);
  assert.ok(big.steps.length > 1);
  assert.ok(big.restsOn.every((c) => c.basis !== 'derived' || c.unsupported));
  // Summary: the thesis, its assumptions, and the problem steps.
  assert.equal(m.summary.thesis, 'claim:C3');
  assert.deepEqual(m.summary.problems.map((p) => p.id), ['argument:A2']);
  const f = await mapOf('forms');
  assert.deepEqual(f.summary.assumptions.map((c) => c.id), ['claim:C1', 'claim:C4']);
});

test('MAP-008 every node carries its ids: the local id always, the KnowShowGo id once the case has been pushed', async () => {
  const local = await mapOf('hermione');
  assert.deepEqual(node(local, 'claim:C1').ids, { local: 'claim:C1', ksg: null });
  const ksg = createKsgAdapter({ client: createFakeKsgClient() });
  await ksg.connect({});
  const pushed = await mapOf('hermione', { ksg });
  for (const n of pushed.nodes) assert.ok(n.ids.ksg, `${n.id} has no KnowShowGo id`);
  assert.equal(new Set(pushed.nodes.map((n) => n.ids.ksg)).size, pushed.nodes.length);
});

test('MAP-010 the composer and the bundle carry the map, and `truth map` prints the trace from the terminal', async () => {
  const { compose } = await import('../src/services/compose.mjs');
  const r = compose('C1 [certain, assumption]: If it is raining, the ground is wet.\nC2 [certain, assumption]: The ground is wet.\nC3 [certain, derived]: It is raining.\nA1 [deductive]: C1, C2 => C3\n');
  assert.equal(r.map.nodes.find((n) => n.id === 'argument:A1').state, 'red');
  const { buildBundle } = await import('../src/services/bundle.mjs');
  const { store, project } = await loadFixture(fixture('forms'));
  const bundle = buildBundle({ store, project });
  assert.ok(bundle.commits.every((c) => c.map?.schema === 'truth-argument-map'));
  const { execFileSync } = await import('node:child_process');
  const { join } = await import('node:path');
  const { root } = await import('./helpers.mjs');
  const out = execFileSync('node', [join(root, 'src', 'cli.mjs'), 'map', fixture('hermione'), 'claim:C3'], { encoding: 'utf8' });
  assert.match(out, /claim:C3/);
  assert.match(out, /argument:A1 .*AAA-1 Barbara/);
  assert.match(out, /rests on[\s\S]*claim:C1[\s\S]*claim:C2/);
});

test('MAP-009 the map is plain JSON and the same input gives the same map', async () => {
  const a = await mapOf('ai-risk');
  const b = await mapOf('ai-risk');
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
  assert.deepEqual(a, b);
});
