/**
 * TruthApp against KnowShowGo's own code, not an imitation of it.
 *
 * `scripts/ksg-local-server.mjs` boots the real KnowShowGo server from a
 * sibling checkout with its in-memory store. These tests are skipped when
 * that checkout (or its dependencies) is absent, which is the case in CI:
 * the KnowShowGo repository is private. Run them with `npm run ksg:engine`
 * next to a `../knowshowgo` checkout that has had `npm ci`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createKsgAdapter, createFakeKsgClient } from '../src/adapters/ksg.mjs';
import { loadFixture } from '../src/adapters/local-fixture-store.mjs';
import { ksgRepoAvailable, startLocalKsg } from '../scripts/ksg-local-server.mjs';
import { fixture } from './helpers.mjs';

const skip = ksgRepoAvailable() ? false : 'no ../knowshowgo checkout with dependencies (set KSG_REPO)';

async function pushed(client) {
  const ksg = createKsgAdapter({ client });
  await ksg.connect({});
  const { store, commits } = await loadFixture(fixture('hermione'), { ksg });
  return { ksg, report: ksg.formalizationReport(store.getSnapshot(commits.at(-1).id)) };
}

async function realClient(baseUrl) {
  const { KnowShowGoClient } = await import('@lehelkovach/knowshowgo-client');
  return new KnowShowGoClient({ baseUrl, defaultOwnerUserId: 'truth-app-test' });
}

test('ENGINE-001 the real KnowShowGo server casts and judges the hermione case exactly as the offline fake does', { skip }, async () => {
  const local = await startLocalKsg();
  try {
    const live = await pushed(await realClient(local.baseUrl));
    const fake = await pushed(createFakeKsgClient());
    assert.deepEqual(
      { propositions: live.report.propositions, claims: live.report.claims, utterances: live.report.utterances },
      { propositions: fake.report.propositions, claims: fake.report.claims, utterances: fake.report.utterances }
    );
    assert.deepEqual(live.report.arguments, fake.report.arguments);
    assert.equal(live.report.propositions, 4);
    assert.equal(live.report.arguments['argument:A1'].decision, 'valid');
    assert.equal(live.report.arguments['argument:A1'].rule, 'universal_modus_ponens');
  } finally { await local.close(); }
});

test('ENGINE-002 the real engine refuses the argument whose conclusion does not follow, and accepts it once the missing premise is supplied', { skip }, async () => {
  const local = await startLocalKsg();
  try {
    const client = await realClient(local.baseUrl);
    const seen = [];
    const infer = client.evaluateLogicInference.bind(client);
    client.evaluateLogicInference = async (a) => { const r = await infer(a); seen.push(r); return r; };
    await pushed(client);
    // Commit 2 adds A2 (C1, C2 ⊢ "Hermione has fur"); the engine names why it fails.
    const refused = seen.find((r) => r.decision === 'invalid');
    assert.ok(refused, 'one inference was refused');
    assert.equal(refused.diagnostics[0].code, 'I002');
    assert.equal(refused.inferenceRevision, 'logic-ir-infer@0.0.1');
    // Every accepted inference names its rule and the premise objects it used, by KnowShowGo uuid.
    for (const r of seen.filter((x) => x.decision === 'valid')) {
      assert.equal(r.rule, 'universal_modus_ponens');
      assert.equal(r.from.length, 2);
      assert.equal(r.derivedHash, r.conclusionHash);
    }
    // The server is the real one: it reports its own release, not the contract server's.
    const release = await (await fetch(`${local.baseUrl}/api/release`)).json();
    assert.match(release.release, /^v0\.2\.\d+$/);
    assert.notEqual(release.release, 'v0.2.20');
  } finally { await local.close(); }
});
