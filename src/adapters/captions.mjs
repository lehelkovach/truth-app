/**
 * A video's words as a transcript. Reads WebVTT (YouTube's auto-captions
 * included, whose lines roll and repeat), SRT, and the text YouTube's "Show
 * transcript" panel copies (a timestamp line, then its words). Anything else is
 * taken as a plain transcript, speaker turns and all.
 *
 * readCaptions(text) -> { format, transcript, cues, timeAt(offset) }
 *   cues: [{ at: seconds, start, end }], offsets into `transcript`
 *
 * fetchYouTube(url, { exec }) runs yt-dlp for the captions only (no video).
 * YouTube often asks servers to sign in; that is reported, never worked around.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

const seconds = (h, m, s) => Number(h || 0) * 3600 + Number(m) * 60 + Number(String(s).replace(',', '.'));
const clean = (s) => s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

function build(pieces, format) {
  // pieces: [{ at, text }] in order; joined with single spaces.
  let transcript = '';
  const cues = [];
  for (const p of pieces) {
    if (!p.text) continue;
    if (transcript) transcript += ' ';
    cues.push({ at: p.at, start: transcript.length, end: transcript.length + p.text.length });
    transcript += p.text;
  }
  const timeAt = (offset) => {
    let hit = null;
    for (const c of cues) { if (c.start <= offset) hit = c; else break; }
    return hit ? hit.at : null;
  };
  return { format, transcript, cues, timeAt };
}

/** Words of `next` that repeat the tail of what was already said are dropped. */
function newWords(said, next) {
  const a = said.split(' ');
  const b = next.split(' ');
  for (let k = Math.min(a.length, b.length); k > 0; k -= 1) {
    if (a.slice(a.length - k).join(' ').toLowerCase() === b.slice(0, k).join(' ').toLowerCase()) return b.slice(k).join(' ');
  }
  return next;
}

function readVtt(text) {
  const pieces = [];
  let said = '';
  const blocks = text.replace(/\r/g, '').split(/\n\s*\n/);
  for (const block of blocks) {
    const lines = block.split('\n');
    const i = lines.findIndex((l) => /-->/.test(l));
    if (i < 0) continue;
    const m = /(?:(\d+):)?(\d{1,2}):(\d{2}(?:\.\d+)?)\s*-->/.exec(lines[i]);
    const at = m ? seconds(m[1], m[2], m[3]) : null;
    const words = clean(lines.slice(i + 1).join(' '));
    if (!words) continue;
    const fresh = newWords(said, words);
    if (!fresh) continue;
    pieces.push({ at, text: fresh });
    said = `${said} ${fresh}`.trim().split(' ').slice(-60).join(' ');
  }
  return build(pieces, 'vtt');
}

function readSrt(text) {
  const pieces = [];
  for (const block of text.replace(/\r/g, '').split(/\n\s*\n/)) {
    const lines = block.trim().split('\n');
    const i = lines.findIndex((l) => /-->/.test(l));
    if (i < 0) continue;
    const m = /(\d+):(\d{2}):(\d{2}[,.]\d+)\s*-->/.exec(lines[i]);
    pieces.push({ at: m ? seconds(m[1], m[2], m[3]) : null, text: clean(lines.slice(i + 1).join(' ')) });
  }
  return build(pieces, 'srt');
}

const STAMP = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/;

function readPanel(text) {
  const pieces = [];
  let at = null;
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const stamp = STAMP.exec(line);
    if (stamp) { at = seconds(stamp[1], stamp[2], stamp[3]); continue; }
    const inline = /^(?:(\d+):)?(\d{1,2}):(\d{2})\s+(.+)$/.exec(line);
    if (inline) { pieces.push({ at: seconds(inline[1], inline[2], inline[3]), text: clean(inline[4]) }); continue; }
    pieces.push({ at, text: clean(line) });
  }
  return build(pieces, 'youtube-panel');
}

export function readCaptions(text) {
  const t = String(text ?? '');
  if (/^﻿?WEBVTT/.test(t)) return readVtt(t);
  if (/^\s*\d+\s*\n\d+:\d{2}:\d{2}[,.]\d+\s*-->/.test(t)) return readSrt(t);
  const lines = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const stamped = lines.filter((l) => STAMP.test(l) || /^(?:\d+:)?\d{1,2}:\d{2}\s+\S/.test(l)).length;
  if (lines.length && stamped >= Math.max(2, lines.length / 4)) return readPanel(t);
  const plain = { format: 'text', transcript: t, cues: [], timeAt: () => null };
  return plain;
}

export function youtubeId(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'music.youtube.com') id = u.searchParams.get('v') ?? (/^\/(?:shorts|live|embed)\/([^/]+)/.exec(u.pathname)?.[1] ?? null);
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

const INSTEAD = 'Paste the transcript (YouTube: "…" under the video → Show transcript, then copy) or upload a caption file (.vtt or .srt).';

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = '';
    p.stdout.on('data', (d) => { stdout += d; });
    p.stderr.on('data', (d) => { stderr += d; });
    p.on('error', reject);
    p.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

/**
 * @param {string} url
 * @param {{ exec?: Function, bin?: string, lang?: string }} [options]
 * @returns {Promise<{ ok: true, text: string, id: string } | { ok: false, reason: string, message: string }>}
 */
export async function fetchYouTube(url, { exec = run, bin = process.env.TRUTH_YTDLP || 'yt-dlp', lang = 'en' } = {}) {
  const id = youtubeId(url);
  if (!id) return { ok: false, reason: 'not_youtube', message: `That is not a YouTube video link. ${INSTEAD}` };
  const dir = mkdtempSync(join(tmpdir(), 'truth-yt-'));
  const out = join(dir, id);
  try {
    let r;
    try {
      r = await exec(bin, ['--skip-download', '--write-subs', '--write-auto-subs', '--sub-langs', `${lang}.*,${lang}`, '--sub-format', 'vtt', '--no-playlist', '-o', out, `https://www.youtube.com/watch?v=${id}`]);
    } catch (e) {
      if (e.code === 'ENOENT') return { ok: false, reason: 'not_installed', message: `yt-dlp is not installed on this server, so the link cannot be fetched. ${INSTEAD}` };
      throw e;
    }
    if (/sign in to confirm|not a bot|cookies/i.test(r.stderr)) return { ok: false, reason: 'sign_in_required', message: `YouTube asked this server to sign in, so the captions could not be fetched from here. ${INSTEAD}` };
    const file = readdirSync(dir).filter((f) => f.endsWith('.vtt')).sort((a, b) => Number(/\.en\.vtt$/.test(b)) - Number(/\.en\.vtt$/.test(a)))[0];
    if (r.code !== 0 && !file) return { ok: false, reason: 'fetch_failed', message: `${(r.stderr.trim().split('\n').pop() || 'yt-dlp failed').slice(0, 300)} ${INSTEAD}` };
    if (!file) return { ok: false, reason: 'no_captions', message: `The video has no ${lang} captions. ${INSTEAD}` };
    return { ok: true, id, text: readFileSync(join(dir, file), 'utf8') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
