/**
 * G6: transcript in. A model proposes claims, terms, arguments and attacks,
 * each claim tied to the span of the transcript it came from. Nothing is
 * judged until a person accepts it. The scorer compares a proposal with the
 * G5 answer keys. Every test here runs offline: the model is a fake.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { splitTurns, checkProposal, proposalToCase, acceptProposal, extractProposal, EXTRACTION_SCHEMA } from '../src/services/extract.mjs';
import { scoreProposal, loadAnswerKey, keyAsProposal } from '../src/services/score-extraction.mjs';
import { createClaudeProposer, ProposerError } from '../src/adapters/claude.mjs';
import { fixture } from './helpers.mjs';

const transcriptOf = (name) => readFileSync(join(fixture(name), 'source', 'transcript.txt'), 'utf8');

/** A small hand proposal for the bridge debate: right in places, wrong in others. */
function bridgeProposal() {
  return {
    question: 'Must the town close the bridge?',
    thesis: 'C3',
    terms: [],
    claims: [
      { id: 'C1', text: 'If the bridge is unsafe, the bridge must close.', speaker: 'COUNCILLOR REYES', basis: 'assumption', modality: 'certain', kind: 'normative', terms: [] },
      { id: 'C2', text: 'the bridge is unsafe.', speaker: 'COUNCILLOR REYES', basis: 'derived', modality: 'certain', kind: 'empirical', terms: [] },
      { id: 'C3', text: 'The bridge must close.', speaker: 'COUNCILLOR REYES', basis: 'derived', modality: 'certain', kind: 'normative', terms: [] },
      { id: 'C4', text: 'If the bridge is unsafe, the inspection found cracks.', speaker: 'ENGINEER OKAFOR', basis: 'assumption', modality: 'certain', kind: 'empirical', terms: [] },
      { id: 'C5', text: 'It is not the case that the inspection found cracks.', speaker: 'ENGINEER OKAFOR', basis: 'assumption', modality: 'certain', kind: 'empirical', terms: [] },
      { id: 'C6', text: 'the bridge is not unsafe.', speaker: 'ENGINEER OKAFOR', basis: 'derived', modality: 'certain', kind: 'empirical', terms: [] },
      { id: 'C7', text: 'The bridge has been closed twice before.', speaker: 'COUNCILLOR REYES', basis: 'evidence', modality: 'certain', kind: 'empirical', terms: [] }
    ],
    arguments: [
      { id: 'A1', premises: ['C1', 'C2'], conclusion: 'C3', scheme: 'deductive', title: 'Unsafe bridges close' },
      { id: 'A2', premises: ['C4', 'C5'], conclusion: 'C6', scheme: 'deductive', title: 'No cracks' },
      { id: 'A3', premises: ['C7'], conclusion: 'C3', scheme: 'inductive', title: 'Invented' },
      { id: 'A4', premises: ['C9'], conclusion: 'C3', scheme: 'deductive', title: 'Dangling' }
    ],
    attacks: [
      { from: 'A2', type: 'rebut', to: 'A1', at: null, note: 'the inspection says otherwise' },
      { from: 'A9', type: 'undercut', to: 'A1', at: null, note: 'dangling' }
    ]
  };
}

test('EXT-001 the transcript splits into speaker turns with character offsets', () => {
  const t = transcriptOf('bridge-debate');
  const turns = splitTurns(t);
  assert.deepEqual(turns.map((x) => x.speaker), ['COUNCILLOR REYES', 'ENGINEER OKAFOR']);
  for (const x of turns) assert.equal(t.slice(x.start, x.end), x.text);
});

test('EXT-002 a claim is kept only if its words are in the transcript; it gets its span and the speaker who said it, and invented or dangling units are set aside with the reason', () => {
  const t = transcriptOf('bridge-debate');
  const p = checkProposal(bridgeProposal(), t);
  assert.equal(p.status, 'proposed');
  const c2 = p.claims.find((c) => c.id === 'C2');
  assert.equal(t.slice(c2.span.start, c2.span.end).toLowerCase(), 'the bridge is unsafe');
  // The sentence, not the antecedent of "If the bridge is unsafe, ...".
  assert.ok(!/if\s*$/i.test(t.slice(0, c2.span.start)), 'the standalone sentence is the span');
  assert.equal(c2.span.speaker, 'COUNCILLOR REYES');
  assert.equal(p.claims.find((c) => c.id === 'C6').span.speaker, 'ENGINEER OKAFOR');
  const rejected = Object.fromEntries(p.rejected.map((r) => [r.id, r.reason]));
  assert.equal(rejected.C7, 'not_in_transcript');
  assert.equal(rejected.A3, 'premise_or_conclusion_missing');
  assert.equal(rejected.A4, 'premise_or_conclusion_missing');
  assert.equal(rejected.A9 ?? rejected['attack:A9>A1'], 'attacker_or_target_missing');
  assert.deepEqual(p.arguments.map((a) => a.id), ['A1', 'A2']);
  // A speaker the model names wrongly is corrected from the transcript and flagged.
  const wrong = bridgeProposal();
  wrong.claims[0].speaker = 'ENGINEER OKAFOR';
  const w = checkProposal(wrong, t);
  assert.equal(w.claims[0].span.speaker, 'COUNCILLOR REYES');
  assert.equal(w.claims[0].speakerAsProposed, 'ENGINEER OKAFOR');
});

