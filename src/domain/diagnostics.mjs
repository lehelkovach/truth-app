/**
 * Diagnostics and status dimensions (spec v1.1 §8, §17).
 *
 * A diagnostic is a colour with a reason: `state` is green | yellow | red,
 * and `explanation` says what was detected, under which evaluator and scope,
 * what was checked, and what the user can do. Colour is diagnostic state,
 * never a truth label. Dimensions keep lifecycle, logical result, argument
 * state, evidence state, grounding state and parser state apart.
 */

import { unitsOfKind, liveRelations } from './truth-patch.mjs';
import { LABEL_WORD } from '../report/markdown.mjs';

const FINDING_STATE = {
  MODAL_OVERREACH: 'yellow', UNSOURCED_PREMISE: 'yellow', DERIVED_UNSUPPORTED: 'red', CIRCULAR: 'red', STANDOFF: 'yellow', UNCONTESTED: 'green', NO_WARRANT: 'yellow', UNKNOWN_FALLACY: 'yellow', W001: 'red', W002: 'yellow'
};

const REMEDY = {
  MODAL_OVERREACH: ['Lower the conclusion modality', 'Add a premise that supplies the probability', 'Challenge flag'],
  UNSOURCED_PREMISE: ['Add a source', 'Mark the claim as an assumption', 'Undermine it'],
  DERIVED_UNSUPPORTED: ['Add an argument for the claim', 'Change basis to assumption or evidence'],
  CIRCULAR: ['Break the chain by grounding one claim independently'],
  STANDOFF: ['Add an argument that attacks one side', 'Leave as contested'],
  UNCONTESTED: ['Attack it', 'Accept it'],
  NO_WARRANT: ['State why the premises support the conclusion'],
  W001: ['Change grounding so one sense is used throughout', 'Split the term into two claims', 'Fork definition'],
  W002: ['Re-ground the attacker to the target\'s sense', 'Record the attack as a definition dispute']
};

