/**
 * G5: answer keys. Three hand-authored cases, each with the transcript it was
 * mapped from and a key written by hand: every argument's premises,
 * conclusion, kind of reasoning, verdict, form or fallacy and label, every
 * attack, and the standing of every derived claim. The evaluators must agree
 * with the key. Transcript extraction (G6) is scored against these files.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadFixture } from '../src/adapters/local-fixture-store.mjs';
import { buildArgumentMap } from '../src/services/argument-map.mjs';
import { compose } from '../src/services/compose.mjs';
import { fixture } from './helpers.mjs';

const CASES = ['bridge-debate', 'reading-programme', 'mind-body'];
const short = (id) => id.split(':')[1];

async function load(name) {
  const { store, commits } = await loadFixture(fixture(name));
  const head = commits.at(-1).id;
  const snapshot = store.getSnapshot(head);
  const evaluation = store.evaluate(head).result;
  const key = JSON.parse(readFileSync(join(fixture(name), 'answer-key.json'), 'utf8'));
  const transcript = readFileSync(join(fixture(name), 'source', 'transcript.txt'), 'utf8');
  return { snapshot, evaluation, key, transcript, map: buildArgumentMap({ snapshot, evaluation }) };
}

for (const name of CASES) {
  test(`KEY-001 ${name}: every argument has the premises, conclusion, kind of reasoning, verdict, form or fallacy and label the key gives`, async () => {
    const { map, snapshot, key } = await load(name);
    const inferences = map.nodes.filter((n) => n.kind === 'inference');
    assert.deepEqual(inferences.map((n) => short(n.id)).sort(), Object.keys(key.arguments).sort());
    for (const n of inferences) {
      const k = key.arguments[short(n.id)];
      const u = snapshot.units[n.id];
      const got = {
        premises: u.premiseRefs.map(short), conclusion: short(u.conclusionRef), reasoning: n.reasoning, verdict: n.verdict ?? null, form: n.form ?? null,
        fallacy: n.fallacies.find((f) => f.source === 'detected')?.code ?? null, label: n.label
      };
      assert.deepEqual(got, k, n.id);
      const annotated = n.fallacies.filter((f) => f.source === 'annotated').map((f) => f.code);
      assert.deepEqual(annotated, key.annotatedFallacies?.[short(n.id)] ?? [], `${n.id} annotated fallacies`);
    }
  });

  test(`KEY-002 ${name}: the attacks, the standing of every derived claim, the thesis and the terms match the key`, async () => {
    const { map, key } = await load(name);
    const attacks = map.edges.filter((e) => e.role === 'attacks').map((e) => [short(e.from), e.operator, short(e.to)]);
    const sort = (list) => list.map((x) => x.join(' ')).sort();
    assert.deepEqual(sort(attacks), sort(key.attacks));
    const derived = Object.fromEntries(map.nodes.filter((n) => n.kind === 'claim' && n.basis === 'derived').map((n) => [short(n.id), n.standing]));
    assert.deepEqual(derived, key.derived);
    assert.deepEqual(map.summary.thesis ? { claim: short(map.summary.thesis), standing: map.summary.thesisStanding } : null, key.thesis);
    assert.deepEqual(map.nodes.filter((n) => n.kind === 'term').map((n) => short(n.id)).sort(), [...key.terms].sort());
    for (const t of map.nodes.filter((n) => n.kind === 'term')) assert.ok(t.definition, `${t.id} is defined`);
  });

  test(`KEY-003 ${name}: every claim is a sentence of the transcript, said by the speaker of its side`, async () => {
    const { snapshot, key, transcript } = await load(name);
    const turns = transcript.split(/\n\s*\n/).map((p) => { const m = /^([A-Z][A-Z ]+):\s*([\s\S]*)$/.exec(p.trim()); return { speaker: m[1], text: m[2].toLowerCase() }; });
    assert.deepEqual([...new Set(turns.map((t) => t.speaker))].sort(), Object.keys(key.speakers).sort());
    const claims = Object.values(snapshot.units).filter((u) => u.kind === 'claim');
    assert.ok(claims.length > 0);
    for (const c of claims) {
      const said = turns.filter((t) => t.text.includes(c.text.toLowerCase().replace(/\.$/, '')));
      assert.ok(said.length > 0, `${c.id} "${c.text}" is in the transcript`);
      const party = short(c.positionRef ?? '');
      assert.ok(said.some((t) => key.speakers[t.speaker] === party), `${c.id} is said by the ${party} speaker`);
    }
  });

  test(`KEY-004 ${name}: the stored commit is what the case text compiles to, with no red parse or schema marks`, async () => {
    const text = readFileSync(join(fixture(name), 'source', 'case.truth'), 'utf8');
    const r = compose(text);
    assert.equal(r.ok, true);
    assert.deepEqual(r.diagnostics.filter((d) => d.code === 'PARSE' || d.code === 'INVALID'), []);
    const { map } = await load(name);
    const strip = (m) => m.nodes.map((n) => [n.id, n.kind, n.label ?? n.title, n.state]);
    assert.deepEqual(strip(r.map), strip(map));
  });
}

test('KEY-005 the keys cover what they are meant to: each deductive verdict, each inductive strength, a named fallacy of each kind, a defeat by attack and a standoff', async () => {
  const all = (await Promise.all(CASES.map(load))).flatMap((c) => Object.values(c.key.arguments));
  const has = (f) => assert.ok(all.some(f), f.toString());
  has((a) => a.reasoning === 'deductive' && a.verdict === 'valid' && a.label === 'stands');
  has((a) => a.reasoning === 'deductive' && a.verdict === 'valid' && a.label === 'defeated');
  has((a) => a.reasoning === 'deductive' && a.verdict === 'invalid' && a.fallacy === 'affirming_the_consequent');
  has((a) => a.form === 'AAA-1 Barbara');
  for (const s of ['strong', 'moderate', 'weak']) has((a) => a.reasoning === 'inductive' && a.verdict === s);
  has((a) => a.fallacy === 'hasty_generalization');
  has((a) => a.reasoning === 'unclassified' && a.label === 'defeated');
  has((a) => a.label === 'contested');
});
