/**
 * G7d: debate structure. In a real exchange a speaker objects with a bare
 * claim ("that trial was too small"), the other side answers back, and either
 * may deny a fallacy charge. The map keeps these as they were said:
 *   - a stated claim attacks an argument directly, with no reconstructed
 *     argument built around it; it stands while nothing defeats it;
 *   - attacks can run both ways (a mutual rebuttal), which leaves both
 *     contested until something else decides one of them;
 *   - an argument can answer an objection, reinstating what it hit;
 *   - a speaker can contest a fallacy charge: a contested fatal charge no
 *     longer rejects the step outright; the step is shown as contested;
 *   - support that runs in a circle is named as circular reasoning.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compose } from '../src/services/compose.mjs';
import { checkProposal, proposalToCase, acceptProposal, EXTRACTION_SCHEMA, EXTRACTION_SYSTEM } from '../src/services/extract.mjs';

const BASE = `issue: Is the drug safe?
party P: Pro
party O: Opponent
thesis: C3
C1 [P, evidence, probable]: The drug passed our trials without serious side effects.
C2 [P, assumption]: The trial participants are representative of the public.
C3 [P, derived, probable]: The drug is safe for the public.
A1 [inductive, P]: C1, C2 => C3
C4 [O, assumption]: The trial excluded everyone over sixty.
`;

const evalOf = (text) => {
  const r = compose(text);
  assert.ok(r.ok, JSON.stringify(r.diagnostics.filter((d) => d.state === 'red').map((d) => d.message)));
  return r;
};

test('DEB-001 a stated claim attacks an argument directly; unanswered, it defeats the step', () => {
  const r = evalOf(BASE + 'C4 undermines A1 at C2: the sample left out older people\n');
  assert.equal(r.evaluation.labels['argument:A1'], 'rejected');
  assert.equal(r.evaluation.labels['claim:C4'], 'accepted', 'the objection is a node in the attack graph');
  const edge = r.map.edges.find((e) => e.role === 'attacks');
  assert.equal(edge.from, 'claim:C4');
  assert.equal(edge.to, 'argument:A1');
  const c4 = r.map.nodes.find((n) => n.id === 'claim:C4');
  assert.equal(c4.objection, 'stands');
  assert.equal(r.map.nodes.find((n) => n.id === 'claim:C3').standing, 'defeated');
});

test('DEB-002 attacks both ways are a mutual rebuttal: both contested, reported as a standoff', () => {
  const r = evalOf(BASE + 'C4 rebuts A1: older people were not tested\nA1 rebuts C4: the result holds for the public anyway\n');
  assert.equal(r.evaluation.labels['argument:A1'], 'undecided');
  assert.equal(r.evaluation.labels['claim:C4'], 'undecided');
  assert.ok(r.evaluation.findings.some((f) => f.code === 'STANDOFF'));
  assert.equal(r.map.nodes.find((n) => n.id === 'argument:A1').label, 'contested');
  assert.equal(r.map.nodes.find((n) => n.id === 'claim:C4').objection, 'contested');
});

test('DEB-003 an argument that answers the objection reinstates the step it hit', () => {
  const r = evalOf(BASE + `C4 undermines A1 at C2: the sample left out older people
C5 [P, evidence]: A follow-up study of people over sixty found the same result.
A2 [inductive, P]: C5 => C6
C6 [P, derived]: Leaving out older people did not change the result.
A2 rebuts C4: the follow-up covers them
`);
  assert.equal(r.evaluation.labels['argument:A2'], 'accepted');
  assert.equal(r.evaluation.labels['claim:C4'], 'rejected');
  assert.equal(r.evaluation.labels['argument:A1'], 'accepted');
  assert.equal(r.map.nodes.find((n) => n.id === 'claim:C4').objection, 'defeated');
});

test('DEB-004 a contested fatal fallacy charge does not reject the step; the map shows who contests it and why', () => {
  const charged = BASE + 'fallacy A1 hasty_generalization [inference, fatal, O]: one small trial\n';
  assert.equal(evalOf(charged).evaluation.labels['argument:A1'], 'rejected');
  const r = evalOf(charged + 'contest fallacy A1 hasty_generalization [P]: the trial had 40,000 participants\n');
  assert.equal(r.evaluation.labels['argument:A1'], 'accepted');
  const a1 = r.map.nodes.find((n) => n.id === 'argument:A1');
  const f = a1.fallacies.find((x) => x.code === 'hasty_generalization');
  assert.deepEqual(f.contested, { by: 'position:P', text: 'the trial had 40,000 participants' });
  assert.equal(a1.state, 'yellow', 'a contested charge is never green, never red');
});

test('DEB-005 contesting a charge that was never made is a diagnostic on its line', () => {
  const r = compose(BASE + 'contest fallacy A1 ad_hominem [P]: no one attacked anyone\n');
  assert.equal(r.ok, false);
  assert.ok(r.diagnostics.some((d) => d.state === 'red' && /no ad_hominem charge on A1/.test(d.message) && d.line?.line === 10));
});

test('DEB-006 support that runs in a circle is named as circular reasoning on each step of the circle', () => {
  const r = evalOf(`issue: Is the book true?
C1 [derived]: The book is true.
C2 [derived]: The book is the word of an honest author.
A1 [deductive]: C2 => C1
A2 [deductive]: C1 => C2
`);
  for (const id of ['argument:A1', 'argument:A2']) {
    const n = r.map.nodes.find((x) => x.id === id);
    const f = n.fallacies.find((x) => x.code === 'circular_reasoning');
    assert.ok(f, id);
    assert.equal(f.source, 'detected');
    assert.equal(n.state, 'red');
  }
});

// The model may propose an attack from a claim. A raw proposal over the drug debate.
const TRANSCRIPT = `PRO: The drug passed our trials without serious side effects, so it is safe for the public.
OPP: The trial excluded everyone over sixty.
PRO: A follow-up study of people over sixty found the same result.`;

function raw() {
  return {
    question: 'Is the drug safe?', thesis: 'C2', terms: [],
    claims: [
      { id: 'C1', text: 'The drug passed our trials without serious side effects', speaker: 'PRO', basis: 'evidence', modality: 'probable', kind: 'empirical', terms: [], stated: true },
      { id: 'C2', text: 'it is safe for the public', speaker: 'PRO', basis: 'derived', modality: 'probable', kind: 'empirical', terms: [], stated: true },
      { id: 'C3', text: 'The trial excluded everyone over sixty.', speaker: 'OPP', basis: 'evidence', modality: 'certain', kind: 'empirical', terms: [], stated: true },
      { id: 'C4', text: 'A follow-up study of people over sixty found the same result.', speaker: 'PRO', basis: 'evidence', modality: 'probable', kind: 'empirical', terms: [], stated: true }
    ],
    arguments: [{ id: 'A1', premises: ['C1'], conclusion: 'C2', scheme: 'inductive', title: 'Passed the trials' }],
    attacks: [
      { from: 'C3', type: 'undercut', to: 'A1', at: null, note: 'the trial left out older people' },
      { from: 'C4', type: 'rebut', to: 'C3', at: null, note: 'older people were tested later' },
      { from: 'C9', type: 'rebut', to: 'A1', at: null, note: 'no such claim' }
    ],
    fallacies: []
  };
}

test('DEB-007 the model is told an objection can be a bare claim, and the schema lets an attack come from a claim', () => {
  assert.match(EXTRACTION_SYSTEM, /claim id/i);
  assert.match(EXTRACTION_SCHEMA.properties.attacks.items.properties.from.description ?? '', /claim/i);
});

test('DEB-008 a claim-to-argument and a claim-to-claim attack survive the check and compose; a dangling one is rejected', () => {
  const p = checkProposal(raw(), TRANSCRIPT);
  assert.deepEqual(p.attacks.map((x) => `${x.from}>${x.to}`), ['C3>A1', 'C4>C3']);
  assert.ok(p.rejected.some((x) => x.id === 'attack:C9>A1' && x.reason === 'attacker_or_target_missing'));
  const text = proposalToCase(p);
  assert.equal(acceptProposal(p).ok, true);
  assert.match(text, /^C3 undercuts A1: /m);
  assert.match(text, /^C4 rebuts C3: /m);
  const r = evalOf(text);
  assert.equal(r.evaluation.labels['claim:C4'], 'accepted');
  assert.equal(r.evaluation.labels['claim:C3'], 'rejected');
  assert.equal(r.evaluation.labels['argument:A1'], 'accepted');
});

test('DEB-009 the attack graph, with a claim objecting and a contested charge, is stored in KnowShowGo and reads back the same', async () => {
  const { createKsgAdapter, createFakeKsgClient } = await import('../src/adapters/ksg.mjs');
  const { readCase } = await import('../src/adapters/ksg-reader.mjs');
  const { saveCase } = await import('../src/services/map-transcript.mjs');
  const { evaluateSnapshot } = await import('../src/domain/argumentation.mjs');
  const { buildArgumentMap } = await import('../src/services/argument-map.mjs');
  const client = createFakeKsgClient();
  const ksg = createKsgAdapter({ client });
  await ksg.connect({});
  const text = BASE + 'C4 rebuts A1: older people were not tested\nA1 rebuts C4: the result holds anyway\nfallacy A1 hasty_generalization [inference, fatal, O]: one trial\ncontest fallacy A1 hasty_generalization [P]: 40,000 people\n';
  const saved = await saveCase({ caseText: text, ksg, title: 'Drug debate' });
  assert.equal(saved.ok, true);
  const remote = await readCase({ client, caseUuid: saved.caseUuid });
  const rel = Object.values(remote.snapshot.relations).find((r) => r.from === 'claim:C4');
  assert.equal(rel.to, 'argument:A1');
  const ann = Object.values(remote.snapshot.units).find((u) => u.kind === 'annotation');
  assert.deepEqual(ann.contested, { byRef: 'position:P', text: '40,000 people' });
  const map = buildArgumentMap({ snapshot: remote.snapshot, evaluation: evaluateSnapshot(remote.snapshot), ksgIds: remote.ksgIds });
  assert.equal(map.nodes.find((n) => n.id === 'claim:C4').objection, 'contested');
  assert.deepEqual(map.nodes.map((n) => [n.id, n.state]), saved.map.nodes.map((n) => [n.id, n.state]));
});

test('DEB-010 a reply may undercut an objection ("true, but it does not show what you say"); an undercut of a claim that objects to nothing is still rejected', () => {
  const r = raw();
  r.claims.push({ id: 'C5', text: 'The trial excluded everyone over sixty.', speaker: 'PRO', basis: 'assumption', modality: 'certain', kind: 'empirical', terms: [], stated: true });
  r.arguments.push({ id: 'A2', premises: ['C4'], conclusion: 'C5', scheme: 'abductive', title: 'Follow-up' });
  r.attacks = [
    { from: 'C3', type: 'undercut', to: 'A1', at: null, note: 'left out older people' },
    { from: 'A2', type: 'undercut', to: 'C3', at: null, note: 'the gap was filled later' },
    { from: 'A2', type: 'undercut', to: 'C1', at: null, note: 'C1 objects to nothing' }
  ];
  const p = checkProposal(r, TRANSCRIPT);
  assert.deepEqual(p.attacks.map((x) => `${x.from}>${x.to}`), ['C3>A1', 'A2>C3']);
  assert.ok(p.rejected.some((x) => x.id === 'attack:A2>C1'));
  const c = evalOf(proposalToCase(p));
  assert.equal(c.evaluation.labels['claim:C3'], 'rejected');
  assert.equal(c.evaluation.labels['argument:A1'], 'accepted');
});

test('DEB-011 undercutting an objection defeats the objection, not the fact: the claim still stands; a rebuttal defeats both', () => {
  const both = (op) => evalOf(BASE + `C4 undermines A1 at C2: older people left out
C5 [P, evidence]: A follow-up study of people over sixty found the same result.
C6 [P, derived]: Leaving out older people did not change the result.
A2 [inductive, P]: C5 => C6
A2 ${op} C4: answered
`);
  const u = both('undercuts');
  assert.equal(u.map.nodes.find((n) => n.id === 'claim:C4').objection, 'defeated');
  assert.equal(u.map.nodes.find((n) => n.id === 'claim:C4').standing, 'established', 'the fact is granted');
  assert.equal(u.evaluation.labels['argument:A1'], 'accepted');
  const r = both('rebuts');
  assert.equal(r.map.nodes.find((n) => n.id === 'claim:C4').standing, 'defeated');
});

test('DEB-012 a real debate (Lincoln at Ottawa, 1858): the model\'s own answer, replayed, maps Douglas\'s objection as a claim, Lincoln\'s answer defeats it, and his rhetorical questions are read as what they assert', async () => {
  const { readFile } = await import('node:fs/promises');
  const { mapTranscript } = await import('../src/services/map-transcript.mjs');
  const dir = new URL('../fixtures/lincoln-ottawa/source/', import.meta.url);
  const text = await readFile(new URL('transcript.txt', dir), 'utf8');
  const output = JSON.parse(await readFile(new URL('proposal.raw.json', dir), 'utf8'));
  const r = await mapTranscript({ input: { text }, propose: async () => ({ output, model: 'replayed', usage: null }) });
  assert.equal(r.ok, true);
  const claim = (re) => r.map.nodes.find((n) => n.kind === 'claim' && re.test(n.label));
  // "...slavery has existed for eighty years in some States..." objects to "a house divided
  // against itself cannot stand"; Lincoln grants the fact and explains it.
  const eighty = claim(/existed for eighty years/);
  assert.equal(eighty.objection, 'defeated');
  assert.equal(eighty.standing, 'established');
  const maxim = r.map.edges.find((e) => e.role === 'attacks' && e.from === eighty.id);
  assert.match(r.map.nodes.find((n) => n.id === maxim.to).label, /house divided against itself cannot stand/);
  assert.equal(r.map.nodes.find((n) => n.id === maxim.to).standing, 'established');
  // "I leave it to you to say whether ... slavery has not always failed to be a bond of union"
  // is a rhetorical question: the claim is what it asserts.
  const bond = claim(/always failed to be a bond of union/);
  assert.ok(!/has not always failed/.test(bond.label), bond.label);
  assert.match(bond.notes, /rhetorical/);
});

// Rhetorical questions: the words ask, the speaker asserts. Quoting them as the
// claim says the opposite of what was meant (Lincoln, C11, on the first live run).
test('DEB-013 a rhetorical question is kept as its quote, and the claim is what it asserts, marked as the model\'s reading', async () => {
  const transcript = 'PRO: Has slavery not always been an element of division? So the Union is a house divided.';
  const out = {
    question: 'Is the Union divided?', thesis: 'C2', terms: [],
    claims: [
      { id: 'C1', text: 'Has slavery not always been an element of division?', asserts: 'Slavery has always been an element of division.', speaker: 'PRO', basis: 'assumption', modality: 'certain', kind: 'empirical', terms: [], stated: true },
      { id: 'C2', text: 'the Union is a house divided', asserts: null, speaker: 'PRO', basis: 'derived', modality: 'certain', kind: 'empirical', terms: [], stated: true }
    ],
    arguments: [{ id: 'A1', premises: ['C1'], conclusion: 'C2', scheme: 'inductive', title: 'Always divided' }], attacks: [], fallacies: []
  };
  assert.ok(EXTRACTION_SCHEMA.properties.claims.items.properties.asserts, 'the schema asks what a rhetorical question asserts');
  assert.match(EXTRACTION_SYSTEM, /rhetorical/i);
  const p = checkProposal(out, transcript);
  const c1 = p.claims.find((c) => c.id === 'C1');
  assert.equal(c1.text, 'Slavery has always been an element of division.');
  assert.match(transcript.slice(c1.span.start, c1.span.end), /^Has slavery not always been an element of division\??$/);
  const text = proposalToCase(p);
  assert.match(text, /^C1 \[.*\]: Slavery has always been an element of division\.$/m);
  assert.match(text, /^ {2}notes: the model's reading of a rhetorical question; said: "Has slavery not always been an element of division\??"$/m);
  const { mapTranscript } = await import('../src/services/map-transcript.mjs');
  const r = await mapTranscript({ input: { text: transcript }, propose: async () => ({ output: out, model: 'm', usage: null }) });
  assert.match(r.claims.find((c) => c.id === 'C1').quote, /^Has slavery not always been an element of division/);
  assert.match(r.map.nodes.find((n) => n.id === 'claim:C1').notes, /rhetorical/);
});
