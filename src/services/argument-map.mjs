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
  if (v.verdict === 'invalid') return scheme === 'deductive' || v.family === 'logic_ir' ? 'red' : 'yellow';
  if (label === 'contested') return 'yellow';
  if (['conditionally_valid', 'moderate', 'weak'].includes(v.verdict)) return 'yellow';
  if (v.verdict === 'valid' || v.verdict === 'strong') return 'green';
  return 'unchecked';
}

export function buildArgumentMap({ snapshot, evaluation, ksgIds = {} }) {
  const units = Object.values(snapshot.units);
  const idsOf = (u) => ({ local: u.id, ksg: ksgIds[u.id] ?? u.ksgRef ?? null });
  const args = units.filter((u) => u.kind === 'argument');
  const supported = new Set(args.map((a) => a.conclusionRef));
  const thesis = units.find((u) => u.kind === 'issue')?.thesisRef ?? evaluation.thesis?.claim ?? null;
  const equivocal = new Set((evaluation.findings ?? []).filter((f) => f.code === 'W001').flatMap((f) => (f.senses ?? []).map((s) => s.concept).filter(Boolean)));
  const nodes = [];
  for (const u of units) {
    if (u.kind === 'claim') {
      const standing = evaluation.claims?.[u.id] ?? (u.basis === 'derived' ? 'open' : 'established');
      nodes.push({
        id: u.id, kind: 'claim', ids: idsOf(u), label: u.text, modality: u.modality ?? null, basis: u.basis ?? null, claimKind: u.claimKind ?? null,
        assumption: u.basis === 'assumption', unsupported: u.basis === 'derived' && !supported.has(u.id), thesis: u.id === thesis, standing,
        party: u.positionRef ?? null,
        sources: (u.sourceRefs ?? []).map((s) => snapshot.units[s]).filter(Boolean).map((s) => ({ id: s.id, title: s.title ?? s.text ?? s.id, url: s.url ?? null })),
        grounding: evaluation.grounding?.[u.id]?.state ?? 'none',
        state: standing === 'defeated' ? 'red' : standing === 'open' ? 'yellow' : 'green'
      });
    } else if (u.kind === 'argument') {
      const v = inferenceVerdict(u, evaluation);
      const label = WORD[evaluation.labels?.[u.id]] ?? 'not evaluated';
      const annotated = units.filter((x) => x.kind === 'annotation' && x.annotationType === 'fallacy' && x.targetRef === u.id).map((x) => ({ code: x.name, name: (FALLACIES[x.name]?.name ?? x.name).replace(/_/g, ' '), message: x.text ?? '', source: 'annotated', by: x.byRef ?? null }));
      nodes.push({
        id: u.id, kind: 'inference', ids: idsOf(u), title: u.title ?? u.id, scheme: u.scheme ?? null, warrant: u.warrant ?? null, party: u.positionRef ?? null,
        ...v, fallacies: [...v.fallacies, ...annotated], label, reason: evaluation.derivation?.[u.id]?.reason ?? null,
        state: inferenceState(v, label, u.scheme)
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

const byId = (map, id) => map.nodes.find((n) => n.id === id) ?? null;
const into = (map, id, role) => map.edges.filter((e) => e.to === id && e.role === role);
const outOf = (map, id, role) => map.edges.filter((e) => e.from === id && e.role === role);
const premisesOf = (map, inferenceId) => into(map, inferenceId, 'premise').sort((a, b) => a.order - b.order).map((e) => byId(map, e.from));

/** What a click on a node shows: the node and its immediate neighbourhood. */
export function drill(map, id) {
  const node = byId(map, id);
  if (!node) return null;
  if (node.kind === 'claim') {
    return {
      node,
      supportedBy: into(map, id, 'concludes').map((e) => ({ ...byId(map, e.from), premises: premisesOf(map, e.from) })),
      usedIn: outOf(map, id, 'premise').map((e) => byId(map, e.to)),
      terms: outOf(map, id, 'uses').map((e) => byId(map, e.to))
    };
  }
  if (node.kind === 'inference') {
    return {
      node,
      premises: premisesOf(map, id),
      conclusion: byId(map, outOf(map, id, 'concludes')[0]?.to),
      attackers: into(map, id, 'attacks').map((e) => ({ ...byId(map, e.from), operator: e.operator, at: e.at })),
      attacks: outOf(map, id, 'attacks').map((e) => ({ ...byId(map, e.to), operator: e.operator, at: e.at })),
      supporters: into(map, id, 'supports').map((e) => byId(map, e.from))
    };
  }
  return { node, usedBy: into(map, id, 'uses').map((e) => byId(map, e.from)) };
}

/** Walk a claim back through the inferences for it to the claims nothing argues for. */
export function trace(map, claimId) {
  const steps = [];
  const restsOn = [];
  const seen = new Set();
  const visit = (id, depth) => {
    if (seen.has(id)) return;
    seen.add(id);
    const supporters = into(map, id, 'concludes');
    if (!supporters.length) { const n = byId(map, id); if (n && id !== claimId) restsOn.push(n); return; }
    for (const e of supporters) {
      const premises = premisesOf(map, e.from);
      steps.push({ inference: e.from, conclusion: id, premises: premises.map((p) => p.id), depth });
      for (const p of premises) visit(p.id, depth + 1);
    }
  };
  visit(claimId, 0);
  return { claim: claimId, steps, restsOn };
}
