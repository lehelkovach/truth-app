/**
 * The argument map: one plain-JSON view of a case that a viewer can draw and
 * click through. It adds no judgement of its own; every verdict on a node is
 * copied from a named evaluator in the evaluation.
 *
 *   nodes  claim | inference | term, each with `ids: { local, ksg }`
 *   edges  premise (claim → inference), concludes (inference → claim),
 *          attacks / supports (inference → inference), uses (claim → term)
 *
 * The edge roles are the ones KnowShowGo's logic substrate uses (its LS
 * ladder), so the same map can be built from KnowShowGo objects.
 *
 * `drill(map, id)` is what a click shows; `trace(map, claimId)` walks a claim
 * back to what it finally rests on.
 */

import { FALLACIES } from '../domain/fallacies.mjs';
import { drill, trace } from '../../public/flowchart.mjs';

const WORD = { accepted: 'stands', rejected: 'defeated', undecided: 'contested' };

function inferenceVerdict(a, evaluation) {
  const S = evaluation.syllogisms?.[a.id];
  const F = evaluation.forms?.[a.id];
  const L = evaluation.logic?.arguments?.[a.id];
  const out = { reasoning: 'unclassified', family: null, verdict: null, form: null, fallacies: [], counterexample: null, questions: [], soundness: null, soundnessReason: null, proof: null, missingCondition: null, note: null, evaluator: null };
  if (S?.applicable) {
    Object.assign(out, { reasoning: 'deductive', family: 'categorical', verdict: S.validity, form: `${S.form}${S.name ? ` ${S.name}` : ''}`, soundness: S.soundness?.status ?? null, soundnessReason: S.soundness?.reason ?? null, evaluator: `${S.evaluator}@${S.evaluatorVersion}` });
    out.fallacies = S.fallacies.map((f) => ({ code: f.code, name: f.name, message: f.message, source: 'detected' }));
  } else if (F) {
    out.family = F.family;
    out.evaluator = `${F.evaluator}@${F.evaluatorVersion}`;
    if (F.kind === 'deductive') Object.assign(out, { reasoning: 'deductive', verdict: F.validity, form: F.name ?? null, counterexample: F.counterexample ?? null });
    else Object.assign(out, { reasoning: 'inductive', verdict: F.strength, questions: F.questions ?? [], note: F.reason });
    if (F.fallacy) out.fallacies = [{ code: F.fallacy.code, name: F.fallacy.name, message: F.fallacy.message, source: 'detected' }];
  } else if (L && (L.result === 'entailed' || L.result === 'not_entailed' || L.result === 'contradicted')) {
    Object.assign(out, { reasoning: 'deductive', family: 'logic_ir', verdict: L.result === 'entailed' ? 'valid' : 'invalid', proof: L.proof ?? null, missingCondition: L.missingCondition ?? null, evaluator: `${L.evaluator}@${L.evaluatorVersion}` });
    if (L.result !== 'entailed') out.fallacies = [{ code: L.result === 'contradicted' ? 'contradiction' : 'non_sequitur', name: L.result === 'contradicted' ? 'Contradiction' : 'Non sequitur', message: L.result === 'contradicted' ? 'the premises entail the negation of the conclusion' : 'the conclusion does not follow from the premises', source: 'detected' }];
  }
  if (S && !S.applicable) out.note = `four terms: ${S.terms.join(', ')}`;
  return out;
}

function inferenceState(v, label, scheme) {
  if (label === 'defeated') return 'red';
  if (v.fallacies.some((f) => f.code === 'equivocation' || f.code === 'circular_reasoning' || (f.source === 'annotated' && f.severity === 'fatal' && !f.contested))) return 'red';
  if (v.fallacies.some((f) => f.contested)) return 'yellow';
  if (v.verdict === 'invalid') return scheme === 'deductive' || v.family === 'logic_ir' ? 'red' : 'yellow';
  if (label === 'contested') return 'yellow';
  if (['conditionally_valid', 'moderate', 'weak'].includes(v.verdict)) return 'yellow';
  if (v.fallacies.some((f) => f.source === 'annotated' && f.severity === 'weakens')) return 'yellow';
  if (v.verdict === 'valid' || v.verdict === 'strong') return 'green';
  return 'unchecked';
}

