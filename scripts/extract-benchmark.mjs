#!/usr/bin/env node
/**
 * G6 live benchmark: a model extracts each answer-key transcript N times; each
 * proposal is checked against the transcript and scored against the key.
 * Spends model budget (Opus 5.5 at $4 / $20 per million input / output
 * tokens), so it only runs when asked:
 *
 *   node scripts/extract-benchmark.mjs --runs 3 [--cases bridge-debate,mind-body] [--model claude-opus-5-5] [--out .AGENT/reports]
 *
 * Writes <out>/<date>-g6-extraction.json (every proposal, score and usage)
 * and prints one line per run. Reads the key from ANTHROPIC_API_KEY or
 * CLAUDE_API_KEY.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractProposal } from '../src/services/extract.mjs';
import { scoreProposal, loadAnswerKey } from '../src/services/score-extraction.mjs';
import { createClaudeProposer, DEFAULT_MODEL } from '../src/adapters/claude.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : fallback; };
const runs = Number(arg('runs', '3'));
const cases = arg('cases', 'bridge-debate,reading-programme,mind-body').split(',');
const model = arg('model', DEFAULT_MODEL);
const outDir = join(root, arg('out', '.AGENT/reports'));
const PRICE = { 'claude-opus-5-5': { input: 4, output: 20 } }; // USD per million tokens

const propose = createClaudeProposer({ model });
const f2 = (x) => x.toFixed(2);
const jobs = [];
for (const name of cases) {
  const key = await loadAnswerKey(join(root, 'fixtures', name));
  for (let run = 1; run <= runs; run += 1) jobs.push({ name, key, run });
}
// Runs go out in parallel; each is an independent request.
const results = await Promise.all(jobs.map(async ({ name, key, run }) => {
  const started = Date.now();
  try {
    const proposal = await extractProposal({ transcript: key.transcript, propose });
    const score = scoreProposal({ proposal, key });
    const price = PRICE[model];
    const cost = price ? (proposal.usage.input_tokens * price.input + proposal.usage.output_tokens * price.output) / 1e6 : null;
    console.log(`${name} #${run}: claims P ${f2(score.claims.precision)} R ${f2(score.claims.recall)} | args P ${f2(score.arguments.precision)} R ${f2(score.arguments.recall)} | attacks ${score.attacks.matched}/${score.attacks.key} (edges ${score.attacks.edgesMatched}) | hallucinated ${score.hallucinated} | verdicts ${f2(score.verdicts.agreement)} labels ${f2(score.labels.agreement)} | thesis ${score.thesis.match} | $${cost?.toFixed(3)} ${((Date.now() - started) / 1000).toFixed(0)}s`);
    return { case: name, run, ms: Date.now() - started, model: proposal.model, usage: proposal.usage, cost, score, proposal };
  } catch (e) {
    console.log(`${name} #${run}: ERROR ${e.reason ?? ''} ${e.message}`);
    return { case: name, run, ms: Date.now() - started, error: { reason: e.reason ?? 'error', message: e.message, usage: e.usage ?? null } };
  }
}));
await mkdir(outDir, { recursive: true });
const file = join(outDir, `${new Date().toISOString().slice(0, 10)}-g6-extraction.json`);
await writeFile(file, `${JSON.stringify({ schema: 'truth-extraction-benchmark', version: '0.1', model, runs, cases, results }, null, 2)}\n`);
const spent = results.reduce((s, r) => s + (r.cost ?? 0), 0);
console.log(`wrote ${file}; spent about $${spent.toFixed(2)}`);
