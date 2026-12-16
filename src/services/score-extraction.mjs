/**
 * Scores a checked extraction proposal against a G5 answer key. Every measure
 * is a plain count and a ratio; nothing is weighted or blended into one number.
 *
 *   claims     proposed claims that are key claims (same words), both ways
 *   arguments  same conclusion and same premises, after mapping claims
 *   attacks    same attacker, target and type (edgesMatched ignores type)
 *   spans      share of proposed claims found in the transcript, and of
 *              matched claims said by a speaker of the key's side
 *   scheme     matched arguments offered with the key's kind of reasoning
 *   verdicts,
 *   labels     after accepting the whole proposal and running the evaluators,
 *              matched arguments with the key's verdict and label
 *   thesis     the proposal's thesis is the key's
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { compose } from './compose.mjs';
import { acceptProposal } from './extract.mjs';

const short = (id) => (id == null ? null : String(id).split(':').slice(1).join(':') || String(id));
const ratio = (a, b) => (b ? a / b : 1);
const LEADING = /^(?:(?:so|and|thus|hence|therefore|then|but|well)\b[ ,]*)+/;
const norm = (t) => String(t).toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim().replace(LEADING, '').trim();
const tokens = (t) => new Set(norm(t).split(' ').filter(Boolean));
function jaccard(a, b) {
  const x = tokens(a); const y = tokens(b);
  let both = 0;
  for (const w of x) if (y.has(w)) both += 1;
  return both / (x.size + y.size - both || 1);
}

/** The key, its transcript and its case, compiled, from a fixture directory. */
export async function loadAnswerKey(dir) {
  const key = JSON.parse(await readFile(join(dir, 'answer-key.json'), 'utf8'));
  const transcript = await readFile(join(dir, 'source', 'transcript.txt'), 'utf8');
  const caseText = await readFile(join(dir, 'source', 'case.truth'), 'utf8');
  const composed = compose(caseText, { evaluate: false });
  if (!composed.ok) throw new Error(`${dir}: the key's case does not compile`);
  const units = Object.values(applySnapshot(composed));
  return { ...key, transcript, caseText, units, relations: composed.patch.operations.filter((o) => o.op === 'addRelation').map((o) => o.relation) };
}

function applySnapshot(composed) {
  const out = {};
  for (const o of composed.patch.operations) if (o.op === 'addUnit') out[o.unit.id] = o.unit;
  return out;
}

const keyClaims = (key) => key.units.filter((u) => u.kind === 'claim');
const keyArgs = (key) => key.units.filter((u) => u.kind === 'argument');

/** The key's case written as the proposal a perfect model would return. */
export function keyAsProposal(key) {
  const speakerOf = Object.fromEntries(Object.entries(key.speakers).map(([name, party]) => [party, name]));
  const question = key.units.find((u) => u.kind === 'issue')?.question ?? '';
  return {
    question,
    thesis: key.thesis?.claim ?? null,
    terms: key.units.filter((u) => u.kind === 'concept').map((u) => ({ key: short(u.id), word: u.senseOf ?? u.label ?? short(u.id), definition: u.definition ?? null })),
    claims: keyClaims(key).map((u) => ({ id: short(u.id), text: u.text, speaker: speakerOf[short(u.positionRef)] ?? '', basis: u.basis, modality: u.modality, kind: u.claimKind, terms: (u.terms ?? []).filter((t) => t.conceptRef).map((t) => ({ word: t.symbol, sense: short(t.conceptRef) })) })),
    arguments: keyArgs(key).map((u) => ({ id: short(u.id), premises: u.premiseRefs.map(short), conclusion: short(u.conclusionRef), scheme: u.scheme, title: u.title ?? short(u.id) })),
    attacks: key.relations.filter((r) => ['rebut', 'undercut', 'undermine'].includes(r.operator)).map((r) => ({ from: short(r.from), type: r.operator, to: short(r.to), at: r.targetRef ? short(r.targetRef) : null, note: r.note ?? '' }))
  };
}

function matchClaims(proposal, key) {
  const pool = keyClaims(key).map((u) => ({ id: short(u.id), text: u.text, party: short(u.positionRef) }));
  const taken = new Set();
  const map = {};
  // Exact (normalized) matches first, then near ones, so a near match never takes an exact one's place.
  for (const pass of ['exact', 'near']) {
    for (const c of proposal.claims) {
      if (map[c.id]) continue;
      let best = null; let bestScore = 0;
      for (const k of pool) {
        if (taken.has(k.id)) continue;
        const score = pass === 'exact' ? (norm(c.text) === norm(k.text) ? 1 : 0) : jaccard(c.text, k.text);
        if (score > bestScore && (pass === 'exact' || score >= 0.8)) { best = k; bestScore = score; }
      }
      if (best) { map[c.id] = best.id; taken.add(best.id); }
    }
  }
  return { map, pool };
}

