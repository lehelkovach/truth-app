import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCategorical, analyzeSyllogism, analyzeForms, VALID_FORMS, CONDITIONAL_FORMS } from '../src/logic/syllogism.mjs';
import { compose } from '../src/services/compose.mjs';
import { loadFixture } from '../src/adapters/local-fixture-store.mjs';
import { fixture, root } from './helpers.mjs';

const syl = (p1, p2, c) => analyzeSyllogism({ premises: [p1, p2], conclusion: c });
const codes = (r) => r.fallacies.map((f) => f.code);

test('SYL-001 the four categorical forms and singular statements parse; other sentences do not', () => {
  assert.deepEqual(pick(parseCategorical('All men are mortal.')), { form: 'A', subject: 'man', predicate: 'mortal', quantifier: 'explicit' });
  assert.deepEqual(pick(parseCategorical('Every mammal is warm-blooded')), { form: 'A', subject: 'mammal', predicate: 'warm-blooded', quantifier: 'explicit' });
  assert.deepEqual(pick(parseCategorical('No reptiles are mammals')), { form: 'E', subject: 'reptile', predicate: 'mammal', quantifier: 'explicit' });
  assert.deepEqual(pick(parseCategorical('Some birds are pets')), { form: 'I', subject: 'bird', predicate: 'pet', quantifier: 'explicit' });
  assert.deepEqual(pick(parseCategorical("Some birds aren't flyers")), { form: 'O', subject: 'bird', predicate: 'flyer', quantifier: 'explicit' });
  assert.deepEqual(pick(parseCategorical('Socrates is a man')), { form: 'A', subject: 'socrates', predicate: 'man', quantifier: 'singular' });
  assert.deepEqual(pick(parseCategorical('Socrates is not a god')), { form: 'E', subject: 'socrates', predicate: 'god', quantifier: 'singular' });
  assert.deepEqual(pick(parseCategorical('Whales are mammals')), { form: 'A', subject: 'whale', predicate: 'mammal', quantifier: 'implicit' });
  assert.equal(parseCategorical('Hermione has fur'), null);
  assert.equal(parseCategorical('All that glitters is not gold'), null, '"all … not" is ambiguous between E and O, so it is not guessed');
});
const pick = (p) => p && { form: p.form, subject: p.subject, predicate: p.predicate, quantifier: p.quantifier };

test('SYL-002 Barbara: mood, figure, name, terms and a valid verdict', () => {
  const r = syl('All men are mortal', 'Socrates is a man', 'Socrates is mortal');
  assert.equal(r.applicable, true);
  assert.equal(r.form, 'AAA-1');
  assert.equal(r.name, 'Barbara');
  assert.equal(r.validity, 'valid');
  assert.deepEqual(r.terms, { major: 'mortal', minor: 'socrates', middle: 'man' });
  assert.deepEqual(r.fallacies, []);
  // Premise order does not matter: the major premise is the one holding the conclusion's predicate.
  const swapped = syl('Socrates is a man', 'All men are mortal', 'Socrates is mortal');
  assert.equal(swapped.form, 'AAA-1');
  assert.equal(swapped.majorPremise, 1);
});

test('SYL-003 invalid forms are named by the rule they break', () => {
  assert.deepEqual(codes(syl('All dogs are mammals', 'All cats are mammals', 'All cats are dogs')), ['undistributed_middle']);
  assert.deepEqual(codes(syl('All dogs are mammals', 'No cats are dogs', 'No cats are mammals')), ['illicit_major']);
  assert.deepEqual(codes(syl('All tigers are mammals', 'All mammals are animals', 'All animals are tigers')), ['illicit_minor']);
  assert.deepEqual(codes(syl('No fish are mammals', 'Some dogs are not fish', 'Some dogs are not mammals')), ['exclusive_premises']);
  assert.deepEqual(codes(syl('No fish are mammals', 'All trout are fish', 'All trout are mammals')), ['affirmative_from_negative']);
  assert.ok(codes(syl('All trout are fish', 'All fish are swimmers', 'Some swimmers are not trout')).includes('negative_from_affirmatives'));
  const r = syl('All dogs are mammals', 'All cats are mammals', 'All cats are dogs');
  assert.equal(r.validity, 'invalid');
  assert.equal(r.form, 'AAA-2');
  assert.equal(r.name, null);
  assert.match(r.fallacies[0].message, /mammal/);
});

