/**
 * G7a: terms and equivocation. Extraction proposes the senses of each key
 * word, a definition per sense, and which sense each claim uses. When one
 * argument uses a word in two senses, the evaluators catch it (W001) and the
 * inference shows the equivocation with both definitions, as for any
 * detected fallacy.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkProposal, proposalToCase, acceptProposal, EXTRACTION_SCHEMA, EXTRACTION_SYSTEM } from '../src/services/extract.mjs';
import { compose } from '../src/services/compose.mjs';

// A textbook equivocation, written for the test.
const TRANSCRIPT = `PHILOSOPHER: The end of a thing is its perfection. Death is the end of life. So death is the perfection of life.

CRITIC: You are using "end" in two ways. The goal of a thing and the point where it stops are not the same.`;

function proposal({ secondSense = 'end-stop' } = {}) {
  return {
    question: 'Is death the perfection of life?',
    thesis: 'C3',
    terms: [
      { key: 'end-goal', word: 'end', definition: 'the goal or purpose a thing aims at' },
      { key: 'end-stop', word: 'end', definition: 'the point at which a thing stops' },
      { key: 'perfection', word: 'perfection', definition: null }
    ],
    claims: [
      { id: 'C1', text: 'The end of a thing is its perfection.', speaker: 'PHILOSOPHER', basis: 'assumption', modality: 'certain', kind: 'conceptual', terms: [{ word: 'end', sense: 'end-goal' }, { word: 'perfection', sense: 'perfection' }] },
      { id: 'C2', text: 'Death is the end of life.', speaker: 'PHILOSOPHER', basis: 'assumption', modality: 'certain', kind: 'conceptual', terms: [{ word: 'end', sense: secondSense }] },
      { id: 'C3', text: 'death is the perfection of life.', speaker: 'PHILOSOPHER', basis: 'derived', modality: 'certain', kind: 'conceptual', terms: [{ word: 'perfection', sense: 'perfection' }] }
    ],
    arguments: [{ id: 'A1', premises: ['C1', 'C2'], conclusion: 'C3', scheme: 'deductive', title: 'Death perfects life' }],
    attacks: []
  };
}

test('SENSE-001 the schema asks for senses: each term is one sense of a word with its definition, and each claim says which sense of which word it uses', () => {
  const term = EXTRACTION_SCHEMA.properties.terms.items;
  assert.deepEqual(Object.keys(term.properties).sort(), ['definition', 'key', 'word']);
  const use = EXTRACTION_SCHEMA.properties.claims.items.properties.terms.items;
  assert.deepEqual(Object.keys(use.properties).sort(), ['sense', 'word']);
  assert.match(EXTRACTION_SYSTEM, /sense/i);
  assert.match(EXTRACTION_SYSTEM, /equivocat|two senses|different senses/i);
});

test('SENSE-002 the checked proposal keeps each claim\'s word and sense; a sense that is not proposed, or a word it is not a sense of, is dropped with the reason', () => {
  const raw = proposal();
  raw.claims[2].terms.push({ word: 'life', sense: 'life-biology' }); // no such sense
  raw.claims[0].terms.push({ word: 'thing', sense: 'end-goal' }); // a sense of "end", not of "thing"
  const p = checkProposal(raw, TRANSCRIPT);
  assert.deepEqual(p.claims.find((c) => c.id === 'C1').terms, [{ word: 'end', sense: 'end-goal' }, { word: 'perfection', sense: 'perfection' }]);
  assert.deepEqual(p.claims.find((c) => c.id === 'C2').terms, [{ word: 'end', sense: 'end-stop' }]);
  const dropped = p.rejected.filter((r) => r.kind === 'term-use').map((r) => [r.id, r.reason]);
  assert.deepEqual(dropped, [['C1:thing', 'sense_of_another_word'], ['C3:life', 'unknown_sense']]);
});

test('SENSE-003 two senses of one word become two concepts labelled with that word, and each claim is grounded to its sense', () => {
  const text = proposalToCase(checkProposal(proposal(), TRANSCRIPT));
  assert.match(text, /^concept end-goal \(end\): the goal or purpose a thing aims at$/m);
  assert.match(text, /^concept end-stop \(end\): the point at which a thing stops$/m);
  assert.match(text, /^ {2}terms: end=end-goal, perfection=perfection$/m);
  assert.match(text, /^ {2}terms: end=end-stop$/m);
  assert.equal(compose(text).ok, true);
});

test('SENSE-004 one argument using two senses of "end" is an equivocation: shown on the inference with both definitions and the claims that use each, and both senses are marked equivocal', () => {
  const r = acceptProposal(checkProposal(proposal(), TRANSCRIPT));
  assert.equal(r.ok, true);
  const a1 = r.map.nodes.find((n) => n.id === 'argument:A1');
  const eq = a1.fallacies.find((f) => f.code === 'equivocation');
  assert.ok(eq, JSON.stringify(a1.fallacies));
  assert.equal(eq.source, 'detected');
  assert.equal(eq.word, 'end');
  assert.deepEqual(eq.senses.map((s) => [s.concept, s.definition, s.claims]), [
    ['concept:end-goal', 'the goal or purpose a thing aims at', ['claim:C1']],
    ['concept:end-stop', 'the point at which a thing stops', ['claim:C2']]
  ]);
  assert.match(eq.message, /the goal or purpose a thing aims at/);
  assert.match(eq.message, /the point at which a thing stops/);
  assert.equal(a1.state, 'red');
  const terms = Object.fromEntries(r.map.nodes.filter((n) => n.kind === 'term').map((n) => [n.id, n.equivocal]));
  assert.deepEqual(terms, { 'concept:end-goal': true, 'concept:end-stop': true, 'concept:perfection': false });
  assert.ok(r.map.summary.problems.some((p) => p.id === 'argument:A1' && p.fallacies.includes('Equivocation')));
});

test('SENSE-005 the same word in the same sense throughout is not an equivocation', () => {
  const r = acceptProposal(checkProposal(proposal({ secondSense: 'end-goal' }), TRANSCRIPT));
  const a1 = r.map.nodes.find((n) => n.id === 'argument:A1');
  assert.equal(a1.fallacies.some((f) => f.code === 'equivocation'), false);
  assert.ok(r.map.nodes.filter((n) => n.kind === 'term').every((n) => !n.equivocal));
});

test('SENSE-006 an equivocation a person annotated and the evaluator also detects is listed once, as detected, with the person\'s note', () => {
  const text = `${proposalToCase(checkProposal(proposal(), TRANSCRIPT))}\nfallacy A1 equivocation [inference, weakens, philosopher]: 'end' shifts from goal to stopping point.\n`;
  const r = compose(text);
  const eq = r.map.nodes.find((n) => n.id === 'argument:A1').fallacies.filter((f) => f.code === 'equivocation');
  assert.equal(eq.length, 1);
  assert.equal(eq[0].source, 'detected');
  assert.equal(eq[0].note, "'end' shifts from goal to stopping point.");
});

test('SENSE-007 an equivocating argument does not stand: it is rejected before attacks are weighed, so its conclusion is not established, and the reason names both definitions', () => {
  const r = acceptProposal(checkProposal(proposal(), TRANSCRIPT));
  assert.equal(r.map.nodes.find((n) => n.id === 'argument:A1').label, 'defeated');
  assert.equal(r.map.nodes.find((n) => n.id === 'claim:C3').standing, 'defeated');
  const why = r.evaluation.derivation['argument:A1'];
  assert.equal(why.round, 0);
  assert.match(why.reason, /equivocates: 'end'/);
  assert.match(why.reason, /the goal or purpose a thing aims at/);
  const w1 = r.diagnostics.find((d) => d.code === 'W001');
  assert.match(w1.message, /"the point at which a thing stops"/);
  // One sense throughout: the argument is judged on its form alone, as before.
  const same = acceptProposal(checkProposal(proposal({ secondSense: 'end-goal' }), TRANSCRIPT));
  assert.notEqual(same.evaluation.derivation['argument:A1']?.reason?.startsWith('it equivocates'), true);
});