export function scoreProposal({ proposal: full, key }) {
  // Premises the model supplied are not claims found in the transcript; they are counted apart.
  const supplied = new Set(full.claims.filter((c) => c.unstated).map((c) => c.id));
  const unstated = supplied.size;
  const proposal = { ...full, claims: full.claims.filter((c) => !c.unstated) };
  const { map: claimMap, pool } = matchClaims(proposal, key);
  const keyParty = Object.fromEntries(pool.map((k) => [k.id, k.party]));
  const matchedClaims = proposal.claims.filter((c) => claimMap[c.id]);
  const notFound = proposal.rejected.filter((r) => r.reason === 'not_in_transcript').length;

  const kArgs = keyArgs(key).map((u) => ({ id: short(u.id), premises: u.premiseRefs.map(short).sort().join(','), conclusion: short(u.conclusionRef), scheme: u.scheme }));
  const argMap = {};
  const takenArgs = new Set();
  for (const a of proposal.arguments) {
    // The key holds what was said: a premise the model supplied is not part of the match.
    const premises = a.premises.filter((p) => !supplied.has(p)).map((p) => claimMap[p]);
    if (premises.some((p) => !p) || !claimMap[a.conclusion]) continue;
    const k = kArgs.find((x) => !takenArgs.has(x.id) && x.conclusion === claimMap[a.conclusion] && x.premises === [...premises].sort().join(','));
    if (k) { argMap[a.id] = k.id; takenArgs.add(k.id); }
  }
  const matchedArgs = proposal.arguments.filter((a) => argMap[a.id]);

  const kAttacks = keyAsProposal(key).attacks;
  let attacksMatched = 0; let edgesMatched = 0;
  const usedEdge = new Set(); const usedTyped = new Set();
  for (const x of proposal.attacks) {
    const from = argMap[x.from]; const to = argMap[x.to];
    if (!from || !to) continue;
    const edge = kAttacks.findIndex((k, i) => !usedEdge.has(i) && k.from === from && k.to === to);
    if (edge >= 0) { usedEdge.add(edge); edgesMatched += 1; }
    const typed = kAttacks.findIndex((k, i) => !usedTyped.has(i) && k.from === from && k.to === to && k.type === x.type && (x.type !== 'undermine' || k.at === claimMap[x.at]));
    if (typed >= 0) { usedTyped.add(typed); attacksMatched += 1; }
  }

  const accepted = acceptProposal(full);
  const nodes = Object.fromEntries((accepted.map?.nodes ?? []).map((n) => [n.id, n]));
  const verdictMismatches = []; const labelMismatches = [];
  for (const a of matchedArgs) {
    const n = nodes[`argument:${a.id}`];
    const k = key.arguments[argMap[a.id]];
    if ((n?.verdict ?? null) !== k.verdict) verdictMismatches.push({ id: a.id, key: argMap[a.id], got: n?.verdict ?? null, want: k.verdict });
    if ((n?.label ?? null) !== k.label) labelMismatches.push({ id: a.id, key: argMap[a.id], got: n?.label ?? null, want: k.label });
  }
  const kScheme = Object.fromEntries(kArgs.map((k) => [k.id, k.scheme]));
  const schemeAgree = matchedArgs.filter((a) => a.scheme === kScheme[argMap[a.id]]).length;
  const spokenRight = matchedClaims.filter((c) => key.speakers[c.span.speaker] === keyParty[claimMap[c.id]]).length;
  const wantThesis = key.thesis?.claim ?? null;
  const gotThesis = proposal.thesis ? claimMap[proposal.thesis] ?? `unmatched:${proposal.thesis}` : null;

  return {
    claims: { proposed: proposal.claims.length, key: pool.length, matched: matchedClaims.length, precision: ratio(matchedClaims.length, proposal.claims.length), recall: ratio(matchedClaims.length, pool.length) },
    hallucinated: notFound,
    unstated,
    arguments: { proposed: proposal.arguments.length, key: kArgs.length, matched: matchedArgs.length, precision: ratio(matchedArgs.length, proposal.arguments.length), recall: ratio(matchedArgs.length, kArgs.length) },
    attacks: { proposed: proposal.attacks.length, key: kAttacks.length, matched: attacksMatched, precision: ratio(attacksMatched, proposal.attacks.length), recall: ratio(attacksMatched, kAttacks.length), edgesMatched },
    spans: { located: ratio(proposal.claims.length, proposal.claims.length + notFound), speaker: ratio(spokenRight, matchedClaims.length) },
    scheme: { agreement: ratio(schemeAgree, matchedArgs.length), matched: matchedArgs.length },
    verdicts: { agreement: ratio(matchedArgs.length - verdictMismatches.length, matchedArgs.length), mismatches: verdictMismatches },
    labels: { agreement: ratio(matchedArgs.length - labelMismatches.length, matchedArgs.length), mismatches: labelMismatches },
    thesis: { match: gotThesis === wantThesis, proposed: gotThesis, key: wantThesis },
    rejected: proposal.rejected.length,
    composed: accepted.ok,
    claimMap, argumentMap: argMap
  };
}