test('SYL-004 over all 256 moods and figures the rules agree with the traditional tables: 15 valid, 9 more valid only with existential import', () => {
  const valid = [];
  const conditional = [];
  for (const figure of [1, 2, 3, 4]) for (const a of 'AEIO') for (const b of 'AEIO') for (const c of 'AEIO') {
    const r = analyzeForms({ mood: a + b + c, figure });
    if (r.validity === 'valid') valid.push(r.form);
    if (r.validity === 'conditionally_valid') conditional.push(r.form);
  }
  assert.deepEqual(valid.sort(), Object.keys(VALID_FORMS).sort());
  assert.deepEqual(conditional.sort(), Object.keys(CONDITIONAL_FORMS).sort());
  assert.equal(valid.length, 15);
  assert.equal(conditional.length, 9);
});

test('SYL-005 a particular conclusion from two universals needs something to exist, and says which term', () => {
  const r = syl('All mammals are animals', 'All cats are mammals', 'Some cats are animals');
  assert.equal(r.validity, 'conditionally_valid');
  assert.equal(r.form, 'AAI-1');
  assert.equal(r.existentialImport.term, 'cat');
  assert.deepEqual(codes(r), ['existential']);
  // A named individual exists, so the same shape through a singular middle term is simply valid.
  const s = syl('Socrates is a man', 'Socrates is a Greek', 'Some Greeks are men');
  assert.equal(s.form, 'AAI-3');
  assert.equal(s.validity, 'valid');
});

test('SYL-006 four terms is reported for review, and unrelated sentences are not treated as a syllogism', () => {
  const r = syl('All banks are financial institutions', 'All river edges are banks of rivers', 'All river edges are financial institutions');
  assert.equal(r.applicable, false);
  assert.equal(r.reason, 'four_terms');
  assert.equal(r.terms.length, 4);
  const n = syl('Hermione has fur', 'All men are mortal', 'Socrates is mortal');
  assert.equal(n.applicable, false);
  assert.equal(n.reason, 'not_categorical');
  const u = syl('All cats are mammals', 'Paris is a city', 'Some wine is red');
  assert.equal(u.reason, 'not_a_syllogism');
});

const CASE = `issue: Which of these follow?
thesis: C3

C1 [certain, definition]: All men are mortal.
C2 [certain, evidence]: Socrates is a man.
  source: Plato | https://example.org/phaedo
C3 [certain, derived]: Socrates is mortal.
C4 [certain, definition]: All dogs are mammals.
C5 [certain, definition]: All cats are mammals.
C6 [certain, derived]: All cats are dogs.
C7 [certain, derived]: Some cats are mammals.
C8 [probable, derived]: Socrates is wise.

A1 [deductive]: C1, C2 => C3
A2 [deductive]: C4, C5 => C6
A3 [inductive]: C4, C5 => C6
A4 [deductive]: C1, C2 => C8
A5 [deductive]: C1, C4 => C7
`;

test('SYL-007 the composer marks a valid syllogism green and an invalid one red on its own line, with the fallacy named', () => {
  const r = compose(CASE);
  assert.equal(r.ok, true);
  const lines = CASE.split('\n');
  const of = (target) => r.diagnostics.filter((d) => d.target === target && d.code.startsWith('SYLLOGISM'));
  const [a1] = of('argument:A1');
  assert.equal(a1.code, 'SYLLOGISM_VALID');
  assert.equal(a1.state, 'green');
  assert.match(a1.message, /AAA-1/);
  assert.match(a1.message, /Barbara/);
  assert.match(lines[a1.line.line - 1], /^A1 /);
  const [a2] = of('argument:A2');
  assert.equal(a2.code, 'SYLLOGISM_INVALID');
  assert.equal(a2.state, 'red');
  assert.match(a2.message, /undistributed middle/i);
  assert.match(lines[a2.line.line - 1], /^A2 /);
  assert.ok(a2.explanation.options.length > 0);
  // The same form under a non-deductive scheme is a note for review, not an error.
  assert.equal(of('argument:A3')[0].state, 'yellow');
  // The conclusion brings in a term no premise has: four terms, for review.
  assert.equal(of('argument:A4')[0].code, 'SYLLOGISM_FOUR_TERMS');
  assert.equal(of('argument:A4')[0].state, 'yellow');
  assert.match(of('argument:A4')[0].message, /"wise"/);
  // Sentences that do not line up at all: no verdict, no noise.
  assert.deepEqual(of('argument:A5'), []);
  assert.equal(r.evaluation.syllogisms['argument:A1'].form, 'AAA-1');
});