/** A fallacy both detected and annotated is listed once, as detected, with the annotation's note. */
function mergeFallacies(detected, annotated) {
  const out = detected.map((f) => ({ ...f }));
  for (const a of annotated) {
    const same = out.find((f) => f.source === 'detected' && f.code === a.code);
    if (same) Object.assign(same, { alsoAnnotatedBy: a.by, note: a.message });
    else out.push(a);
  }
  return out;
}

export function buildArgumentMap({ snapshot, evaluation, ksgIds = {} }) {
  const units = Object.values(snapshot.units);
  const idsOf = (u) => ({ local: u.id, ksg: ksgIds[u.id] ?? u.ksgRef ?? null });
  const args = units.filter((u) => u.kind === 'argument');
  const supported = new Set(args.map((a) => a.conclusionRef));
  const thesis = units.find((u) => u.kind === 'issue')?.thesisRef ?? evaluation.thesis?.claim ?? null;
  const shifts = (evaluation.findings ?? []).filter((f) => f.code === 'W001' && f.severity === 'major');
  const equivocal = new Set(shifts.flatMap((f) => (f.senses ?? []).map((s) => s.conceptRef).filter(Boolean)));
  // An argument that uses one word in two senses: the equivocation, with each sense's definition.
  const equivocationOf = (argId) => shifts.filter((f) => f.argument === argId).map((f) => {
    const senses = f.senses.map((s) => ({ concept: s.conceptRef, label: s.label, definition: snapshot.units[s.conceptRef]?.definition ?? null, claims: s.claims }));
    const said = senses.map((s) => `"${s.definition ?? s.label}" in ${s.claims.map((c) => c.split(':')[1]).join(', ')}`).join(' but ');
    return { code: 'equivocation', name: 'Equivocation', source: 'detected', word: f.symbol, senses, message: `'${f.symbol}' means ${said}, so the premises do not connect.` };
  });
  const circular = new Map((evaluation.findings ?? []).filter((f) => f.code === 'CIRCULAR' && f.argument).map((f) => [f.argument, `The support for ${f.claim.split(':')[1]} runs in a circle back to itself, so it gives no independent reason.`]));
  // A claim said as an objection (it attacks something) is a node in the attack graph.
  const objectionNodes = new Set((evaluation.edges ?? []).map((e) => e.from).filter((id) => snapshot.units[id]?.kind === 'claim'));
  const nodes = [];
  for (const u of units) {
    if (u.kind === 'claim') {
      const standing = evaluation.claims?.[u.id] ?? (u.basis === 'derived' ? 'open' : 'established');
      nodes.push({
        id: u.id, kind: 'claim', ids: idsOf(u), label: u.text, modality: u.modality ?? null, basis: u.basis ?? null, claimKind: u.claimKind ?? null,
        assumption: u.basis === 'assumption', unstated: u.unstated ?? null, notes: u.notes ?? null,
        objection: objectionNodes.has(u.id) ? WORD[evaluation.labels?.[u.id]] ?? null : null, unsupported: u.basis === 'derived' && !supported.has(u.id), thesis: u.id === thesis, standing,
        party: u.positionRef ?? null,
        sources: (u.sourceRefs ?? []).map((s) => snapshot.units[s]).filter(Boolean).map((s) => ({ id: s.id, title: s.title ?? s.text ?? s.id, url: s.url ?? null })),
        grounding: evaluation.grounding?.[u.id]?.state ?? 'none',
        state: standing === 'defeated' ? 'red' : standing === 'open' ? 'yellow' : 'green'
      });
    } else if (u.kind === 'argument') {
      const v = inferenceVerdict(u, evaluation);
      const shift = equivocationOf(u.id);
      if (shift.length) v.fallacies = [...v.fallacies, ...shift];
      if (circular.has(u.id)) v.fallacies = [...v.fallacies, { code: 'circular_reasoning', name: 'Circular reasoning', source: 'detected', message: circular.get(u.id) }];
      const label = WORD[evaluation.labels?.[u.id]] ?? 'not evaluated';
      const annotated = units.filter((x) => x.kind === 'annotation' && x.annotationType === 'fallacy' && x.targetRef === u.id).map((x) => ({ code: x.name, name: (FALLACIES[x.name]?.name ?? x.name).replace(/_/g, ' '), message: x.text ?? '', source: 'annotated', by: x.byRef ?? null, severity: x.severity ?? 'weakens', test: FALLACIES[x.name]?.test ?? null, ...(x.contested ? { contested: { by: x.contested.byRef ?? null, text: x.contested.text ?? '' } } : {}) }));
      const merged = mergeFallacies(v.fallacies, annotated);
      nodes.push({
        id: u.id, kind: 'inference', ids: idsOf(u), title: u.title ?? u.id, scheme: u.scheme ?? null, warrant: u.warrant ?? null, party: u.positionRef ?? null,
        ...v, fallacies: merged, label, reason: evaluation.derivation?.[u.id]?.reason ?? null,
        state: inferenceState({ ...v, fallacies: merged }, label, u.scheme)
      });
    } else if (u.kind === 'concept') {
      nodes.push({ id: u.id, kind: 'term', ids: idsOf(u), label: u.label ?? u.id, definition: u.definition ?? null, termKind: u.conceptKind ?? null, aliases: u.aliases ?? [], senseOf: u.senseOf ?? null, equivocal: equivocal.has(u.id), state: 'none' });
    }
  }
  const have = new Set(nodes.map((n) => n.id));
  const edges = [];
  const add = (e) => { if (have.has(e.from) && have.has(e.to) && !edges.some((x) => x.id === e.id)) edges.push(e); };
  for (const a of args) {
    a.premiseRefs.forEach((p, i) => add({ id: `${p}>premise>${a.id}`, from: p, to: a.id, role: 'premise', order: i }));
    add({ id: `${a.id}>concludes>${a.conclusionRef}`, from: a.id, to: a.conclusionRef, role: 'concludes' });
  }
  for (const e of evaluation.edges ?? []) add({ id: `${e.from}>attacks>${e.to}>${e.id}`, from: e.from, to: e.to, role: 'attacks', operator: e.operator, at: e.targetRef ?? null, relation: e.id });
  for (const r of Object.values(snapshot.relations ?? {})) if (r.operator === 'supports' && r.status !== 'retracted') add({ id: `${r.from}>supports>${r.to}>${r.id}`, from: r.from, to: r.to, role: 'supports', relation: r.id });
  for (const u of units) if (u.kind === 'claim') for (const t of u.terms ?? []) if (t.conceptRef) add({ id: `${u.id}>uses>${t.conceptRef}`, from: u.id, to: t.conceptRef, role: 'uses', symbol: t.symbol });
  const map = { schema: 'truth-argument-map', version: '0.1', nodes, edges, summary: null };
  const rests = thesis && have.has(thesis) ? trace(map, thesis).restsOn : [];
  map.summary = {
    thesis: thesis && have.has(thesis) ? thesis : null,
    thesisStanding: nodes.find((n) => n.id === thesis)?.standing ?? null,
    counts: { claims: nodes.filter((n) => n.kind === 'claim').length, inferences: nodes.filter((n) => n.kind === 'inference').length, terms: nodes.filter((n) => n.kind === 'term').length, attacks: edges.filter((e) => e.role === 'attacks').length },
    assumptions: rests.filter((c) => c.assumption).map((c) => ({ id: c.id, label: c.label })),
    problems: nodes.filter((n) => n.kind === 'inference' && n.state === 'red').map((n) => ({ id: n.id, title: n.title, label: n.label, verdict: n.verdict, fallacies: n.fallacies.map((f) => f.name) }))
  };
  return map;
}

// The click answers live with the component so the viewer needs one file.
export { drill, trace };
