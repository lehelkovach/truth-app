/**
 * A video's words in, the mapped argument out (G7e).
 *
 *   mapTranscript({ input: { text?, url? }, propose })
 *     captions or a transcript (or a YouTube link, fetched where allowed) →
 *     the model's proposal → composer text → the map, drawn for review.
 *     Status "proposed": nothing is stored.
 *
 *   saveCase({ caseText, ksg, title, source, model })
 *     what the person accepted (edited or not) → a commit in a fresh store,
 *     mirrored into KnowShowGo through the adapter → the map with KnowShowGo
 *     ids. The commit's provenance says a person accepted a model proposal,
 *     and from which video.
 */
import { readCaptions, fetchYouTube, youtubeId } from '../adapters/captions.mjs';
import { extractProposal, proposalToCase } from './extract.mjs';
import { compose } from './compose.mjs';
import { createTruthStore } from './truth-store.mjs';
import { evaluateSnapshot } from '../domain/argumentation.mjs';
import { buildArgumentMap } from './argument-map.mjs';
import { contentHash } from '../domain/canonicalize.mjs';

const videoOf = (url) => { const id = url ? youtubeId(url) : null; return id ? `https://www.youtube.com/watch?v=${id}` : url ?? null; };
const linkAt = (video, at) => (video && at != null && youtubeId(video) ? `${video}&t=${Math.floor(at)}s` : null);

export async function mapTranscript({ input = {}, propose, fetcher = fetchYouTube }) {
  let text = typeof input.text === 'string' && input.text.trim() ? input.text : null;
  if (!text && input.url) {
    const got = await fetcher(input.url);
    if (!got.ok) return { ok: false, reason: got.reason, message: got.message };
    text = got.text;
  }
  if (!text) return { ok: false, reason: 'no_input', message: 'Paste a transcript or captions, upload a caption file, or give a YouTube link.' };
  const read = readCaptions(text);
  if (read.transcript.trim().length < 20) return { ok: false, reason: 'too_short', message: 'There are too few words to map.' };
  const video = videoOf(input.url);
  const proposal = await extractProposal({ transcript: read.transcript, propose });
  const caseText = proposalToCase(proposal);
  const result = compose(caseText);
  const claims = proposal.claims.map((c) => {
    if (c.unstated) return { id: c.id, text: c.text, quote: null, speaker: c.span.speaker, speakerProposed: !!c.span.speakerProposed, unstated: true, completes: c.completes, at: null, link: null };
    const at = read.timeAt(c.span.start);
    return { id: c.id, text: c.text, quote: read.transcript.slice(c.span.start, c.span.end), speaker: c.span.speaker, speakerProposed: !!c.span.speakerProposed, at, link: linkAt(video, at) };
  });
  return {
    ok: result.ok,
    status: 'proposed',
    source: { format: read.format, video, words: read.transcript.split(/\s+/).length },
    model: proposal.model, usage: proposal.usage,
    caseText, map: result.map ?? null, diagnostics: result.diagnostics, claims, rejected: proposal.rejected,
    transcript: read.transcript
  };
}

export async function saveCase({ caseText, ksg, title = 'Mapped transcript', source = {}, model = null }) {
  const provenance = { sourceType: 'llm', sourceRef: source.video ?? 'pasted transcript', method: 'model_extraction_accepted', ...(model ? { model } : {}), ...(source.format ? { format: source.format } : {}) };
  const result = compose(String(caseText ?? ''), { provenance });
  if (!result.ok) return { ok: false, reason: 'does_not_compose', diagnostics: result.diagnostics.filter((d) => d.state === 'red') };
  const id = `repo:transcript-${contentHash({ video: source.video ?? null, caseText }).slice(-12)}`;
  const store = createTruthStore({ ksg, project: { id, title } });
  const commit = await store.commitPatch(result.patch, { message: `Accepted from ${source.video ?? 'a pasted transcript'}`, authorRef: 'actor:reviewer', provenance });
  const snapshot = store.getSnapshot();
  const ksgIds = Object.fromEntries(ksg?.objectUuids ?? []);
  return { ok: true, project: id, commit, caseUuid: ksg?.caseUuid('main') ?? null, map: buildArgumentMap({ snapshot, evaluation: evaluateSnapshot(snapshot), ksgIds }) };
}