export function buildDiagnostics({ snapshot, evaluation, commitId }) {
  const scope = { commit: commitId ?? null };
  const out = [];
  let n = 0;
  const push = (d) => out.push({ id: `diag:${String(++n).padStart(3, '0')}`, scope, ...d });
  const argEval = `${evaluation.evaluator}@${evaluation.evaluatorVersion}`;
  // Argument labels
  for (const [id, label] of Object.entries(evaluation.labels)) {
    const d = evaluation.derivation[id];
    push({ target: id, code: `ARG_${label.toUpperCase()}`, state: label === 'accepted' ? 'green' : label === 'rejected' ? 'red' : 'yellow', evaluator: argEval, message: d.round === 0 ? `${id} ${LABEL_WORD[label]}: ${d.reason}` : `${id} ${LABEL_WORD[label]} under grounded semantics`, explanation: { detected: d.reason, why: d.round === 0 ? 'An argument offered as deductive whose form is decided invalid gives its conclusion no support and defeats nothing it attacks, whatever attacks are made on it.' : 'Grounded labelling: accepted when every attacker is rejected and every premise established; rejected when an attacker is accepted or a premise defeated; otherwise contested.', checked: d.attackers.length ? d.attackers : ['no attackers'], options: label === 'rejected' ? ['Attack the attacker', 'Undermine its premise', 'Revise the argument'] : ['Attack it'] } });
  }
  // Native logic per argument. When no claim in the snapshot has a formal
  // expression the evaluator simply does not apply; say so once.
  const formalClaims = Object.values(evaluation.logic?.claims ?? {}).filter((c) => c.result !== 'outside_coverage' || (c.reason && !c.reason.startsWith('no formal'))).length;
  const argLogic = Object.entries(evaluation.logic?.arguments ?? {});
  if (argLogic.length && formalClaims === 0) {
    const [, any] = argLogic[0];
    push({ target: null, code: 'LOGIC_NOT_APPLICABLE', state: 'yellow', evaluator: `${any.evaluator}@${any.evaluatorVersion}`, message: 'no claim carries a Logic IR expression, so entailment was not checked for any argument', explanation: { detected: 'zero formal claims', why: 'The native evaluator needs Logic IR on premises and conclusion. Informal arguments are still labelled by grounded argumentation above.', checked: [], options: ['Formalise a claim (logic: ...)', 'Ground its terms'] } });
  }
  for (const [id, L] of argLogic) {
    if (formalClaims === 0) break;
    const nat = `${L.evaluator}@${L.evaluatorVersion}`;
    if (L.result === 'entailed') push({ target: id, code: 'LOGIC_ENTAILED', state: 'green', evaluator: nat, message: `conclusion follows from the premises (${L.proof.length} steps)`, explanation: { detected: `${L.expression} evaluates true from ${L.checked.join(', ')}`, why: 'Forward chaining from the premises alone derived the conclusion.', checked: L.checked, proof: L.proof, options: ['Show proof', 'Challenge a premise'] } });
    else if (L.result === 'contradicted') push({ target: id, code: 'LOGIC_CONTRADICTED', state: 'red', evaluator: nat, message: 'the premises entail the negation of the conclusion', explanation: { detected: `${L.expression} evaluates false`, why: 'A negated fact or derivation of the negation was found among the premises.', checked: L.checked, proof: L.proof, options: ['Show proof', 'Revise the conclusion'] } });
    else if (L.result === 'not_entailed') push({ target: id, code: 'LOGIC_NOT_ENTAILED', state: 'red', evaluator: nat, message: `conclusion does not follow under ${nat}`, explanation: { detected: `${L.expression} is unknown from ${L.checked.join(', ')}`, why: 'Open world: the premises neither derive the conclusion nor its negation. This is a formal gap, not a claim that the conclusion is false.', checked: L.checked, missingCondition: L.missingCondition, options: ['Add premise', 'Show proof attempt', 'Challenge flag', 'Change evaluator'] } });
    else push({ target: id, code: 'LOGIC_OUTSIDE_COVERAGE', state: 'yellow', evaluator: nat, message: 'outside evaluator coverage', explanation: { detected: (L.missing ?? []).map((m) => `${m.claim}: ${m.reason}`).join('; '), why: 'The native evaluator only checks arguments whose premises and conclusion all have a valid, fully grounded Logic IR expression.', checked: L.checked, options: ['Formalise the claims', 'Ground the terms', 'Leave informal'] } });
  }
  // Categorical syllogisms: the form of the argument, read from its sentences.
  for (const [id, S] of Object.entries(evaluation.syllogisms ?? {})) {
    const syl = `${S.evaluator}@${S.evaluatorVersion}`;
    const checked = [...S.premises, S.conclusion];
    if (!S.applicable) {
      push({ target: id, code: 'SYLLOGISM_FOUR_TERMS', state: 'yellow', evaluator: syl, message: `four terms where a syllogism has three: ${S.unshared.map((t) => `"${t}"`).join(' and ')} each appear only once`, explanation: { detected: `terms: ${S.terms.map((t) => `"${t}"`).join(', ')}`, why: 'A categorical syllogism links two terms through one shared middle term. With four terms nothing connects the premises to the conclusion. If two of these are meant as the same term, word them the same.', checked, options: ['Word the shared term the same way', 'Add the premise that connects the terms', 'Leave informal'] } });
      continue;
    }
    const label = `${S.form}${S.name ? ` ${S.name}` : ''}`;
    const shape = `major "${S.terms.major}", minor "${S.terms.minor}", middle "${S.terms.middle}"`;
    const sound = S.soundness ? `${S.soundness.status}: ${S.soundness.reason}` : null;
    if (S.validity === 'valid') push({ target: id, code: 'SYLLOGISM_VALID', state: 'green', evaluator: syl, message: `valid syllogism ${label}; ${S.soundness.status === 'sound' ? 'sound in this case' : `soundness ${S.soundness.status}`}`, explanation: { detected: `${label} (${shape})`, why: 'The form passes every rule of distribution and quality, so the conclusion follows whenever the premises hold. Validity is about form only.', checked, soundness: sound, options: ['Challenge a premise'] } });
    else if (S.validity === 'conditionally_valid') push({ target: id, code: 'SYLLOGISM_CONDITIONAL', state: 'yellow', evaluator: syl, message: `syllogism ${label} is valid only if the term "${S.existentialImport.term}" has members`, explanation: { detected: `${label} (${shape})`, why: S.fallacies[0].message, checked, soundness: sound, options: [`Add a premise that the term "${S.existentialImport.term}" has members`, 'Weaken to a universal conclusion'] } });
    else {
      const deductive = S.scheme === 'deductive';
      push({ target: id, code: 'SYLLOGISM_INVALID', state: deductive ? 'red' : 'yellow', evaluator: syl, message: `invalid syllogism ${S.form}: ${S.fallacies.map((f) => f.name.toLowerCase()).join('; ')}${deductive ? '' : ` (declared ${S.scheme}, so this is a note: the form does not guarantee the conclusion)`}`, explanation: { detected: `${S.form} (${shape}): ${S.fallacies.map((f) => `${f.name}: ${f.message}`).join(' ')}`, why: 'The form breaks a rule every valid categorical syllogism obeys, so the premises can all be true while the conclusion is false. This is about form, not about whether the conclusion happens to be true.', checked, fallacies: S.fallacies, soundness: sound, options: ['Add or restate a premise', 'Weaken the conclusion', deductive ? 'Change the scheme if the argument is not meant to be deductive' : 'Leave as non-deductive'] } });
    }
  }
  // Propositional and inductive forms.
  for (const [id, F] of Object.entries(evaluation.forms ?? {})) {
    const ev = `${F.evaluator}@${F.evaluatorVersion}`;
    const checked = [...F.premises, F.conclusion];
    const deductive = F.scheme === 'deductive';
    if (F.kind === 'deductive') {
      const shape = `${F.formulas.premises.join('; ')} ⊢ ${F.formulas.conclusion}`;
      if (F.validity === 'valid') push({ target: id, code: 'FORM_VALID', state: 'green', evaluator: ev, message: `valid${F.name ? `: ${F.name.toLowerCase()}` : ' by truth table'}`, explanation: { detected: shape, why: 'No assignment of true and false to the atomic sentences makes every premise true and the conclusion false. Validity is about form only.', checked, options: ['Challenge a premise'] } });
      else push({ target: id, code: 'FORM_INVALID', state: deductive ? 'red' : 'yellow', evaluator: ev, message: `invalid: ${F.fallacy.name.toLowerCase()}`, explanation: { detected: `${shape}. ${F.fallacy.name}: ${F.fallacy.message}`, why: 'The premises can all be true while the conclusion is false; the counterexample shows one way.', checked, counterexample: F.counterexample, fallacies: [F.fallacy], options: ['Add the missing premise', 'Weaken the conclusion', 'Change the scheme if the argument is not meant to be deductive'] } });
    } else {
      const family = F.family.replace(/_/g, ' ');
      push({ target: id, code: `INDUCTIVE_${F.strength.toUpperCase()}`, state: F.strength === 'strong' ? 'green' : 'yellow', evaluator: ev, message: `${F.strength} inductive support (${family})${F.fallacy ? `: ${F.fallacy.name.toLowerCase()}` : ''}`, explanation: { detected: `${family}: ${F.reason}`, why: 'An inductive argument makes its conclusion more or less likely; it is never valid, and this rating is not a probability.', checked, questions: F.questions, ...(F.fallacy ? { fallacies: [F.fallacy] } : {}), options: ['Answer the open questions with a premise or a source', 'Weaken the conclusion'] } });
      if (deductive) push({ target: id, code: 'SCHEME_MISMATCH', state: 'yellow', evaluator: ev, message: `declared deductive, but the form is a ${family}: the premises can make the conclusion likely, not certain`, explanation: { detected: `scheme "deductive" on a ${family}`, why: 'A deductive argument claims the conclusion cannot be false if the premises are true. This form cannot deliver that.', checked, options: ['Change the scheme to inductive', 'Hedge the conclusion (probably …)', 'Replace the premise with a universal one, if it is true'] } });
    }
  }
  // Grounding per claim
  for (const [id, g] of Object.entries(evaluation.grounding ?? {})) {
    if (g.state === 'none') continue;
    const bad = g.terms.filter((t) => t.status !== 'resolved');
    push({ target: id, code: `GROUNDING_${g.state.toUpperCase()}`, state: g.state === 'resolved' ? 'green' : 'yellow', evaluator: 'grounding.exact@0.1.0', message: g.state === 'resolved' ? `all ${g.terms.length} terms grounded` : `${bad.map((t) => `'${t.symbol}' ${t.status}`).join(', ')}`, explanation: { detected: bad.length ? bad.map((t) => `${t.symbol}: ${t.status}${t.candidates?.length ? ` (${t.candidates.join(', ')})` : ''}`).join('; ') : 'every term maps to one concept', why: 'Terms resolve by exact label or alias only; ambiguity stops for review rather than being guessed.', checked: g.terms.map((t) => t.symbol), options: bad.length ? ['Choose a concept', 'Create a concept', 'Compare senses'] : ['Change grounding'] } });
  }
  // Structural findings
  for (const f of evaluation.findings) {
    const base = FINDING_STATE[f.code] ?? 'yellow';
    push({ target: f.argument ?? f.claim ?? null, code: f.code, state: f.severity === 'minor' && base === 'red' ? 'yellow' : f.severity === 'info' && base === 'red' ? 'yellow' : base, evaluator: f.code.startsWith('W00') ? 'grounding.exact@0.1.0' : argEval, message: f.message, explanation: { detected: f.message, why: WHY[f.code] ?? 'Structural check.', checked: f.senses ? f.senses.map((s) => `${s.label}: ${s.claims.join('/')}`) : [f.argument ?? f.claim].filter(Boolean), options: REMEDY[f.code] ?? [] } });
  }
  // Evidence per claim
  for (const c of unitsOfKind(snapshot, 'claim')) {
    if (c.basis !== 'evidence') continue;
    const srcs = (c.sourceRefs ?? []).map((s) => snapshot.units[s]).filter(Boolean);
    const retracted = srcs.filter((s) => s.status === 'retracted');
    const sup = liveRelations(snapshot, ['supports', 'evidence_for']).filter((r) => r.to === c.id).length;
    if (!srcs.length) continue; // UNSOURCED_PREMISE covers it
    push({ target: c.id, code: retracted.length ? 'EVIDENCE_RETRACTED' : 'EVIDENCE_PRESENT', state: retracted.length ? 'red' : 'green', evaluator: 'evidence.presence@0.1.0', message: retracted.length ? `${retracted.length} of ${srcs.length} sources retracted` : `${srcs.length} source${srcs.length > 1 ? 's' : ''}${sup ? `, ${sup} evidence relation${sup > 1 ? 's' : ''}` : ''}`, explanation: { detected: srcs.map((s) => `${s.id} (${s.status})`).join(', '), why: 'Checks that cited sources exist in the snapshot and are not retracted. It does not judge source quality.', checked: srcs.map((s) => s.id), options: ['Open source', 'Add evidence fragment'] } });
  }
  const order = { red: 0, yellow: 1, green: 2 };
  out.sort((a, b) => order[a.state] - order[b.state] || (a.target ?? '').localeCompare(b.target ?? '') || a.code.localeCompare(b.code));
  return out;
}

