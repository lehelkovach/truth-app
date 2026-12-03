import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseProposition, analyzePropositional, analyzeInductive, classifyArgument } from '../src/logic/forms.mjs';
import { compose } from '../src/services/compose.mjs';
import { loadFixture } from '../src/adapters/local-fixture-store.mjs';
import { fixture } from './helpers.mjs';

const prop = (c, ...p) => analyzePropositional({ premises: p, conclusion: c });
const ind = (c, ...p) => analyzeInductive({ premises: p, conclusion: c });

test('FORM-001 if/then, or and not are read from plain sentences; atoms are compared without case or punctuation', () => {
  assert.deepEqual(parseProposition('If it is raining, the ground is wet.'), { op: 'if', left: { op: 'atom', text: 'it is raining' }, right: { op: 'atom', text: 'the ground is wet' } });
  assert.deepEqual(parseProposition('If it is raining then the ground is wet'), parseProposition('The ground is wet if it is raining'));
  assert.deepEqual(parseProposition('The ground is not wet'), { op: 'not', of: { op: 'atom', text: 'the ground is wet' } });
  assert.deepEqual(parseProposition("The ground isn't wet"), parseProposition('It is not the case that the ground is wet'));
  assert.deepEqual(parseProposition('Either the butler did it or the maid did it'), { op: 'or', left: { op: 'atom', text: 'the butler did it' }, right: { op: 'atom', text: 'the maid did it' } });
  assert.deepEqual(parseProposition('Socrates is a man'), { op: 'atom', text: 'socrates is a man' });
});

test('FORM-002 the valid forms are judged valid and named', () => {
  const mp = prop('The ground is wet', 'If it is raining, the ground is wet', 'It is raining');
  assert.equal(mp.applicable, true);
  assert.equal(mp.validity, 'valid');
  assert.equal(mp.form, 'modus_ponens');
  assert.equal(mp.name, 'Modus ponens');
  assert.equal(prop('It is not raining', 'If it is raining, the ground is wet', 'The ground is not wet').form, 'modus_tollens');
  assert.equal(prop('If it is raining, the game is off', 'If it is raining, the ground is wet', 'If the ground is wet, the game is off').form, 'hypothetical_syllogism');
  assert.equal(prop('The maid did it', 'Either the butler did it or the maid did it', 'It is not the case that the butler did it').form, 'disjunctive_syllogism');
});

test('FORM-003 the formal fallacies are named, with an assignment that makes the premises true and the conclusion false', () => {
  const ac = prop('It is raining', 'If it is raining, the ground is wet', 'The ground is wet');
  assert.equal(ac.validity, 'invalid');
  assert.equal(ac.fallacy.code, 'affirming_the_consequent');
  assert.deepEqual(ac.counterexample, { 'it is raining': false, 'the ground is wet': true });
  const da = prop('The ground is not wet', 'If it is raining, the ground is wet', 'It is not raining');
  assert.equal(da.fallacy.code, 'denying_the_antecedent');
  const ad = prop('It is not the case that the maid did it', 'Either the butler did it or the maid did it', 'The butler did it');
  assert.equal(ad.fallacy.code, 'affirming_a_disjunct');
});

test('FORM-004 forms without a traditional name are still decided by the truth table', () => {
  const chain = prop('The game is off', 'If it is raining, the ground is wet', 'If the ground is wet, the game is off', 'It is raining');
  assert.equal(chain.validity, 'valid');
  assert.equal(chain.form, null);
  const bad = prop('It is raining', 'If it is raining, the ground is wet', 'If the ground is wet, the game is off', 'The game is off');
  assert.equal(bad.validity, 'invalid');
  assert.equal(bad.counterexample['it is raining'], false);
});

test('FORM-005 arguments with no connective, or whose conclusion shares nothing with the premises, get no propositional verdict', () => {
  assert.equal(prop('Socrates is mortal', 'All men are mortal', 'Socrates is a man').applicable, false);
  assert.equal(prop('The moon is cheese', 'If it is raining, the ground is wet', 'It is raining').reason, 'unconnected_conclusion');
});