test('SYL-008 soundness is validity plus the standing of the premises in the case, kept apart from validity', () => {
  const r = compose(CASE);
  const s = r.evaluation.syllogisms;
  assert.equal(s['argument:A1'].soundness.status, 'sound');
  assert.equal(s['argument:A2'].soundness.status, 'unsound');
  assert.match(s['argument:A2'].soundness.reason, /form/);
  // Defeat a premise of the valid argument: still valid, no longer sound.
  const attacked = compose(`${CASE}
C9 [certain, evidence]: The record of the trial names another man.
  source: Record | https://example.org/record
C10 [certain, derived]: Socrates is not a man.
B1 [deductive]: C9 => C10
B1 undermines A1 at C2: the premise is denied
`);
  assert.equal(attacked.ok, true, JSON.stringify(attacked.diagnostics.filter((d) => d.state === 'red' && !d.code.startsWith('SYL')).map((d) => d.message)));
  const a1 = attacked.evaluation.syllogisms['argument:A1'];
  assert.equal(a1.validity, 'valid');
  assert.notEqual(a1.soundness.status, 'sound');
});

test('SYL-009 existing fixtures: hermione A1 is recognised as Barbara, and the prose arguments of ai-risk raise no syllogism verdicts', async () => {
  const h = await loadFixture(fixture('hermione'));
  const hr = h.store.evaluate(h.commits.at(-1).id).result;
  assert.equal(hr.syllogisms['argument:A1'].form, 'AAA-1');
  assert.equal(hr.syllogisms['argument:A2'], undefined);
  const a = await loadFixture(fixture('ai-risk'));
  const ar = a.store.evaluate(a.commits.at(-1).id).result;
  assert.deepEqual(ar.diagnostics.filter((d) => d.code.startsWith('SYLLOGISM') && d.state === 'red'), []);
});

test('SYL-010 the syllogisms fixture replays, and `truth syllogism` checks three sentences from the terminal', async () => {
  const f = await loadFixture(fixture('syllogisms'));
  const r = f.store.evaluate(f.commits.at(-1).id).result;
  const forms = Object.fromEntries(Object.entries(r.syllogisms).map(([k, v]) => [k.split(':')[1], `${v.form} ${v.validity}`]));
  assert.equal(forms.A1, 'AAA-1 valid');
  assert.equal(forms.A2, 'AAA-2 invalid');
  assert.ok(Object.values(forms).some((v) => v.endsWith('conditionally_valid')));
  const text = readFileSync(join(fixture('syllogisms'), 'source', 'case.truth'), 'utf8');
  assert.equal(compose(text).ok, true);
  const cli = (...args) => { try { return { code: 0, out: execFileSync('node', [join(root, 'src', 'cli.mjs'), 'syllogism', ...args], { encoding: 'utf8' }) }; } catch (e) { return { code: e.status, out: e.stdout }; } };
  const ok = cli('All men are mortal', 'Socrates is a man', 'Socrates is mortal');
  assert.equal(ok.code, 0);
  assert.match(ok.out, /valid\s+AAA-1 Barbara/);
  const bad = cli('All dogs are mammals', 'All cats are mammals', 'All cats are dogs');
  assert.equal(bad.code, 1);
  assert.match(bad.out, /invalid\s+AAA-2/);
  assert.match(bad.out, /undistributed middle/i);
});
