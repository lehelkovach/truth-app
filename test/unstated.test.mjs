/**
 * G7b: unstated premises. Speakers leave premises out ("Socrates is a man, so
 * he is mortal"). The model may supply the premise an inference needs, worded
 * as the most reasonable one that makes the step work (the charitable
 * reading). It is never presented as said: it has no quote and no span, it is
 * marked unstated with the reason, it is an assumption, and it may only be a
 * premise. A person keeps it (accepts) or deletes it, and the step is judged
 * with or without it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkProposal, proposalToCase, acceptProposal, EXTRACTION_SCHEMA, EXTRACTION_SYSTEM } from '../src/services/extract.mjs';
import { compose } from '../src/services/compose.mjs';
import { mapTranscript } from '../src/services/map-transcript.mjs';
import { scoreProposal, loadAnswerKey } from '../src/services/score-extraction.mjs';
import { fixture } from './helpers.mjs';

const TRANSCRIPT = 'TEACHER: Socrates is a man. So Socrates is a mortal being.';

function raw(extra = []) {
  return {
    question: 'Is Socrates mortal?', thesis: 'C3', terms: [],
    claims: [
      { id: 'C1', text: 'Socrates is a man.', speaker: 'TEACHER', stated: true, basis: 'assumption', modality: 'certain', kind: 'empirical', terms: [] },
      { id: 'C2', text: 'All men are mortal beings.', speaker: 'TEACHER', stated: false, basis: 'evidence', modality: 'certain', kind: 'empirical', terms: [] },
      { id: 'C3', text: 'So Socrates is a mortal being.', speaker: 'TEACHER', stated: true, basis: 'derived', modality: 'certain', kind: 'empirical', terms: [] },
      ...extra
    ],
    arguments: [{ id: 'A1', premises: ['C1', 'C2'], conclusion: 'C3', scheme: 'deductive', title: 'Socrates is mortal' }],
    attacks: [], fallacies: []
  };
}

test('UNS-001 the schema asks whether each claim was said; the prompt asks for the charitable missing premise, never for words put in a speaker\'s mouth', () => {
  const c = EXTRACTION_SCHEMA.properties.claims.items.properties;
  assert.deepEqual(c.stated, { type: 'boolean' });
  assert.match(EXTRACTION_SYSTEM, /stated/);
  assert.match(EXTRACTION_SYSTEM, /charitabl|most reasonable/i);
});

test('UNS-002 a supplied premise is kept without a quote or span, marked unstated, an assumption whatever basis was proposed, and spoken for by the side whose argument it completes', () => {
  const p = checkProposal(raw(), TRANSCRIPT);
  assert.deepEqual(p.rejected, []);
  const c2 = p.claims.find((c) => c.id === 'C2');
  assert.equal(c2.unstated, true);
  assert.equal(c2.basis, 'assumption');
  assert.equal(c2.span.start, null);
  assert.equal(c2.span.speaker, 'TEACHER');
  assert.equal(p.claims.find((c) => c.id === 'C1').unstated, undefined);
});

test('UNS-003 a supplied claim that is no argument\'s premise, or is offered as a conclusion, is set aside: only a missing premise may be supplied', () => {
  const extra = [
    { id: 'C8', text: 'Philosophers enjoy arguing.', speaker: 'TEACHER', stated: false, basis: 'assumption', modality: 'plausible', kind: 'empirical', terms: [] },
    { id: 'C9', text: 'Socrates will die one day.', speaker: 'TEACHER', stated: false, basis: 'derived', modality: 'certain', kind: 'predictive', terms: [] }
  ];
  const r = raw(extra);
  r.arguments.push({ id: 'A2', premises: ['C3'], conclusion: 'C9', scheme: 'deductive', title: 'He will die' });
  const p = checkProposal(r, TRANSCRIPT);
  const why = Object.fromEntries(p.rejected.map((x) => [x.id, x.reason]));
  assert.equal(why.A2, 'unstated_conclusion');
  assert.equal(why.C8, 'unstated_unused');
  assert.equal(why.C9, 'unstated_unused');
  assert.deepEqual(p.claims.map((c) => c.id), ['C1', 'C2', 'C3']);
});

test('UNS-004 in the case text the supplied premise says so, and the map shows it as not said', () => {
  const text = proposalToCase(checkProposal(raw(), TRANSCRIPT));
  assert.match(text, /^C2 \[certain, assumption, empirical, teacher\]: All men are mortal beings\.$/m);
  assert.match(text, /^ {2}unstated: supplied to complete A1; not said in the transcript$/m);
  const r = compose(text);
  assert.equal(r.ok, true);
  const c2 = r.map.nodes.find((n) => n.id === 'claim:C2');
  assert.equal(c2.unstated, 'supplied to complete A1; not said in the transcript');
  assert.equal(c2.assumption, true);
  assert.equal(r.map.nodes.find((n) => n.id === 'claim:C1').unstated, null);
});

test('UNS-005 with the supplied premise the step is judged valid; delete its lines (reject it) and the same step, as said, is not', () => {
  const p = checkProposal(raw(), TRANSCRIPT);
  const withIt = acceptProposal(p);
  const a1 = withIt.map.nodes.find((n) => n.id === 'argument:A1');
  assert.equal(a1.verdict, 'valid', JSON.stringify({ form: a1.form, fallacies: a1.fallacies }));
  assert.equal(withIt.map.nodes.find((n) => n.id === 'claim:C3').standing, 'established');
  const said = proposalToCase(p).split('\n');
  const i = said.findIndex((l) => l.startsWith('C2 '));
  said.splice(i, 2);
  const without = compose(said.join('\n').replace('C1, C2 => C3', 'C1 => C3'));
  assert.equal(without.ok, true);
  assert.notEqual(without.map.nodes.find((n) => n.id === 'argument:A1').verdict, 'valid');
});

test('UNS-006 a mapped transcript lists the supplied premise with no speaker time, and the scorer does not count it as a claim found in the transcript', async () => {
  const r = await mapTranscript({ input: { text: TRANSCRIPT }, propose: async () => ({ output: raw(), model: 'replayed', usage: null }) });
  const c2 = r.claims.find((c) => c.id === 'C2');
  assert.equal(c2.unstated, true);
  assert.equal(c2.at, null);
  assert.equal(c2.quote, null);
  const key = await loadAnswerKey(fixture('bridge-debate'));
  const p = checkProposal({ ...raw(), claims: raw().claims.map((c) => ({ ...c })) }, TRANSCRIPT);
  const s = scoreProposal({ proposal: p, key });
  assert.equal(s.claims.proposed, 2, 'the two said claims');
  assert.equal(s.unstated, 1);
});

test('UNS-007 an argument whose every premise was supplied is the model\'s reconstruction, and says so; the prompt forbids supplied facts, names and examples', () => {
  const r = raw([{ id: 'C4', text: 'Whatever is a man is a mortal being.', speaker: 'TEACHER', stated: false, basis: 'assumption', modality: 'certain', kind: 'empirical', terms: [] }]);
  r.arguments.push({ id: 'A2', premises: ['C4'], conclusion: 'C3', scheme: 'deductive', title: 'Rebuilt' });
  const p = checkProposal(r, TRANSCRIPT);
  assert.equal(p.arguments.find((a) => a.id === 'A2').reconstructed, true);
  assert.equal(p.arguments.find((a) => a.id === 'A1').reconstructed, undefined);
  assert.match(proposalToCase(p), /^A2 \[deductive, teacher\]: C4 => C3\n {2}title: Rebuilt\n {2}notes: reconstructed by the model; none of its premises was said$/m);
  assert.match(EXTRACTION_SYSTEM, /no facts, names, numbers or examples/);
});

test('UNS-008 an argument the model completed with a supplied premise still matches the key\'s argument as it was said', async () => {
  const key = await loadAnswerKey(fixture('bridge-debate'));
  const t = key.transcript;
  const p = checkProposal({
    question: 'Must the town close the bridge?', thesis: 'C3', terms: [], attacks: [], fallacies: [],
    claims: [
      { id: 'C1', text: 'If the bridge is unsafe, the bridge must close.', speaker: 'COUNCILLOR REYES', stated: true, basis: 'assumption', modality: 'certain', kind: 'normative', terms: [] },
      { id: 'C2', text: 'the bridge is unsafe.', speaker: 'COUNCILLOR REYES', stated: true, basis: 'derived', modality: 'certain', kind: 'empirical', terms: [] },
      { id: 'C3', text: 'The bridge must close.', speaker: 'COUNCILLOR REYES', stated: true, basis: 'derived', modality: 'certain', kind: 'normative', terms: [] },
      { id: 'C4', text: 'Unsafe bridges endanger the people who cross them.', speaker: 'COUNCILLOR REYES', stated: false, basis: 'assumption', modality: 'certain', kind: 'empirical', terms: [] }
    ],
    arguments: [{ id: 'A1', premises: ['C1', 'C2', 'C4'], conclusion: 'C3', scheme: 'deductive', title: 'Unsafe bridges close' }]
  }, t);
  const s = scoreProposal({ proposal: p, key });
  assert.equal(s.arguments.matched, 1);
  assert.equal(s.argumentMap.A1, 'A1');
});