test('IND-001 a statistical syllogism is rated by its quantifier, and is never called valid', () => {
  const strong = ind('Rex is friendly', '95% of labradors are friendly', 'Rex is a labrador');
  assert.equal(strong.applicable, true);
  assert.equal(strong.family, 'statistical_syllogism');
  assert.equal(strong.strength, 'strong');
  assert.equal(strong.validity, undefined);
  assert.equal(ind('Rex is friendly', 'Most labradors are friendly', 'Rex is a labrador').strength, 'moderate');
  const weak = ind('Rex is friendly', 'Some labradors are friendly', 'Rex is a labrador');
  assert.equal(weak.strength, 'weak');
  assert.match(weak.reason, /some/i);
  assert.ok(strong.questions.some((q) => /typical|reference class|other/i.test(q)));
});

test('IND-003 a term with a phrase after its head noun is the same term in singular and plural', () => {
  const a = ind('Dana is a stronger reader', 'Most pupils in the programme are stronger readers', 'Dana is a pupil in the programme');
  assert.equal(a.family, 'statistical_syllogism');
  assert.equal(a.strength, 'moderate');
  assert.equal(ind('Eli is a fluent reader', '95% of graduates of the programme are fluent readers', 'Eli is a graduate of the programme').strength, 'strong');
});

test('IND-002 a generalization from a sample is weak when the sample is small or contradicts the conclusion, and at most moderate while representativeness is unstated', () => {
  const hasty = ind('Most voters are undecided', '3 of 4 surveyed voters are undecided');
  assert.equal(hasty.family, 'generalization');
  assert.equal(hasty.strength, 'weak');
  assert.equal(hasty.fallacy.code, 'hasty_generalization');
  const ok = ind('Most swans are white', '480 of 500 sampled swans are white');
  assert.equal(ok.strength, 'moderate');
  assert.ok(ok.questions.some((q) => /representative/i.test(q)));
  const over = ind('All swans are white', '480 of 500 sampled swans are white');
  assert.equal(over.strength, 'weak');
  assert.match(over.reason, /20/);
});

test('FORM-006 classifyArgument picks the family: categorical, propositional or inductive, else unclassified', () => {
  assert.equal(classifyArgument({ premises: ['All men are mortal', 'Socrates is a man'], conclusion: 'Socrates is mortal' }).family, 'categorical');
  const p = classifyArgument({ premises: ['If it is raining, the ground is wet', 'The ground is wet'], conclusion: 'It is raining' });
  assert.equal(p.kind, 'deductive');
  assert.equal(p.family, 'propositional');
  assert.equal(p.verdict, 'invalid');
  const i = classifyArgument({ premises: ['Most labradors are friendly', 'Rex is a labrador'], conclusion: 'Rex is friendly' });
  assert.equal(i.kind, 'inductive');
  assert.equal(i.verdict, 'moderate');
  assert.equal(classifyArgument({ premises: ['Takeoff could be fast'], conclusion: 'We should pause' }).kind, 'unclassified');
});

const CASE = `issue: Which of these hold?
C1 [certain, assumption]: If it is raining, the ground is wet.
C2 [certain, assumption]: The ground is wet.
C3 [certain, derived]: It is raining.
C4 [certain, assumption]: It is raining.
C5 [certain, derived]: The ground is wet.
C6 [probable, assumption]: Most labradors are friendly.
C7 [certain, assumption]: Rex is a labrador.
C8 [probable, derived]: Rex is friendly.
C9 [certain, derived]: Rex is friendly.

A1 [deductive]: C1, C2 => C3
A2 [deductive]: C1, C4 => C5
A3 [inductive]: C6, C7 => C8
A4 [deductive]: C6, C7 => C9
`;

test('FORM-007 the composer marks each argument on its line: fallacy red with its counterexample, valid form green, inductive strength, and a deductive label on an inductive form', () => {
  const r = compose(CASE);
  assert.equal(r.ok, true, JSON.stringify(r.diagnostics.filter((d) => d.state === 'red').map((d) => d.message)));
  const lines = CASE.split('\n');
  const of = (t) => r.diagnostics.filter((d) => d.target === t && /^(FORM|INDUCTIVE|SCHEME)/.test(d.code));
  const a1 = of('argument:A1')[0];
  assert.equal(a1.code, 'FORM_INVALID');
  assert.equal(a1.state, 'red');
  assert.match(a1.message, /affirming the consequent/i);
  assert.deepEqual(a1.explanation.counterexample, { 'it is raining': false, 'the ground is wet': true });
  assert.match(lines[a1.line.line - 1], /^A1 /);
  assert.equal(of('argument:A2')[0].code, 'FORM_VALID');
  assert.match(of('argument:A2')[0].message, /modus ponens/i);
  const a3 = of('argument:A3')[0];
  assert.equal(a3.code, 'INDUCTIVE_MODERATE');
  assert.ok(a3.explanation.questions.length > 0);
  assert.ok(of('argument:A4').some((d) => d.code === 'SCHEME_MISMATCH' && d.state === 'yellow'));
  assert.equal(r.evaluation.forms['argument:A1'].family, 'propositional');
});

