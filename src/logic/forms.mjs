/**
 * Argument forms beyond the categorical syllogism.
 *
 * Propositional: sentences built with if/then, or and not are read into
 * formulas over atomic sentences, and validity is decided by truth table.
 * The traditional forms are named (modus ponens, modus tollens, hypothetical
 * and disjunctive syllogism) and so are the formal fallacies (affirming the
 * consequent, denying the antecedent, affirming a disjunct). An invalid form
 * comes with a counterexample: an assignment that makes every premise true
 * and the conclusion false.
 *
 * Inductive: a statistical syllogism ("Most S are P; a is S; so a is P") and
 * a generalization from a sample ("N of M sampled S are P; so most S are P")
 * are rated strong / moderate / weak with the reason and the critical
 * questions the text leaves open. They are never called valid, and the
 * rating is not a probability.
 *
 * Reading is narrow on purpose. Atoms match only as the same words; "or" is
 * inclusive; "and" is not split; negation is read from "not" after a common
 * auxiliary or "it is not the case that". What cannot be read gets no verdict.
 */

import { analyzeSyllogism, normalizeTerm, parseCategorical } from './syllogism.mjs';

export const PROPOSITIONAL_EVALUATOR_ID = 'forms.propositional';
export const INDUCTIVE_EVALUATOR_ID = 'forms.inductive';
export const FORMS_EVALUATOR_VERSION = '0.1.0';

export const FORM_NAMES = Object.freeze({
  modus_ponens: 'Modus ponens', modus_tollens: 'Modus tollens', hypothetical_syllogism: 'Hypothetical syllogism', disjunctive_syllogism: 'Disjunctive syllogism',
  affirming_the_consequent: 'Affirming the consequent', denying_the_antecedent: 'Denying the antecedent', affirming_a_disjunct: 'Affirming a disjunct'
});

const atom = (text) => ({ op: 'atom', text });
const not = (of) => (of.op === 'not' ? of.of : { op: 'not', of });
const clean = (s) => String(s).toLowerCase().replace(/[’]/g, "'").replace(/[.!?;,]+$/g, '').replace(/\s+/g, ' ').trim();
const AUX = 'is|are|was|were|will|can|has|have|does|do|did|should|would|could|must';

function literal(text) {
  let s = clean(text).replace(/^then\s+/, '');
  let m;
  if ((m = /^(?:it is not the case that|it is false that|it is not true that)\s+(.+)$/.exec(s))) return not(literal(m[1]));
  s = s.replace(/\bcannot\b/g, 'can not').replace(/\bcan't\b/g, 'can not').replace(/\bwon't\b/g, 'will not').replace(new RegExp(`\\b(${AUX})n't\\b`, 'g'), '$1 not');
  const neg = new RegExp(`\\b(${AUX})\\s+not\\b`);
  if (neg.test(s)) return not(atom(s.replace(neg, '$1')));
  return atom(s);
}

/** One sentence as a propositional formula over atomic sentences. */
export function parseProposition(text) {
  const s = clean(String(text).replace(/^\s*(?:therefore|so|hence|thus)[,:]?\s+/i, ''));
  let m;
  if ((m = /^if\s+(.+?)(?:,\s*then\s+|\s+then\s+|,\s+)(.+)$/.exec(s))) return { op: 'if', left: disjunction(m[1]), right: disjunction(m[2]) };
  if ((m = /^(.+?)\s+only if\s+(.+)$/.exec(s))) return { op: 'if', left: disjunction(m[1]), right: disjunction(m[2]) };
  if (!/^if\b/.test(s) && (m = /^(.+?)\s+if\s+(.+)$/.exec(s))) return { op: 'if', left: disjunction(m[2]), right: disjunction(m[1]) };
  return disjunction(s);
}

function disjunction(s) {
  const m = /^(?:either\s+)?(.+?)\s+or\s+(.+)$/.exec(clean(s));
  if (m && (/^either\s/.test(clean(s)) || /\b(is|are|was|were|did|does|do|will|can|has|have)\b/.test(m[2]))) return { op: 'or', left: literal(m[1]), right: literal(m[2]) };
  return literal(s);
}

