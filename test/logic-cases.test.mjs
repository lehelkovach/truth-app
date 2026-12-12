import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compose } from '../src/services/compose.mjs';

// Proof by cases (disjunction elimination) in the native evaluator.
// Before this, a valid dilemma was reported LOGIC_NOT_ENTAILED.
const head = `issue: Does the conclusion follow?
thesis: C9
party p: Proponent
predicate a (a)
predicate b (b)
predicate c (c)
predicate m (m)
predicate g (g)
entity e (e)
`;
const logicCodes = (text, target) => compose(text).diagnostics.filter((d) => d.target === target && /^LOGIC_/.test(d.code)).map((d) => d.code);
const diag = (text, target, code) => compose(text).diagnostics.find((d) => d.target === target && d.code === code);

test('LOGIC-008 proof by cases: A or B, A -> G, B -> G entails G, and the proof names the cases', () => {
  const text = `${head}
C1 [certain, p]: a or b
  logic: a(e) | b(e)
C2 [certain, p]: a gives g
  logic: a(e) -> g(e)
C3 [certain, p]: b gives g
  logic: b(e) -> g(e)
C9 [certain, derived, p]: g
  logic: g(e)
A1 [deductive, p]: C1, C2, C3 => C9
`;
  assert.deepEqual(logicCodes(text, 'argument:A1'), ['LOGIC_ENTAILED']);
  const d = diag(text, 'argument:A1', 'LOGIC_ENTAILED');
  const rules = (d.explanation?.proof ?? []).map((s) => s.rule);
  assert.ok(rules.includes('proof_by_cases'), JSON.stringify(d.explanation));
  assert.equal(rules.filter((r) => r === 'case_assumption').length, 2);
});

test('LOGIC-009 a case that does not reach the conclusion blocks it', () => {
  const text = `${head}
C1 [certain, p]: a or b
  logic: a(e) | b(e)
C2 [certain, p]: a gives g
  logic: a(e) -> g(e)
C9 [certain, derived, p]: g
  logic: g(e)
A1 [deductive, p]: C1, C2 => C9
`;
  assert.deepEqual(logicCodes(text, 'argument:A1'), ['LOGIC_NOT_ENTAILED']);
});

test('LOGIC-010 three cases, one through a chain of rules', () => {
  const text = `${head}
C1 [certain, p]: a or b or c
  logic: a(e) | b(e) | c(e)
C2 [certain, p]: a gives g
  logic: a(e) -> g(e)
C3 [certain, p]: b gives m
  logic: b(e) -> m(e)
C4 [certain, p]: m gives g
  logic: m(e) -> g(e)
C5 [certain, p]: every c is g
  logic: forall x: c(x) -> g(x)
C9 [certain, derived, p]: g
  logic: g(e)
A1 [deductive, p]: C1, C2, C3, C4, C5 => C9
`;
  assert.deepEqual(logicCodes(text, 'argument:A1'), ['LOGIC_ENTAILED']);
});

test('LOGIC-011 a case the premises rule out is closed (disjunctive syllogism)', () => {
  const text = `${head}
C1 [certain, p]: a or b
  logic: a(e) | b(e)
C2 [certain, p]: not a
  logic: ~a(e)
C3 [certain, p]: b gives g
  logic: b(e) -> g(e)
C9 [certain, derived, p]: g
  logic: g(e)
A1 [deductive, p]: C1, C2, C3 => C9
`;
  assert.deepEqual(logicCodes(text, 'argument:A1'), ['LOGIC_ENTAILED']);
});

test('LOGIC-012 inconsistent premises do not prove anything by cases', () => {
  const text = `${head}
C1 [certain, p]: a or b
  logic: a(e) | b(e)
C2 [certain, p]: not a
  logic: ~a(e)
C3 [certain, p]: not b
  logic: ~b(e)
C9 [certain, derived, p]: g
  logic: g(e)
A1 [deductive, p]: C1, C2, C3 => C9
`;
  assert.ok(!logicCodes(text, 'argument:A1').includes('LOGIC_ENTAILED'));
});
