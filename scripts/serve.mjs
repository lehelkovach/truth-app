#!/usr/bin/env node
/** Static server for public/ (no dependencies). `node scripts/serve.mjs [port]` */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compose } from '../src/services/compose.mjs';
import { mapTranscript, saveCase } from '../src/services/map-transcript.mjs';
import { createKsgAdapter, createKsgClientFromEnv } from '../src/adapters/ksg.mjs';

// The model behind /api/extract: a saved answer replayed (tests, demos), else Claude when a key is set.
async function proposer() {
  if (process.env.TRUTH_REPLAY_PROPOSAL) {
    const output = JSON.parse(await readFile(process.env.TRUTH_REPLAY_PROPOSAL, 'utf8'));
    return async () => ({ output, model: 'replayed', usage: null });
  }
  if (!process.env.ANTHROPIC_API_KEY && !process.env.CLAUDE_API_KEY) return null;
  const { createClaudeProposer } = await import('../src/adapters/claude.mjs');
  return createClaudeProposer();
}
const MAX_BODY = 2_000_000;

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'public');
const types = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const port = Number(process.argv[2] ?? process.env.PORT ?? 8787);
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
const readBody = (req) => new Promise((resolve, reject) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > MAX_BODY) { reject(new Error('the request is too large')); req.destroy(); } }); req.on('end', () => resolve(b)); });

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  // The composer endpoint (spec §25 shape): text in, diagnostics with lines out. Nothing is stored.
  if (url.pathname === '/api/compose' && req.method === 'POST') {
    try {
      const { text } = JSON.parse(await readBody(req) || '{}');
      return json(res, 200, compose(String(text ?? '')));
    } catch (e) { return json(res, 400, { error: e.message }); }
  }
  // A video's words in, the proposed map out. Nothing is stored.
  if (url.pathname === '/api/extract' && req.method === 'POST') {
    try {
      const { text, url: link } = JSON.parse(await readBody(req) || '{}');
      if (!text && !link) return json(res, 400, { ok: false, reason: 'no_input', message: 'Send text (a transcript or captions) or url (a YouTube link).' });
      const propose = await proposer();
      if (!propose) return json(res, 503, { ok: false, reason: 'no_model_key', message: 'No model key is set on this server (ANTHROPIC_API_KEY or CLAUDE_API_KEY).' });
      const r = await mapTranscript({ input: { text, url: link }, propose });
      return json(res, r.ok || r.map ? 200 : 422, r);
    } catch (e) { return json(res, 500, { ok: false, reason: e.reason ?? 'error', message: e.message }); }
  }
  // What the person accepted (edited or not), stored in KnowShowGo.
  if (url.pathname === '/api/save' && req.method === 'POST') {
    try {
      const { caseText, title, source, model } = JSON.parse(await readBody(req) || '{}');
      if (!process.env.KSG_API_URL) return json(res, 503, { ok: false, reason: 'no_ksg', message: 'KnowShowGo is not configured on this server (KSG_API_URL), so nothing was stored.' });
      const ksg = createKsgAdapter({ client: await createKsgClientFromEnv(), ownerUserId: process.env.KSG_OWNER ?? null });
      await ksg.connect({});
      const r = await saveCase({ caseText, ksg, title, source, model });
      return json(res, r.ok ? 200 : 422, r);
    } catch (e) { return json(res, 500, { ok: false, reason: 'error', message: e.message }); }
  }
  if (url.pathname === '/api/compose/example') {
    try { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); return res.end(await readFile(join(root, '..', 'fixtures', 'hermione', 'source', 'case.truth'))); } catch { res.writeHead(404); return res.end(''); }
  }
  const path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = join(root, path === '/' || path === '\\' ? 'index.html' : path);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404); res.end('not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`TruthApp UI at http://127.0.0.1:${port}/`));
