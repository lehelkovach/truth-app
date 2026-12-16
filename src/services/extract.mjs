/**
 * Transcript in (G6). A model proposes the reasoning in a transcript:
 * claims, terms, arguments and attacks. This module
 *
 *   - asks once, with a strict JSON schema       extractProposal
 *   - keeps a claim only if its words are in the
 *     transcript, and ties it to that span and
 *     the speaker who said it                    checkProposal
 *   - writes the proposal as a case a person can
 *     read and edit in the composer              proposalToCase
 *   - compiles and evaluates only what a person
 *     accepts                                    acceptProposal
 *
 * A proposal carries no verdicts. Validity, strength, fallacies and labels
 * come from the deterministic evaluators, after acceptance, as for any case.
 */
import { compose } from './compose.mjs';
import { FALLACIES } from '../domain/fallacies.mjs';

const ENUMS = {
  basis: ['evidence', 'definition', 'assumption', 'derived'],
  modality: ['speculative', 'possible', 'plausible', 'probable', 'certain'],
  kind: ['empirical', 'predictive', 'normative', 'definitional', 'conceptual'],
  scheme: ['deductive', 'inductive', 'abductive', 'analogical'],
  attack: ['rebut', 'undercut', 'undermine']
};

// Fallacies the model may propose: the catalogue, less those the evaluators find themselves.
export const PROPOSABLE_FALLACIES = Object.keys(FALLACIES).filter((k) => !['equivocation', 'unsupported_premise', 'circular_reasoning'].includes(k));

const str = { type: 'string' };
const nullable = { type: ['string', 'null'] };
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

export const EXTRACTION_SCHEMA = obj({
  question: str,
  thesis: nullable,
  terms: { type: 'array', items: obj({ key: str, word: str, definition: nullable }) },
  claims: { type: 'array', items: obj({ id: str, text: str, asserts: { type: ['string', 'null'], description: 'only for a rhetorical question or irony: what the speaker asserts by it, in plain words; otherwise null' }, speaker: str, stated: { type: 'boolean' }, basis: { type: 'string', enum: ENUMS.basis }, modality: { type: 'string', enum: ENUMS.modality }, kind: { type: 'string', enum: ENUMS.kind }, terms: { type: 'array', items: obj({ word: str, sense: str }) } }) },
  arguments: { type: 'array', items: obj({ id: str, premises: { type: 'array', items: str }, conclusion: str, scheme: { type: 'string', enum: ENUMS.scheme }, title: str }) },
  attacks: { type: 'array', items: obj({ from: { type: 'string', description: 'the attacking argument id, or a claim id when the objection is a single claim' }, type: { type: 'string', enum: ENUMS.attack }, to: str, at: nullable, note: str }) },
  fallacies: { type: 'array', items: obj({ argument: str, code: { type: 'string', enum: PROPOSABLE_FALLACIES }, severity: { type: 'string', enum: ['fatal', 'weakens'] }, quote: str, why: str }) }
});