const atomsOf = (f, out = new Set()) => { if (f.op === 'atom') out.add(f.text); else if (f.op === 'not') atomsOf(f.of, out); else { atomsOf(f.left, out); atomsOf(f.right, out); } return out; };
const holds = (f, v) => (f.op === 'atom' ? v[f.text] : f.op === 'not' ? !holds(f.of, v) : f.op === 'or' ? holds(f.left, v) || holds(f.right, v) : !holds(f.left, v) || holds(f.right, v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const renderFormula = (f) => (f.op === 'atom' ? f.text : f.op === 'not' ? `not (${renderFormula(f.of)})` : f.op === 'or' ? `${renderFormula(f.left)} or ${renderFormula(f.right)}` : `if ${renderFormula(f.left)} then ${renderFormula(f.right)}`);

function nameTwoPremiseForm(p, c) {
  for (const [a, b] of [[p[0], p[1]], [p[1], p[0]]]) {
    if (a.op === 'if') {
      if (same(b, a.left) && same(c, a.right)) return 'modus_ponens';
      if (same(b, not(a.right)) && same(c, not(a.left))) return 'modus_tollens';
      if (same(b, a.right) && same(c, a.left)) return 'affirming_the_consequent';
      if (same(b, not(a.left)) && same(c, not(a.right))) return 'denying_the_antecedent';
      if (b.op === 'if' && c.op === 'if' && same(a.right, b.left) && same(c.left, a.left) && same(c.right, b.right)) return 'hypothetical_syllogism';
    }
    if (a.op === 'or') {
      if ((same(b, not(a.left)) && same(c, a.right)) || (same(b, not(a.right)) && same(c, a.left))) return 'disjunctive_syllogism';
      if ((same(b, a.left) && same(c, not(a.right))) || (same(b, a.right) && same(c, not(a.left)))) return 'affirming_a_disjunct';
    }
  }
  return null;
}

const FALLACY_WHY = {
  affirming_the_consequent: 'from "if P then Q" and Q, P does not follow: Q can hold for another reason',
  denying_the_antecedent: 'from "if P then Q" and not P, not Q does not follow: Q can hold for another reason',
  affirming_a_disjunct: 'from "P or Q" and P, not Q does not follow: "or" allows both'
};

/** Validity of an argument built from if/then, or and not, by truth table. */
export function analyzePropositional({ premises, conclusion }) {
  const base = { evaluator: PROPOSITIONAL_EVALUATOR_ID, evaluatorVersion: FORMS_EVALUATOR_VERSION };
  if (!Array.isArray(premises) || !premises.length) return { applicable: false, reason: 'no_premises', ...base };
  const p = premises.map(parseProposition);
  const c = parseProposition(conclusion);
  if (![...p, c].some((f) => f.op === 'if' || f.op === 'or')) return { applicable: false, reason: 'no_connective', ...base };
  const premiseAtoms = new Set(p.flatMap((f) => [...atomsOf(f)]));
  if (![...atomsOf(c)].every((a) => premiseAtoms.has(a))) return { applicable: false, reason: 'unconnected_conclusion', ...base };
  const atoms = [...new Set([...premiseAtoms, ...atomsOf(c)])];
  if (atoms.length > 12) return { applicable: false, reason: 'too_many_atoms', ...base };
  let counterexample = null;
  for (let i = 0; i < 2 ** atoms.length && !counterexample; i += 1) {
    const v = Object.fromEntries(atoms.map((a, k) => [a, Boolean((i >> (atoms.length - 1 - k)) & 1)]));
    if (p.every((f) => holds(f, v)) && !holds(c, v)) counterexample = v;
  }
  const validity = counterexample ? 'invalid' : 'valid';
  const named = p.length === 2 ? nameTwoPremiseForm(p, c) : null;
  const isFallacy = named && named in FALLACY_WHY;
  return {
    applicable: true, family: 'propositional', validity,
    form: named && !isFallacy && validity === 'valid' ? named : null,
    name: named && !isFallacy && validity === 'valid' ? FORM_NAMES[named] : null,
    fallacy: validity === 'invalid' ? (isFallacy ? { code: named, name: FORM_NAMES[named], message: FALLACY_WHY[named] } : { code: 'non_sequitur', name: 'Non sequitur', message: 'the premises can all be true while the conclusion is false' }) : null,
    counterexample, atoms, formulas: { premises: p.map(renderFormula), conclusion: renderFormula(c) }, ...base
  };
}

const QUANT = /^(almost all|nearly all|the vast majority of|the majority of|most|many|some|a few|few|(\d+(?:\.\d+)?)\s*(?:%|percent)\s+of)\s+(?:the\s+)?(.+?)\s+(?:are|is)\s+(.+)$/i;
const SAMPLE = /^(\d+)\s+(?:of|out of)\s+(?:the\s+)?(\d+)\s+(?:(?:observed|sampled|surveyed|tested|examined|polled|studied)\s+)?(.+?)\s+(?:are|were|is|was)\s+(.+)$/i;
const hedgeOff = (s) => clean(s).replace(/^(?:so|therefore|hence|thus)[,:]?\s+/, '').replace(/\b(?:probably|likely|very likely|almost certainly)\s+/g, '').replace(/^it is (?:likely|probable) that\s+/, '');

/** Strength of a statistical syllogism or a generalization from a sample. */
export function analyzeInductive({ premises, conclusion }) {
  const base = { evaluator: INDUCTIVE_EVALUATOR_ID, evaluatorVersion: FORMS_EVALUATOR_VERSION };
  if (!Array.isArray(premises) || !premises.length) return { applicable: false, reason: 'no_premises', ...base };
  const concl = parseCategorical(hedgeOff(conclusion));
  // Generalization from a sample: N of M sampled S are P ⊢ all / most S are P.
  const samples = premises.map((t) => SAMPLE.exec(clean(t))).filter(Boolean);
  if (samples.length === 1 && premises.length === 1) {
    const [, nRaw, mRaw, s, pTerm] = samples[0];
    const [n, m] = [Number(nRaw), Number(mRaw)];
    const cq = QUANT.exec(hedgeOff(conclusion));
    const target = cq ? { word: cq[1].toLowerCase(), subject: normalizeTerm(cq[3]), predicate: normalizeTerm(cq[4]) } : concl && concl.form === 'A' && !concl.singular ? { word: 'all', subject: concl.subject, predicate: concl.predicate } : null;
    if (target && m > 0 && n <= m && target.subject === normalizeTerm(s) && target.predicate === normalizeTerm(pTerm)) {
      const share = n / m;
      const questions = ['Is the sample representative of the whole group, or drawn from one place, time or kind?', 'How was the sample chosen?', 'Is there a known case that goes the other way?'];
      const out = { applicable: true, family: 'generalization', sample: { positive: n, size: m }, target: target.word, questions, fallacy: null, ...base };
      if (target.word === 'all' && n < m) return { ...out, strength: 'weak', reason: `${m - n} of the ${m} sampled already go the other way, so "all" is contradicted by the sample itself` };
      if (/^(most|the majority of|almost all|nearly all|the vast majority of)$/.test(target.word) && share <= 0.5) return { ...out, strength: 'weak', reason: `only ${n} of ${m} sampled, which is not more than half` };
      if (m < 30) return { ...out, strength: 'weak', reason: `a sample of ${m} is too small to carry a claim about the whole group`, fallacy: { code: 'hasty_generalization', name: 'Hasty generalization', message: `generalizing from ${m} cases` } };
      return { ...out, strength: 'moderate', reason: `${n} of ${m} sampled supports the conclusion; it is rated no higher because the text does not say the sample is representative` };
    }
  }
  // Statistical syllogism: Q of S are P; a is S ⊢ a is P.
  if (premises.length === 2 && concl) {
    for (const [gi, si] of [[0, 1], [1, 0]]) {
      const g = QUANT.exec(clean(premises[gi]));
      const single = parseCategorical(premises[si]);
      if (!g || !single || !single.singular || single.form !== 'A') continue;
      const [S, P] = [normalizeTerm(g[3]), normalizeTerm(g[4])];
      if (single.predicate !== S || concl.subject !== single.subject || concl.predicate !== P) continue;
      const word = g[2] ? `${g[2]}%` : g[1].toLowerCase();
      const pct = g[2] ? Number(g[2]) : null;
      const level = pct !== null ? (pct >= 90 ? 3 : pct > 50 ? 2 : 1) : /^(almost all|nearly all|the vast majority of)$/.test(word) ? 3 : /^(most|the majority of)$/.test(word) ? 2 : 1;
      const negative = concl.form === 'E';
      const low = pct !== null ? pct <= 10 : /^(a few|few)$/.test(word);
      const strength = negative ? (low ? 'strong' : level === 1 ? 'moderate' : 'weak') : ['weak', 'moderate', 'strong'][level - 1];
      const reason = strength === 'strong' ? `"${word}" puts nearly every ${S} ${negative ? 'outside' : 'inside'} "${P}"` : strength === 'moderate' ? `"${word}" says more than half but leaves many exceptions` : `"${word}" does not say that more than half of ${S} are ${P}, so the individual case gets little support`;
      return {
        applicable: true, family: 'statistical_syllogism', strength, reason, quantifier: word, terms: { individual: single.subject, reference: S, attribute: P }, fallacy: null,
        questions: [`Is ${single.subject} a typical ${S}, or is something known about it that sets it apart?`, `Is "${S}" the right reference class, or does ${single.subject} belong to a narrower group with a different rate?`, `Where does the figure "${word}" come from?`],
        ...base
      };
    }
  }
  return { applicable: false, reason: 'not_inductive_form', ...base };
}

/** Which family an argument belongs to, and its verdict in that family's own terms. */
export function classifyArgument({ premises, conclusion }) {
  if (premises.length === 2) {
    const cat = analyzeSyllogism({ premises, conclusion });
    if (cat.applicable) return { kind: 'deductive', family: 'categorical', verdict: cat.validity, analysis: cat };
  }
  const ind = analyzeInductive({ premises, conclusion });
  if (ind.applicable) return { kind: 'inductive', family: ind.family, verdict: ind.strength, analysis: ind };
  const pr = analyzePropositional({ premises, conclusion });
  if (pr.applicable) return { kind: 'deductive', family: 'propositional', verdict: pr.validity, analysis: pr };
  return { kind: 'unclassified', family: null, verdict: null, analysis: null };
}