test('EXT-003 a proposal is not judged: it carries no verdicts, and only the units a person accepts are compiled and evaluated', () => {
  const t = transcriptOf('bridge-debate');
  const p = checkProposal(bridgeProposal(), t);
  assert.equal(JSON.stringify(p).includes('verdict'), false);
  const text = proposalToCase(p);
  assert.match(text, /^issue: Must the town close the bridge\?/m);
  assert.match(text, /^party councillor-reyes: COUNCILLOR REYES$/m);
  assert.match(text, /^C2 \[certain, derived, empirical, councillor-reyes\]: the bridge is unsafe\.$/m);
  assert.match(text, /^A1 \[deductive, councillor-reyes\]: C1, C2 => C3$/m);
  assert.match(text, /^A2 rebuts A1: the inspection says otherwise$/m);
  const all = acceptProposal(p);
  assert.equal(all.ok, true, JSON.stringify(all.diagnostics.filter((d) => d.state === 'red').map((d) => d.message)));
  assert.equal(all.map.nodes.find((n) => n.id === 'argument:A1').form, 'Modus ponens');
  // Accept only the first argument and what it needs.
  const some = acceptProposal(p, { accept: ['A1'] });
  assert.deepEqual(some.map.nodes.filter((n) => n.kind === 'inference').map((n) => n.id), ['argument:A1']);
  assert.deepEqual(some.map.nodes.filter((n) => n.kind === 'claim').map((n) => n.id).sort(), ['claim:C1', 'claim:C2', 'claim:C3']);
  assert.equal(some.provenance.method, 'model_extraction_accepted');
  assert.deepEqual(some.provenance.accepted, ['A1']);
});

test('EXT-004 the answer key, read as a proposal, scores 1 on every measure; a damaged proposal scores what was damaged, exactly', async () => {
  for (const name of ['bridge-debate', 'reading-programme', 'mind-body']) {
    const key = await loadAnswerKey(fixture(name));
    const perfect = checkProposal(keyAsProposal(key), key.transcript);
    assert.deepEqual(perfect.rejected, [], name);
    const s = scoreProposal({ proposal: perfect, key });
    for (const m of ['claims', 'arguments', 'attacks']) assert.deepEqual([s[m].precision, s[m].recall], [1, 1], `${name} ${m}`);
    assert.equal(s.spans.located, 1, name);
    assert.equal(s.spans.speaker, 1, name);
    assert.equal(s.scheme.agreement, 1, name);
    assert.equal(s.verdicts.agreement, 1, `${name} ${JSON.stringify(s.verdicts.mismatches)}`);
    assert.equal(s.labels.agreement, 1, `${name} ${JSON.stringify(s.labels.mismatches)}`);
    assert.equal(s.thesis.match, true, name);
  }
  const key = await loadAnswerKey(fixture('bridge-debate'));
  const s = scoreProposal({ proposal: checkProposal(bridgeProposal(), key.transcript), key });
  // Six of the seven proposed claims are in the key (C7 was invented and set aside), of the key's eleven.
  assert.deepEqual(s.claims, { proposed: 6, key: 11, matched: 6, precision: 1, recall: 6 / 11 });
  assert.equal(s.hallucinated, 1);
  // A1 and B1 found; B1 proposed as A2. Two of the key's four.
  assert.deepEqual(s.arguments, { proposed: 2, key: 4, matched: 2, precision: 1, recall: 0.5 });
  // The key's one attack is an undermine; the proposal calls it a rebut: found as an edge, wrong in type.
  assert.deepEqual(s.attacks, { proposed: 1, key: 1, matched: 0, precision: 0, recall: 0, edgesMatched: 1 });
});