const WHY = {
  MODAL_OVERREACH: 'A conclusion cannot be asserted more strongly than its weakest premise licenses.',
  UNSOURCED_PREMISE: 'An evidential claim needs a source; an assumption is accepted until undermined.',
  DERIVED_UNSUPPORTED: 'A derived claim with no argument has nothing holding it up.',
  CIRCULAR: 'The support chain returns to the conclusion.',
  STANDOFF: 'Mutual rebuttal with neither side defeated.',
  UNCONTESTED: 'No attack has been declared; this is where the other side should push.',
  NO_WARRANT: 'An argument should say why its premises support its conclusion.',
  W001: 'The same word is grounded to two different concepts inside one argument, so the inference may only look valid.',
  W002: 'Attacker and target use the same word for different concepts, so the attack may not engage the target.'
};

export function dimensions({ snapshot, evaluation }) {
  const out = {};
  const attacked = new Set(evaluation.edges.map((e) => e.to));
  for (const u of Object.values(snapshot.units)) {
    if (u.kind === 'claim') {
      const srcs = (u.sourceRefs ?? []).map((s) => snapshot.units[s]).filter(Boolean);
      out[u.id] = {
        lifecycle: u.status,
        logical: evaluation.logic?.claims?.[u.id]?.result ?? 'outside_coverage',
        argument: evaluation.claims[u.id] ?? (u.basis === 'derived' ? 'open' : 'established'),
        evidence: u.basis !== 'evidence' ? 'not_applicable' : !srcs.length ? 'missing' : srcs.some((s) => s.status === 'retracted') ? 'retracted' : 'present',
        grounding: evaluation.grounding?.[u.id]?.state ?? 'none',
        parser: u.provenance?.sourceType === 'llm' ? (u.status === 'accepted' ? 'ai_proposed_accepted' : 'ai_proposed') : u.provenance?.sourceType === 'import' ? 'imported' : 'human'
      };
    } else if (u.kind === 'argument') {
      out[u.id] = {
        lifecycle: u.status,
        logical: evaluation.logic?.arguments?.[u.id]?.result ?? 'outside_coverage',
        argument: evaluation.labels[u.id] ? (attacked.has(u.id) ? `${evaluation.labels[u.id]} (attacked)` : evaluation.labels[u.id]) : 'not_evaluated',
        evidence: 'not_applicable',
        grounding: 'not_applicable',
        parser: u.provenance?.sourceType === 'llm' ? 'ai_proposed' : 'human'
      };
    }
  }
  return out;
}
