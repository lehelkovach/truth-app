/**
 * One mapped argument as one HTML file: the flow chart, the map, who said each
 * claim and the words they used, with nothing to install and nothing fetched.
 * It opens from disk, from an e-mail attachment or on a phone. It is a file the
 * owner shares if he chooses; writing it publishes nothing.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { renderStandalone } from '../src/services/standalone.mjs';
import { mapTranscript } from '../src/services/map-transcript.mjs';

const dir = new URL('../fixtures/lincoln-ottawa/source/', import.meta.url);
const text = readFileSync(new URL('transcript.txt', dir), 'utf8');
const output = JSON.parse(readFileSync(new URL('proposal.raw.json', dir), 'utf8'));
const lincoln = () => mapTranscript({ input: { text }, propose: async () => ({ output, model: 'claude-opus-5-5', usage: null }) });

test('FLOW-001 the page carries the chart, the map and what was said, fetches nothing, and cannot be broken out of by a claim\'s words', async () => {
  const r = await lincoln();
  r.map.nodes.find((n) => n.kind === 'claim').label += ' </script><script>alert(1)</script>';
  const html = renderStandalone({ map: r.map, title: 'Lincoln at Ottawa', said: r.claims, source: 'Lincoln-Douglas debates, 1858', model: r.model });
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<title>Lincoln at Ottawa<\/title>/);
  assert.match(html, /mountFlowChart/);
  assert.ok(!/<script[^>]+src=|<link[^>]+href="http|@import|fetch\(/.test(html), 'nothing is fetched');
  assert.equal((html.match(/<\/script>/gi) ?? []).length, (html.match(/<script/gi) ?? []).length, 'no claim text closes a script');
  assert.match(html, /proposed by claude-opus-5-5/i, 'says the map is a model proposal');
  assert.match(html, /Lincoln-Douglas debates, 1858/);
});

test('FLOW-002 the head of the page says, in words, where the case stands: the thesis, the steps that fail, the objections and how they fared', async () => {
  const r = await lincoln();
  const html = renderStandalone({ map: r.map, title: 'Lincoln at Ottawa', said: r.claims });
  assert.match(html, /Thesis/);
  assert.match(html, /established/);
  assert.match(html, /1 objection<\/b> made as a bare claim: 1 answered and defeated/);
  assert.match(html, /not said and supplied/);
});

test('FLOW-003 truth flow writes the page from composer text', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'flow-')), 'case.html');
  const caseFile = join(mkdtempSync(join(tmpdir(), 'flow-')), 'c.truth');
  spawnSync(process.execPath, ['-e', `require('fs').writeFileSync(${JSON.stringify(caseFile)}, 'issue: Is it raining?\\nC1 [certain]: If it is raining, the ground is wet.\\nC2 [certain]: The ground is wet.\\nC3 [derived]: It is raining.\\nA1 [deductive]: C1, C2 => C3\\n')`]);
  const run = spawnSync(process.execPath, ['src/cli.mjs', 'flow', caseFile, '--html', out], { cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr + run.stdout);
  assert.ok(existsSync(out));
  assert.match(readFileSync(out, 'utf8'), /Is it raining\?/);
});

test('FLOW-004 opened from disk in a browser, the chart draws, and a click on a claim shows who said it and the words', async () => {
  const { chromium } = createRequire('/')('playwright');
  const r = await lincoln();
  const file = join(mkdtempSync(join(tmpdir(), 'flow-')), 'lincoln.html');
  const { writeFileSync } = await import('node:fs');
  writeFileSync(file, renderStandalone({ map: r.map, title: 'Lincoln at Ottawa', said: r.claims }));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`file://${file}`);
    await page.waitForSelector('.tf-node');
    assert.ok((await page.$$('.tf-node')).length >= 10);
    await page.click('.tf-node:has-text("eighty years")');
    const said = await page.textContent('#said');
    assert.match(said, /LINCOLN/);
    assert.match(said, /eighty years/);
    assert.deepEqual(errors, []);
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(width <= 390, `no sideways scroll on a phone (${width})`);
  } finally { await browser.close(); }
});