export const EXTRACTION_SYSTEM = `You map the reasoning in a transcript so that a reader can check it step by step. Another program judges validity, strength and fallacies afterwards; you only record what the speakers say and how they connect it.

Claims (ids C1, C2, ...): each claim's text is copied verbatim from the transcript: one sentence or clause, the exact words, though you may leave out a leading connective such as "so" or "and". Never paraphrase, merge or complete a claim; a claim whose words are not in the transcript is discarded. Record only what a speaker asserts, including conditionals ("If ..., ...") as single claims. speaker is the label that opens the speaker's turn; when the transcript has no labels (captions), name the speaker as best the text allows (a name used, a role, or SPEAKER 1, SPEAKER 2), consistently. Captions may lack capitals and punctuation: quote their words in order, adding punctuation if you like. basis: evidence for a reported observation or cited fact, definition for a statement of meaning, derived for a claim the speaker concludes from others in the transcript, assumption for anything asserted without support. modality follows the speaker's own hedging. terms lists, for each key word the claim uses, the word and the key of the sense (below) it has in this claim.

Rhetorical questions and irony: text is still the exact words, and asserts is what the speaker asserts by them, as a plain statement ("Have we not always had quarrels over it?" asserts "We have always had quarrels over it."). Give asserts only when the words, read literally, would not say what the speaker means; otherwise null.

Unstated premises: speakers often leave out a premise their inference needs ("Socrates is a man, so he is mortal" leaves out that all men are mortal). Only then, add that premise as a claim with stated false, worded as the most reasonable premise that makes the step work as the speaker intends (the charitable reading, not the weakest), used only as a premise of that argument, with speaker the side making the argument. A supplied premise states only the general link the step needs: it adds no facts, names, numbers or examples the speaker did not give. Every other claim has stated true and is quoted. Never mark a quoted claim unstated, and never supply a conclusion.

Arguments (ids A1, A2, ...): premises and conclusion are claim ids, as the speaker presents the inference. scheme is how the speaker offers it: deductive when the conclusion is meant to follow necessarily, inductive for samples, proportions and generalizations, abductive for an inference to the best explanation, analogical for a comparison.

Attacks: from is the attacker and to is what it attacks. Either may be an argument id or a claim id: when a speaker objects with a single claim and gives no reasons for it ("the trial excluded everyone over sixty"), the attack comes from that claim id; do not build an argument around a bare objection. A reply to an objection attacks the objection (an argument or a claim id). When two speakers deny each other, record an attack in each direction. rebut when the attacker contradicts the target's conclusion (or the target claim), undercut when it denies that the target's premises support its conclusion (or, against an objection, grants the claim but denies that it tells against what it attacks), undermine when it denies one of the target argument's premises (at is that premise's claim id; otherwise at is null).

Terms are senses of words. List only the words the dispute or an inference turns on. Each entry is one sense of one word: key (lowercase, e.g. "end-goal"), word (as it appears, lowercase, e.g. "end") and definition (the meaning it has where it is used: a speaker's own definition when one is given, otherwise a short neutral gloss of that meaning; null only if the meaning cannot be told). When a word is used in different senses in different claims, list each sense separately and give each claim the sense it actually has there, even when the speaker treats them as one: that is how an equivocation is found. Do not split senses that are the same.

Fallacies: for an argument you mapped, name an informal fallacy it commits, if any, from the listed codes: argument is its id, quote is the exact words that commit it (copied from the transcript), why is one plain sentence, and severity is fatal when the premises give the conclusion no support at all (they are irrelevant to it, as in an ad hominem or an appeal to popularity) or weakens when they give some support but less than claimed (a small sample, a single anecdote). Map the argument as the speaker makes it even when it is fallacious; the fallacy is recorded here, not by changing the argument. Do not list equivocation: it is found from the term senses. List none when there is none; a fallacy you are unsure of is better left out.

question is the issue in question form. thesis is the claim id the transcript as a whole argues for, or null when the speakers disagree without one side's conclusion being the point.`;

