/**
 * G7c: informal fallacies proposed. The model may point at a fallacy in an
 * argument it mapped: a code from the catalogue, the words that commit it
 * (quoted, located in the transcript), why, and whether it is fatal (the
 * premises give the conclusion no support at all) or only weakens it. Like
 * every other unit it is a proposal; a person accepts it by keeping its line.
 * An accepted fatal fallacy rejects the inference before attacks are weighed,
 * as an invalid form or an equivocation does; one that weakens marks it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FALLACIES } from '../src/domain/fallacies.mjs';
import { checkProposal, proposalToCase, acceptProposal, EXTRACTION_SCHEMA, EXTRACTION_SYSTEM } from '../src/services/extract.mjs';
import { compose } from '../src/services/compose.mjs';

const TRANSCRIPT = `SPEAKER 1: Nothing is better than eternal happiness. Everyone agrees with that, right? My opponent cannot answer that, because frankly he failed his logic class in college. And most of my students passed the test, so all of them understood it.`;

function raw() {
  return {
    question: 'Can the opponent answer?', thesis: null, terms: [],
    claims: [
      { id: 'C1', text: 'Nothing is better than eternal happiness.', speaker: 'SPEAKER 1', basis: 'derived', modality: 'certain', kind: 'conceptual', terms: [] },
      { id: 'C2', text: 'Everyone agrees with that, right?', speaker: 'SPEAKER 1', basis: 'assumption', modality: 'certain', kind: 'empirical', terms: [] },
      { id: 'C3', text: 'My opponent cannot answer that', speaker: 'SPEAKER 1', basis: 'derived', modality: 'certain', kind: 'empirical', terms: [] },
      { id: 'C4', text: 'frankly he failed his logic class in college', speaker: 'SPEAKER 1', basis: 'assumption', modality: 'certain', kind: 'empirical', terms: [] },
      { id: 'C5', text: 'most of my students passed the test', speaker: 'SPEAKER 1', basis: 'evidence', modality: 'certain', kind: 'empirical', terms: [] },
      { id: 'C6', text: 'all of them understood it', speaker: 'SPEAKER 1', basis: 'derived', modality: 'certain', kind: 'empirical', terms: [] }
    ],
    arguments: [
      { id: 'A1', premises: ['C2'], conclusion: 'C1', scheme: 'inductive', title: 'Everyone agrees' },
      { id: 'A2', premises: ['C4'], conclusion: 'C3', scheme: 'abductive', title: 'He failed logic' },
      { id: 'A3', premises: ['C5'], conclusion: 'C6', scheme: 'inductive', title: 'Most passed' }
    ],
    attacks: [],
    fallacies: [
      { argument: 'A1', code: 'appeal_to_popularity', severity: 'fatal', quote: 'Everyone agrees with that', why: 'That many people agree is no reason the claim is true.' },
      { argument: 'A2', code: 'ad_hominem', severity: 'fatal', quote: 'he failed his logic class in college', why: 'A fact about the opponent says nothing about whether he can answer the argument.' },
      { argument: 'A3', code: 'hasty_generalization', severity: 'weakens', quote: 'most of my students passed the test, so all of them', why: '"Most" does not license "all".' },
      { argument: 'A9', code: 'ad_hominem', severity: 'fatal', quote: 'he failed', why: 'no such argument' },
      { argument: 'A2', code: 'being_rude', severity: 'fatal', quote: 'frankly', why: 'not in the catalogue' },
      { argument: 'A2', code: 'ad_hominem', severity: 'fatal', quote: 'he is a known liar', why: 'not said' }
    ]
  };
}

test('INF-001 the catalogue names the fallacies debates are full of, each with what it is and the test that tells it apart', () => {
  for (const code of ['ad_hominem', 'appeal_to_popularity', 'red_herring', 'appeal_to_emotion', 'genetic_fallacy', 'post_hoc', 'loaded_question', 'no_true_scotsman', 'composition', 'division', 'whataboutism', 'begging_the_question', 'false_equivalence', 'moving_the_goalposts', 'appeal_to_tradition', 'appeal_to_nature', 'anecdotal_evidence', 'cherry_picking', 'gish_gallop', 'personal_incredulity']) {
    const f = FALLACIES[code];
    assert.ok(f, code);
    assert.ok(f.category && f.definition.length > 20 && f.test.length > 10, code);
  }
});

test('INF-002 the schema asks for fallacies separately from the reasoning, each with the argument, a catalogue code, fatal or weakens, the quoted words and why', () => {
  const f = EXTRACTION_SCHEMA.properties.fallacies.items;
  assert.deepEqual(Object.keys(f.properties).sort(), ['argument', 'code', 'quote', 'severity', 'why']);
  assert.deepEqual(f.properties.severity.enum, ['fatal', 'weakens']);
  assert.ok(f.properties.code.enum.includes('ad_hominem'));
  assert.ok(!f.properties.code.enum.includes('equivocation'), 'equivocation is found from the term senses, not proposed');
  assert.match(EXTRACTION_SYSTEM, /fallac/i);
  assert.match(EXTRACTION_SYSTEM, /fatal/);
});

test('INF-003 a proposed fallacy is kept with the span of the words that commit it; one on a missing argument, outside the catalogue or quoting words nobody said is set aside with the reason', () => {
  const p = checkProposal(raw(), TRANSCRIPT);
  assert.deepEqual(p.fallacies.map((f) => [f.argument, f.code, f.severity]), [['A1', 'appeal_to_popularity', 'fatal'], ['A2', 'ad_hominem', 'fatal'], ['A3', 'hasty_generalization', 'weakens']]);
  const ad = p.fallacies[1];
  assert.equal(TRANSCRIPT.slice(ad.span.start, ad.span.end), 'he failed his logic class in college');
  const why = p.rejected.filter((r) => r.kind === 'fallacy').map((r) => r.reason);
  assert.deepEqual(why, ['argument_missing', 'unknown_fallacy', 'not_in_transcript']);
});

test('INF-004 in the case text a proposed fallacy is one line a person keeps (accepts) or deletes', () => {
  const text = proposalToCase(checkProposal(raw(), TRANSCRIPT));
  assert.match(text, /^fallacy A2 ad_hominem \[inference, fatal\]: A fact about the opponent says nothing about whether he can answer the argument\. \(quote: "he failed his logic class in college"\)$/m);
  assert.match(text, /^fallacy A3 hasty_generalization \[inference, weakens\]: /m);
  assert.equal(compose(text).ok, true);
});

test('INF-005 an accepted fatal fallacy rejects the inference before attacks are weighed, so its conclusion is not established; one that weakens leaves the label and marks the step', () => {
  const r = acceptProposal(checkProposal(raw(), TRANSCRIPT));
  const node = (id) => r.map.nodes.find((n) => n.id === id);
  assert.equal(node('argument:A2').label, 'defeated');
  assert.equal(node('claim:C3').standing, 'defeated');
  assert.match(r.evaluation.derivation['argument:A2'].reason, /ad hominem/);
  assert.equal(r.evaluation.derivation['argument:A2'].round, 0);
  assert.equal(node('argument:A1').label, 'defeated');
  const hasty = node('argument:A3');
  assert.notEqual(hasty.label, 'defeated');
  assert.equal(hasty.state === 'green', false, 'a weakness is not shown as holding');
  const f = node('argument:A2').fallacies.find((x) => x.code === 'ad_hominem');
  assert.equal(f.source, 'annotated');
  assert.equal(f.severity, 'fatal');
  assert.equal(f.name, 'ad hominem');
  assert.equal(node('argument:A2').state, 'red');
});

test('INF-006 deleting the line is rejecting the proposal: the same text without it judges the argument on its own', () => {
  const text = proposalToCase(checkProposal(raw(), TRANSCRIPT)).split('\n').filter((l) => !/^fallacy A2 /.test(l)).join('\n');
  const r = compose(text);
  assert.notEqual(r.evaluation.derivation['argument:A2']?.reason?.includes('ad hominem'), true);
  assert.equal(r.map.nodes.find((n) => n.id === 'argument:A2').fallacies.some((f) => f.code === 'ad_hominem'), false);
});
