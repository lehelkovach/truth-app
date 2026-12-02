#!/usr/bin/env node
/**
 * Boot the real KnowShowGo server from a sibling checkout, in memory.
 *
 *   node scripts/ksg-local-server.mjs [port]      (KSG_REPO=../knowshowgo)
 *
 * Unlike scripts/ksg-contract-server.mjs, which only imitates the routes the
 * push path uses, this is KnowShowGo's own code: its Logic IR engine, its
 * prototype matcher, its store interface with the in-memory backend. Nothing
 * is persisted and nothing leaves the machine.
 */
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
export const ksgRepo = () => resolve(process.env.KSG_REPO ?? join(here, '..', '..', 'knowshowgo'));
export const ksgRepoAvailable = () => existsSync(join(ksgRepo(), 'src', 'server', 'rest-api.js')) && existsSync(join(ksgRepo(), 'node_modules', 'express'));

// Deterministic stand-in for an embedding model; search quality is not under test here.
const embedFn = async (text) => { const v = new Array(128).fill(0); for (let i = 0; i < Math.min(text.length, 128); i += 1) v[i] = text.charCodeAt(i) / 1000; return v; };

export async function startLocalKsg({ port = 0 } = {}) {
  if (!ksgRepoAvailable()) throw new Error(`no KnowShowGo checkout with dependencies at ${ksgRepo()} (set KSG_REPO, run npm ci there)`);
  const load = (p) => import(pathToFileURL(join(ksgRepo(), p)).href);
  const [{ KnowShowGo }, { InMemoryMemory }, { createApp }] = await Promise.all([load('src/knowshowgo.js'), load('src/memory/in-memory.js'), load('src/server/rest-api.js')]);
  const ksg = new KnowShowGo({ embedFn, memory: new InMemoryMemory() });
  const app = createApp({ ksg });
  const server = await new Promise((ok) => { const s = app.listen(port, '127.0.0.1', () => ok(s)); });
  return { server, ksg, baseUrl: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((ok) => server.close(ok)) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { baseUrl } = await startLocalKsg({ port: Number(process.argv[2] ?? 3900) });
  console.log(`KnowShowGo (in memory) at ${baseUrl}`);
}