/** Speaker turns: paragraphs opening "NAME: ". Offsets are into the transcript. */
export function splitTurns(transcript) {
  const turns = [];
  const re = /(^|\n\s*\n)([^\n:]{1,60}):[ \t]*/g;
  const heads = [];
  let m;
  while ((m = re.exec(transcript))) {
    const name = m[2].trim();
    if (/^[A-Z][A-Z .'-]*$/.test(name)) heads.push({ speaker: name, start: m.index + m[0].length, headAt: m.index + m[1].length });
  }
  // No speaker labels (captions, most video transcripts): one turn; claims keep the speaker the model names, marked proposed.
  if (!heads.length) return [{ speaker: 'SPEAKER', start: 0, end: transcript.length, text: transcript, unlabelled: true }];
  heads.forEach((h, i) => {
    let end = i + 1 < heads.length ? heads[i + 1].headAt : transcript.length;
    while (end > h.start && /\s/.test(transcript[end - 1])) end -= 1;
    turns.push({ speaker: h.speaker, start: h.start, end, text: transcript.slice(h.start, end) });
  });
  return turns;
}

const LEAD = /(?:^|[.!?:;]\s+|\n)(?:(?:so|and|thus|hence|therefore|then|but|well)[, ]+)*$/i;

/**
 * Where a claim's words are in the transcript. A match that stands as its own
 * sentence (after a sentence break and an optional connective) is preferred
 * to one inside a longer sentence, so "the bridge is unsafe" is found as the
 * sentence that asserts it, not as the antecedent of "If the bridge is unsafe".
 * Among equals, a match in the proposed speaker's turn wins.
 */
export function locate(text, transcript, turns = splitTurns(transcript), speaker = null) {
  const needle = String(text).trim().replace(/[.!?]+$/, '').replace(/\s+/g, ' ').toLowerCase();
  if (needle.length < 3) return null;
  const hay = transcript.toLowerCase();
  const want = speaker ? String(speaker).trim().toUpperCase() : null;
  let best = null;
  let bestRank = -1;
  const consider = (at, end) => {
    const turn = turns.find((t) => at >= t.start && end <= t.end);
    if (!turn) return;
    const before = transcript.slice(turn.start, at);
    const after = transcript[end] ?? '';
    const standalone = (before === '' || LEAD.test(before)) && (after === '' || /[.!?,;\n]/.test(after) || UNPUNCTUATED.test(transcript.slice(end)));
    const rank = (standalone ? 2 : 0) + (turn.speaker === want ? 1 : 0);
    if (rank > bestRank) { best = { start: at, end, speaker: turn.speaker, standalone }; bestRank = rank; }
  };
  for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + 1)) consider(at, at + needle.length);
  if (best) return best;
  // Captions have no capitals or punctuation, and a model quoting them adds some:
  // match word by word, ignoring both, and span the words as they stand.
  const words = [...transcript.matchAll(/[\p{L}\p{N}']+/gu)].map((m) => ({ w: m[0].toLowerCase().replace(/'/g, ''), start: m.index, end: m.index + m[0].length }));
  const want2 = (needle.match(/[\p{L}\p{N}']+/gu) ?? []).map((w) => w.replace(/'/g, ''));
  if (want2.length < 2) return null;
  for (let i = 0; i + want2.length <= words.length; i += 1) {
    let k = 0;
    while (k < want2.length && words[i + k].w === want2[k]) k += 1;
    if (k === want2.length) consider(words[i].start, words[i + k - 1].end);
  }
  return best;
}

// In unpunctuated text a clause ends where a connective starts the next one.
const UNPUNCTUATED = /^\s+(?:so|and|but|then|because|therefore|if)\b/i;

const wordOf = (w) => String(w).trim().toLowerCase().replace(/\s+/g, ' ').replace(/[,=()]/g, ' ').trim();

