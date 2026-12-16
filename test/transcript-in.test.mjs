/**
 * G7e (pulled forward, the owner 2026-12-16): a video's words in, the mapped
 * argument out, KnowShowGo in the background. Input is a pasted transcript, a
 * caption file (WebVTT, SRT) or what YouTube's "Show transcript" panel copies;
 * a YouTube link is fetched with yt-dlp where the site allows it. Times are
 * kept, so each claim links to its moment in the video. Every test is offline:
 * the model and yt-dlp are fakes.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { readCaptions, fetchYouTube, youtubeId } from '../src/adapters/captions.mjs';
import { checkProposal, locate, splitTurns } from '../src/services/extract.mjs';
import { mapTranscript, saveCase } from '../src/services/map-transcript.mjs';
import { createFakeKsgClient, createKsgAdapter } from '../src/adapters/ksg.mjs';
import { root } from './helpers.mjs';

// Auto-captions repeat each line as the next one rolls in; the words are said once.
const VTT = `WEBVTT
Kind: captions
Language: en

00:00:01.000 --> 00:00:03.000 align:start position:0%
if the bridge is<00:00:01.500><c> unsafe</c>

00:00:03.000 --> 00:00:03.010 align:start position:0%
if the bridge is unsafe


00:00:03.010 --> 00:00:06.000 align:start position:0%
if the bridge is unsafe
the bridge must close and the bridge

00:00:06.000 --> 00:00:09.000 align:start position:0%
the bridge must close and the bridge
is unsafe so the bridge must close
`;

const SRT = `1
00:00:01,000 --> 00:00:04,000
If the bridge is unsafe, the bridge must close.

2
00:00:04,500 --> 00:00:07,000
And the bridge is unsafe.
`;

const PANEL = `0:00
if the bridge is unsafe the bridge must close
0:05
and the bridge is unsafe
1:02:03
so the bridge must close`;

test('TIN-001 captions in three formats become one plain transcript with the time of every stretch of words; rolling auto-caption repeats are said once', () => {
  const v = readCaptions(VTT);
  assert.equal(v.format, 'vtt');
  assert.equal(v.transcript, 'if the bridge is unsafe the bridge must close and the bridge is unsafe so the bridge must close');
  assert.equal(v.timeAt(v.transcript.indexOf('so the bridge')), 6);
  const s = readCaptions(SRT);
  assert.equal(s.format, 'srt');
  assert.equal(s.transcript, 'If the bridge is unsafe, the bridge must close. And the bridge is unsafe.');
  assert.equal(s.timeAt(s.transcript.indexOf('And')), 4.5);
  const p = readCaptions(PANEL);
  assert.equal(p.format, 'youtube-panel');
  assert.equal(p.transcript, 'if the bridge is unsafe the bridge must close and the bridge is unsafe so the bridge must close');
  assert.equal(p.timeAt(p.transcript.indexOf('so the')), 3723);
  // Text with speaker turns is left as it is, with no times.
  const plain = readCaptions('REYES: The bridge is unsafe.\n\nOKAFOR: It is not.');
  assert.equal(plain.format, 'text');
  assert.equal(plain.timeAt(3), null);
});

test('TIN-002 a quoted claim is found in captions that have no capitals or punctuation, and the span is the words as they stand in the transcript', () => {
  const { transcript } = readCaptions(VTT);
  const hit = locate('So the bridge must close.', transcript);
  assert.ok(hit);
  assert.equal(transcript.slice(hit.start, hit.end), 'so the bridge must close');
  const c2 = locate('The bridge is unsafe.', transcript);
  assert.equal(transcript.slice(c2.start, c2.end), 'the bridge is unsafe');
  assert.equal(locate('The bridge is perfectly safe.', transcript), null);
});

test('TIN-003 a transcript with no speaker labels keeps the speakers the model names, marked as proposed', () => {
  const { transcript } = readCaptions(VTT);
  assert.deepEqual(splitTurns(transcript).map((t) => t.speaker), ['SPEAKER']);
  const p = checkProposal({
    question: 'Must the bridge close?', thesis: 'C3', terms: [],
    claims: [
      { id: 'C1', text: 'If the bridge is unsafe, the bridge must close.', speaker: 'Councillor Reyes', basis: 'assumption', modality: 'certain', kind: 'normative', terms: [] },
      { id: 'C2', text: 'the bridge is unsafe', speaker: 'Councillor Reyes', basis: 'assumption', modality: 'certain', kind: 'empirical', terms: [] },
      { id: 'C3', text: 'So the bridge must close.', speaker: 'Councillor Reyes', basis: 'derived', modality: 'certain', kind: 'normative', terms: [] }
    ],
    arguments: [{ id: 'A1', premises: ['C1', 'C2'], conclusion: 'C3', scheme: 'deductive', title: 'Unsafe bridges close' }],
    attacks: []
  }, transcript);
  assert.deepEqual(p.rejected, []);
  for (const c of p.claims) {
    assert.equal(c.span.speaker, 'COUNCILLOR REYES');
    assert.equal(c.span.speakerProposed, true);
    assert.equal(c.speakerAsProposed, undefined);
  }
});

const RAW = {
  question: 'Must the bridge close?', thesis: 'C3', terms: [],
  claims: [
    { id: 'C1', text: 'If the bridge is unsafe, the bridge must close.', speaker: 'REYES', basis: 'assumption', modality: 'certain', kind: 'normative', terms: [] },
    { id: 'C2', text: 'the bridge is unsafe', speaker: 'REYES', basis: 'assumption', modality: 'certain', kind: 'empirical', terms: [] },
    { id: 'C3', text: 'So the bridge must close.', speaker: 'REYES', basis: 'derived', modality: 'certain', kind: 'normative', terms: [] }
  ],
  arguments: [{ id: 'A1', premises: ['C1', 'C2'], conclusion: 'C3', scheme: 'deductive', title: 'Unsafe bridges close' }],
  attacks: []
};
const replay = async () => ({ output: RAW, model: 'replayed', usage: null });

test('TIN-004 mapping a caption file gives the drawn map, the case text to edit, and each claim with who said it and when, linked to that moment of the video', async () => {
  const r = await mapTranscript({ input: { text: VTT, url: 'https://www.youtube.com/watch?v=abcdefghijk' }, propose: replay });
  assert.equal(r.ok, true);
  assert.equal(r.source.format, 'vtt');
  assert.equal(r.source.video, 'https://www.youtube.com/watch?v=abcdefghijk');
  assert.match(r.caseText, /^A1 \[deductive, reyes\]: C1, C2 => C3$/m);
  assert.equal(r.map.nodes.find((n) => n.id === 'argument:A1').form, 'Modus ponens');
  const c3 = r.claims.find((c) => c.id === 'C3');
  assert.equal(c3.speaker, 'REYES');
  assert.equal(c3.at, 6);
  assert.equal(c3.link, 'https://www.youtube.com/watch?v=abcdefghijk&t=6s');
  assert.equal(r.status, 'proposed', 'drawn for review; nothing is stored until a person accepts it');
  assert.ok(!('ksg' in r));
});

test('TIN-005 accepting the (possibly edited) case text stores it in KnowShowGo in the background: the map carries the KnowShowGo ids, and the stored commit records that a person accepted a model proposal from that video', async () => {
  const r = await mapTranscript({ input: { text: VTT, url: 'https://youtu.be/abcdefghijk' }, propose: replay });
  const client = createFakeKsgClient();
  const ksg = createKsgAdapter({ client });
  await ksg.connect({});
  const edited = r.caseText.replace('title: Unsafe bridges close', 'title: Unsafe bridges must close');
  const saved = await saveCase({ caseText: edited, ksg, title: 'Bridge clip', source: r.source, model: r.model });
  assert.equal(saved.ok, true);
  assert.ok(saved.caseUuid);
  const a1 = saved.map.nodes.find((n) => n.id === 'argument:A1');
  assert.equal(a1.title, 'Unsafe bridges must close');
  assert.ok(a1.ids.ksg, 'the inference has its KnowShowGo id');
  assert.ok(saved.map.nodes.filter((n) => n.kind === 'claim').every((n) => n.ids.ksg));
  assert.equal(saved.commit.provenance.method, 'model_extraction_accepted');
  assert.equal(saved.commit.provenance.sourceRef, 'https://www.youtube.com/watch?v=abcdefghijk');
  const bad = await saveCase({ caseText: 'C1 [nonsense', ksg, title: 'x' });
  assert.equal(bad.ok, false, 'text that does not compose is not stored');
});

test('TIN-006 a YouTube link is fetched with yt-dlp; when it is missing, or YouTube asks to sign in, the reason says what to do instead', async () => {
  assert.equal(youtubeId('https://youtu.be/abcdefghijk?t=3'), 'abcdefghijk');
  assert.equal(youtubeId('https://www.youtube.com/watch?v=abcdefghijk&list=x'), 'abcdefghijk');
  assert.equal(youtubeId('https://example.com/watch?v=abcdefghijk'), null);
  const missing = await fetchYouTube('https://youtu.be/abcdefghijk', { exec: async () => { const e = new Error('spawn yt-dlp ENOENT'); e.code = 'ENOENT'; throw e; } });
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, 'not_installed');
  assert.match(missing.message, /paste|caption file/i);
  const bot = await fetchYouTube('https://youtu.be/abcdefghijk', { exec: async () => ({ code: 1, stdout: '', stderr: 'ERROR: [youtube] abcdefghijk: Sign in to confirm you’re not a bot.' }) });
  assert.equal(bot.reason, 'sign_in_required');
  assert.match(bot.message, /paste|caption file/i);
  const ok = await fetchYouTube('https://youtu.be/abcdefghijk', { exec: async (cmd, args) => { const out = args[args.indexOf('-o') + 1]; writeFileSync(`${out}.en.vtt`, VTT); return { code: 0, stdout: '', stderr: '' }; } });
  assert.equal(ok.ok, true);
  assert.equal(ok.text, VTT);
  const none = await fetchYouTube('https://youtu.be/abcdefghijk', { exec: async () => ({ code: 0, stdout: '', stderr: '' }) });
  assert.equal(none.reason, 'no_captions');
  const bad = await fetchYouTube('https://example.com/x', { exec: async () => { throw new Error('not called'); } });
  assert.equal(bad.reason, 'not_youtube');
});

// The server and the page, driven end to end with the model replayed from a file.
const PORT = 8800 + Math.floor(Math.random() * 90);
let server; let browser; let page;
const require = createRequire(import.meta.url);
let chromium = null;
try { ({ chromium } = require('playwright')); } catch { try { ({ chromium } = createRequire('/')('playwright')); } catch { chromium = null; } }

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'truth-tin-'));
  writeFileSync(join(dir, 'raw.json'), JSON.stringify(RAW));
  server = spawn('node', [join(root, 'scripts', 'serve.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, TRUTH_REPLAY_PROPOSAL: join(dir, 'raw.json'), TRUTH_YTDLP: join(dir, 'no-such-yt-dlp'), KSG_API_URL: '' } });
  await new Promise((resolve) => server.stdout.once('data', resolve));
});
after(async () => { await browser?.close(); server?.kill(); });

test('TIN-007 POST /api/extract maps pasted captions; a link YouTube cannot be fetched for answers 422 with the reason', async () => {
  const post = (body) => fetch(`http://127.0.0.1:${PORT}/api/extract`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const r = await post({ text: VTT });
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.ok, true);
  assert.ok(body.map.nodes.some((n) => n.id === 'argument:A1'));
  assert.equal(body.claims.find((c) => c.id === 'C3').at, 6);
  const u = await post({ url: 'https://youtu.be/abcdefghijk' });
  assert.equal(u.status, 422);
  assert.equal((await u.json()).reason, 'not_installed');
  assert.equal((await post({})).status, 400);
});

test('TIN-008 on the flow page, pasting a transcript and pressing Map draws the argument, and a claim shows who said it and when', { skip: chromium ? false : 'playwright not available' }, async () => {
  browser = await chromium.launch();
  page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${PORT}/flow.html`);
  await page.waitForSelector('.tf-node');
  await page.click('#transcript-in summary');
  await page.fill('#transcript-in textarea', VTT);
  await page.click('#transcript-in button.map');
  await page.waitForSelector('#said[data-ready]');
  await page.click('.tf-node[data-id="claim:C3"]');
  const said = await page.textContent('#said');
  assert.match(said, /REYES/);
  assert.match(said, /0:06/);
  const edit = await page.inputValue('.tf-compose textarea');
  assert.match(edit, /A1 \[deductive, reyes\]: C1, C2 => C3/);
});