test('EXT-005 extraction asks the model once with the schema, and returns a checked proposal with the model and usage recorded', async () => {
  const t = transcriptOf('bridge-debate');
  const calls = [];
  const propose = async (req) => { calls.push(req); return { output: bridgeProposal(), model: 'fake-model', usage: { input_tokens: 10, output_tokens: 20 } }; };
  const p = await extractProposal({ transcript: t, propose });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].schema, EXTRACTION_SCHEMA);
  assert.ok(calls[0].user.includes(t), 'the transcript is sent whole');
  assert.match(calls[0].system, /verbatim/i);
  assert.equal(p.model, 'fake-model');
  assert.deepEqual(p.usage, { input_tokens: 10, output_tokens: 20 });
  assert.equal(p.status, 'proposed');
  // The schema is strict: every object closes its properties and lists them all as required.
  const walk = (s) => { if (s?.type === 'object') { assert.equal(s.additionalProperties, false); assert.deepEqual(Object.keys(s.properties).sort(), [...s.required].sort()); Object.values(s.properties).forEach(walk); } if (s?.items) walk(s.items); };
  walk(EXTRACTION_SCHEMA);
});

test('EXT-007 truth extract writes the checked proposal as composer text a person edits and accepts, and a sidecar with spans and what was set aside', async () => {
  const { main } = await import('../src/cli.mjs');
  const { mkdtempSync, writeFileSync: write } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'truth-extract-'));
  write(join(dir, 'raw.json'), JSON.stringify(bridgeProposal()));
  const out = join(dir, 'bridge.truth');
  const log = console.log; console.log = () => {};
  let code;
  try { code = await main(['extract', join(fixture('bridge-debate'), 'source', 'transcript.txt'), '--proposal', join(dir, 'raw.json'), '--out', out]); } finally { console.log = log; }
  assert.equal(code, 0);
  const text = readFileSync(out, 'utf8');
  assert.match(text, /^A1 \[deductive, councillor-reyes\]: C1, C2 => C3$/m);
  const { compose } = await import('../src/services/compose.mjs');
  assert.equal(compose(text).ok, true);
  const side = JSON.parse(readFileSync(`${out}.proposal.json`, 'utf8'));
  assert.equal(side.status, 'proposed');
  assert.ok(side.claims.every((c) => c.span));
  assert.ok(side.rejected.some((r) => r.id === 'C7'));
});

test('EXT-006 the Claude adapter sends one structured-output request with refusal fallbacks, and turns a refusal or a cut-off into an error with the reason', async () => {
  const sent = [];
  const reply = (over) => ({ model: 'claude-opus-5-5', stop_reason: 'end_turn', stop_details: null, usage: { input_tokens: 5, output_tokens: 7 }, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify({ ok: 1 }) }], ...over });
  const fakeSdk = (r) => ({ beta: { messages: { stream: (params) => { sent.push(params); return { finalMessage: async () => r }; } } } });
  const propose = createClaudeProposer({ client: fakeSdk(reply()) });
  const out = await propose({ system: 'S', user: 'U', schema: { type: 'object', properties: {}, required: [], additionalProperties: false } });
  assert.deepEqual(out.output, { ok: 1 });
  assert.equal(out.model, 'claude-opus-5-5');
  const p = sent[0];
  assert.equal(p.model, 'claude-opus-5-5');
  assert.deepEqual(p.output_config.format, { type: 'json_schema', schema: { type: 'object', properties: {}, required: [], additionalProperties: false } });
  assert.equal(p.output_config.effort, 'high');
  assert.deepEqual(p.betas, ['server-side-fallback-2026-07-01']);
  assert.equal(p.fallbacks, 'default');
  assert.equal(p.system, 'S');
  assert.deepEqual(p.messages, [{ role: 'user', content: 'U' }]);
  assert.equal('temperature' in p, false);
  await assert.rejects(createClaudeProposer({ client: fakeSdk(reply({ stop_reason: 'refusal', stop_details: { type: 'refusal', category: 'cyber' }, content: [] })) })({ system: 'S', user: 'U', schema: {} }), (e) => e instanceof ProposerError && e.reason === 'refusal' && /cyber/.test(e.message));
  await assert.rejects(createClaudeProposer({ client: fakeSdk(reply({ stop_reason: 'max_tokens' })) })({ system: 'S', user: 'U', schema: {} }), (e) => e instanceof ProposerError && e.reason === 'max_tokens');
  await assert.rejects(createClaudeProposer({ client: fakeSdk(reply({ content: [{ type: 'text', text: '{not json' }] })) })({ system: 'S', user: 'U', schema: {} }), (e) => e instanceof ProposerError && e.reason === 'bad_json');
});