/** Keep what is grounded in the transcript; set the rest aside with the reason. */
export function checkProposal(raw, transcript) {
  const turns = splitTurns(transcript);
  const rejected = [];
  const senses = new Map(); // key -> { key, word, definition }
  for (const t of raw.terms ?? []) {
    const key = String(t.key ?? '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^[_-]+|[_-]+$/g, '');
    if (!key || senses.has(key)) continue;
    senses.set(key, { key, word: wordOf(t.word ?? t.label ?? key), definition: t.definition ?? null });
  }
  const terms = [...senses.values()];
  const claims = [];
  const ids = new Set();
  for (const c of raw.claims ?? []) {
    const id = String(c.id);
    if (ids.has(id)) { rejected.push({ id, kind: 'claim', reason: 'duplicate_id', text: c.text }); continue; }
    const unstated = c.stated === false;
    const span = unstated ? { start: null, end: null, speaker: String(c.speaker ?? '').trim().toUpperCase() || null } : locate(c.text, transcript, turns, c.speaker);
    if (!span) { rejected.push({ id, kind: 'claim', reason: 'not_in_transcript', text: c.text }); continue; }
    ids.add(id);
    const kept = {
      // A conclusion quoted with its "so" or "therefore" is the claim without it.
      id, text: String(c.text).trim().replace(/\s+/g, ' ').replace(/^(?:(?:so|therefore|thus|hence|and)[, ]+)+/i, ''),
      basis: unstated ? 'assumption' : ENUMS.basis.includes(c.basis) ? c.basis : 'assumption',
      modality: ENUMS.modality.includes(c.modality) ? c.modality : 'plausible',
      kind: ENUMS.kind.includes(c.kind) ? c.kind : 'empirical',
      terms: [],
      span: { start: span.start, end: span.end, speaker: span.speaker }
    };
    for (const use of c.terms ?? []) {
      // An older answer gave bare sense keys; read one as that sense of its own word.
      const sense = String(typeof use === 'string' ? use : use.sense ?? '').toLowerCase();
      const word = typeof use === 'string' ? senses.get(sense)?.word : wordOf(use.word ?? '');
      const known = senses.get(sense);
      if (!known) { rejected.push({ id: `${id}:${word || sense}`, kind: 'term-use', reason: 'unknown_sense' }); continue; }
      if (known.word !== word) { rejected.push({ id: `${id}:${word}`, kind: 'term-use', reason: 'sense_of_another_word' }); continue; }
      if (!kept.terms.some((x) => x.word === word)) kept.terms.push({ word, sense });
    }
    // A rhetorical question: the claim is what it asserts; the quote stays the words said.
    const asserts = !unstated && typeof c.asserts === 'string' ? c.asserts.trim().replace(/\s+/g, ' ') : '';
    if (asserts && asserts !== kept.text) { kept.quoted = transcript.slice(span.start, span.end); kept.text = asserts; kept.reading = 'rhetorical'; }
    if (unstated) kept.unstated = true;
    else if (turns[0]?.unlabelled && c.speaker) { kept.span.speaker = String(c.speaker).trim().toUpperCase(); kept.span.speakerProposed = true; }
    else if (c.speaker && String(c.speaker).trim().toUpperCase() !== span.speaker) kept.speakerAsProposed = String(c.speaker);
    claims.push(kept);
  }
  const unstatedIds = new Set(claims.filter((c) => c.unstated).map((c) => c.id));
  const args = [];
  const argIds = new Set();
  for (const a of raw.arguments ?? []) {
    const id = String(a.id);
    const premises = (a.premises ?? []).map(String);
    const ok = premises.length > 0 && ids.has(String(a.conclusion)) && premises.every((p) => ids.has(p)) && !premises.includes(String(a.conclusion)) && !argIds.has(id) && !ids.has(id);
    if (!ok) { rejected.push({ id, kind: 'argument', reason: 'premise_or_conclusion_missing' }); continue; }
    if (unstatedIds.has(String(a.conclusion))) { rejected.push({ id, kind: 'argument', reason: 'unstated_conclusion' }); continue; }
    argIds.add(id);
    const kept = { id, premises, conclusion: String(a.conclusion), scheme: ENUMS.scheme.includes(a.scheme) ? a.scheme : 'deductive', title: String(a.title ?? id) };
    // Every premise supplied: the speaker gave a bare claim and the model built the step.
    if (premises.every((p) => unstatedIds.has(p))) kept.reconstructed = true;
    args.push(kept);
  }
  // A supplied premise must be the premise of a kept argument; it speaks for that argument's side.
  for (const c of claims.filter((x) => x.unstated)) {
    const uses = args.filter((a) => a.premises.includes(c.id));
    if (!uses.length) { rejected.push({ id: c.id, kind: 'claim', reason: 'unstated_unused', text: c.text }); claims.splice(claims.indexOf(c), 1); ids.delete(c.id); continue; }
    const side = claims.find((x) => x.id === uses[0].conclusion)?.span.speaker;
    if (side) c.span.speaker = side;
    c.completes = uses.map((a) => a.id);
  }
  const attacks = [];
  const node = (id) => argIds.has(id) || claims.some((c) => c.id === id && !c.unstated);
  // A claim that objects to something may be undercut ("true, but it does not show that").
  const objects = (id) => (raw.attacks ?? []).some((y) => String(y.from) === id && !argIds.has(id));
  for (const x of raw.attacks ?? []) {
    const target = args.find((a) => a.id === String(x.to));
    const onClaim = x.type === 'rebut' || (x.type === 'undercut' && objects(String(x.to)));
    const ok = node(String(x.from)) && node(String(x.to)) && x.from !== x.to && ENUMS.attack.includes(x.type) && (target || onClaim);
    const at = x.type === 'undermine' ? (target?.premises.includes(String(x.at)) ? String(x.at) : null) : null;
    if (!ok || (x.type === 'undermine' && !at)) { rejected.push({ id: `attack:${x.from}>${x.to}`, kind: 'attack', reason: ok ? 'undermine_without_premise' : 'attacker_or_target_missing' }); continue; }
    attacks.push({ from: String(x.from), type: x.type, to: String(x.to), at, note: String(x.note ?? '').replace(/\s+/g, ' ').trim() });
  }
  const fallacies = [];
  for (const f of raw.fallacies ?? []) {
    const id = `fallacy:${f.argument}:${f.code}`;
    if (!argIds.has(String(f.argument))) { rejected.push({ id, kind: 'fallacy', reason: 'argument_missing' }); continue; }
    if (!PROPOSABLE_FALLACIES.includes(f.code)) { rejected.push({ id, kind: 'fallacy', reason: 'unknown_fallacy' }); continue; }
    const span = locate(f.quote, transcript, turns);
    if (!span) { rejected.push({ id, kind: 'fallacy', reason: 'not_in_transcript', text: f.quote }); continue; }
    fallacies.push({ argument: String(f.argument), code: f.code, severity: f.severity === 'weakens' ? 'weakens' : 'fatal', quote: transcript.slice(span.start, span.end), why: String(f.why ?? '').replace(/\s+/g, ' ').trim(), span: { start: span.start, end: span.end } });
  }
  return {
    status: 'proposed',
    question: String(raw.question ?? 'What does the transcript argue?').replace(/\s+/g, ' ').trim(),
    thesis: raw.thesis && ids.has(String(raw.thesis)) ? String(raw.thesis) : null,
    terms, claims, arguments: args, attacks, fallacies, rejected
  };
}

const slug = (speaker) => String(speaker).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'speaker';
const ATTACK_WORD = { rebut: 'rebuts', undercut: 'undercuts', undermine: 'undermines' };

/** Which units an acceptance keeps: listed ids, plus every claim an accepted argument uses. */
function accepted(p, accept) {
  if (!accept) return { claims: p.claims, args: p.arguments, attacks: p.attacks, terms: p.terms, fallacies: p.fallacies ?? [] };
  const want = new Set(accept);
  const args = p.arguments.filter((a) => want.has(a.id));
  const argIds = new Set(args.map((a) => a.id));
  const claimIds = new Set(p.claims.filter((c) => want.has(c.id)).map((c) => c.id));
  for (const a of args) for (const c of [...a.premises, a.conclusion]) claimIds.add(c);
  const claims = p.claims.filter((c) => claimIds.has(c.id));
  const used = new Set(claims.flatMap((c) => c.terms.map((t) => t.sense)));
  return { claims, args, attacks: p.attacks.filter((x) => [x.from, x.to].every((id) => argIds.has(id) || claimIds.has(id))), terms: p.terms.filter((t) => used.has(t.key)), fallacies: (p.fallacies ?? []).filter((f) => argIds.has(f.argument)) };
}

/** The proposal (or the accepted part of it) as composer text. */
export function proposalToCase(p, { accept = null } = {}) {
  const u = accepted(p, accept);
  const party = Object.fromEntries(u.claims.map((c) => [c.id, slug(c.span.speaker)]));
  const speakers = [...new Map(u.claims.map((c) => [slug(c.span.speaker), c.span.speaker])).entries()];
  const one = (s) => String(s).replace(/\s+/g, ' ').trim();
  const lines = [`# Proposed by ${p.model ?? 'a model'} from a transcript. Each claim is quoted from it. Edit freely; nothing is judged until this text is composed.`, `issue: ${one(p.question)}`];
  if (p.thesis && party[p.thesis]) lines.push(`thesis: ${p.thesis}`);
  lines.push('');
  for (const [id, name] of speakers) lines.push(`party ${id}: ${name}`);
  if (u.terms.length) lines.push('');
  // Each sense is its own concept, labelled with its word; senses of one word share the label.
  for (const t of u.terms) lines.push(`concept ${t.key} (${t.word})${t.definition ? `: ${one(t.definition)}` : ''}`);
  lines.push('');
  for (const c of u.claims) {
    lines.push(`${c.id} [${c.modality}, ${c.basis}, ${c.kind}, ${party[c.id]}]: ${one(c.text).replace(/=>/g, '⇒')}`);
    if (c.terms.length) lines.push(`  terms: ${c.terms.map((t) => `${t.word}=${t.sense}`).join(', ')}`);
    if (c.unstated) lines.push(`  unstated: supplied to complete ${c.completes.join(', ')}; not said in the transcript`);
    if (c.reading === 'rhetorical') lines.push(`  notes: the model's reading of a rhetorical question; said: "${one(c.quoted).replace(/"/g, "'")}"`);
  }
  lines.push('');
  for (const a of u.args) {
    lines.push(`${a.id} [${a.scheme}, ${party[a.conclusion]}]: ${a.premises.join(', ')} => ${a.conclusion}`);
    lines.push(`  title: ${one(a.title)}`);
    if (a.reconstructed) lines.push('  notes: reconstructed by the model; none of its premises was said');
  }
  if (u.attacks.length) lines.push('');
  for (const x of u.attacks) lines.push(`${x.from} ${ATTACK_WORD[x.type]} ${x.to}${x.at ? ` at ${x.at}` : ''}: ${x.note || x.type}`);
  if (u.fallacies.length) lines.push('', '# Fallacies the model points out. Keep a line to accept it; delete it to reject it.');
  for (const f of u.fallacies) lines.push(`fallacy ${f.argument} ${f.code} [inference, ${f.severity}]: ${one(f.why)} (quote: "${one(f.quote).replace(/"/g, "'")}")`);
  return `${lines.join('\n')}\n`;
}

/**
 * Compile and evaluate what a person accepted. `accept` lists unit ids
 * (arguments bring the claims they use); omit it to accept everything.
 */
export function acceptProposal(p, { accept = null } = {}) {
  const text = proposalToCase(p, { accept });
  const result = compose(text);
  return {
    ...result,
    text,
    provenance: {
      method: 'model_extraction_accepted',
      model: p.model ?? null,
      accepted: accept ?? [...p.claims.map((c) => c.id), ...p.arguments.map((a) => a.id)]
    }
  };
}

/** Ask the model once and return the checked proposal. */
export async function extractProposal({ transcript, propose }) {
  const user = `Map the reasoning in this transcript.\n\n<transcript>\n${transcript}\n</transcript>`;
  const res = await propose({ system: EXTRACTION_SYSTEM, user, schema: EXTRACTION_SCHEMA });
  return { ...checkProposal(res.output, transcript), model: res.model ?? null, usage: res.usage ?? null };
}