test('FORM-008 the prose arguments of the ai-risk fixture raise no red form verdicts', async () => {
  const a = await loadFixture(fixture('ai-risk'));
  const r = a.store.evaluate(a.commits.at(-1).id).result;
  assert.deepEqual(r.diagnostics.filter((d) => /^(FORM|INDUCTIVE)/.test(d.code) && d.state === 'red').map((d) => `${d.target} ${d.message}`), []);
});

test('FORM-009 the forms fixture replays with one of each verdict', async () => {
  const f = await loadFixture(fixture('forms'));
  const r = f.store.evaluate(f.commits.at(-1).id).result;
  const v = Object.fromEntries(Object.entries(r.forms).map(([k, F]) => [k.split(':')[1], F.kind === 'deductive' ? `${F.validity} ${F.form ?? F.fallacy?.code}` : `${F.strength} ${F.family}`]));
  assert.deepEqual(v, {
    A1: 'invalid affirming_the_consequent', A2: 'valid modus_ponens', A3: 'valid modus_tollens', A4: 'valid disjunctive_syllogism',
    A5: 'moderate statistical_syllogism', A6: 'moderate statistical_syllogism', A7: 'weak generalization', A8: 'moderate generalization', A9: 'weak generalization'
  });
  assert.deepEqual(r.syllogisms, {});
});

test('FORM-010 a deductive argument whose form is invalid does not support its conclusion, and does not defeat what it attacks', async () => {
  const r = compose(CASE);
  // A1 affirms the consequent: rejected for its form, so C3 has no standing support.
  assert.equal(r.evaluation.labels['argument:A1'], 'rejected');
  assert.match(r.evaluation.derivation['argument:A1'].reason, /form is invalid.*affirming the consequent/i);
  assert.equal(r.evaluation.claims['claim:C3'], 'defeated');
  assert.equal(r.map.nodes.find((n) => n.id === 'argument:A1').label, 'defeated');
  // A valid form and an inductive form are untouched.
  assert.equal(r.evaluation.labels['argument:A2'], 'accepted');
  assert.equal(r.evaluation.labels['argument:A3'], 'accepted');
  // An invalid syllogism called deductive is rejected; the same sentences offered as inductive are not.
  const s = compose('C1 [certain, definition]: All dogs are mammals.\nC2 [certain, definition]: All cats are mammals.\nC3 [certain, derived]: All cats are dogs.\nC4 [certain, derived]: All cats are dogs.\nA1 [deductive]: C1, C2 => C3\nA2 [inductive]: C1, C2 => C4\n');
  assert.equal(s.evaluation.labels['argument:A1'], 'rejected');
  assert.equal(s.evaluation.labels['argument:A2'], 'accepted');
  // The same holds when the verdict comes from the formal expressions (hermione A2, a non sequitur).
  const h = await loadFixture(fixture('hermione'));
  const hr = h.store.evaluate(h.commits.at(-1).id).result;
  assert.equal(hr.labels['argument:A2'], 'rejected');
  assert.match(hr.derivation['argument:A2'].reason, /does not follow/);
  assert.equal(hr.labels['argument:A1'], 'accepted');
  // An invalid rebuttal does not defeat a valid argument.
  const atk = compose('C1 [certain, assumption]: If it is raining, the ground is wet.\nC2 [certain, assumption]: It is raining.\nC3 [certain, derived]: The ground is wet.\nC4 [certain, assumption]: If the hose is on, the ground is wet.\nC5 [certain, derived]: The hose is on.\nA1 [deductive]: C1, C2 => C3\nB1 [deductive]: C4, C3 => C5\nB1 undercuts A1: wet ground has another cause\n');
  assert.equal(atk.evaluation.labels['argument:B1'], 'rejected');
  assert.equal(atk.evaluation.labels['argument:A1'], 'accepted');
});
