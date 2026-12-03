/**
 * G3: KnowShowGo is the store. A case pushed to KnowShowGo can be read back
 * from KnowShowGo alone and gives the same units, relations, evaluation and
 * argument map. Run twice: against the offline fake (always), and against
 * KnowShowGo's own server in memory (skipped when ../knowshowgo is absent).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createKsgAdapter, createFakeKsgClient } from '../src/adapters/ksg.mjs';
import { readCase } from '../src/adapters/ksg-reader.mjs';
import { listCases, caseMap } from '../src/services/viewer-service.mjs';
import { loadFixture } from '../src/adapters/local-fixture-store.mjs';
import { evaluateSnapshot } from '../src/domain/argumentation.mjs';
import { buildArgumentMap } from '../src/services/argument-map.mjs';
import { ksgRepoAvailable, startLocalKsg } from '../scripts/ksg-local-server.mjs';
import { fixture } from './helpers.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$|^(obj|asr)-\d+$/;

async function roundTrip(client, name, { upTo = null } = {}) {
  const ksg = createKsgAdapter({ client });
  await ksg.connect({});
  const { store, commits } = await loadFixture(fixture(name), { ksg, upTo });
  const head = commits.at(-1).id;
  const local = store.getSnapshot(head);
  const caseUuid = ksg.caseUuid('main');
  const remote = await readCase({ client, caseUuid });
  return { ksg, local, remote, caseUuid, head, store, client };
}

function sameCase({ local, remote, ksg }, { singleBranch = false } = {}) {
  assert.deepEqual(Object.keys(remote.snapshot.units), Object.keys(local.units));
  for (const id of Object.keys(local.units)) assert.deepEqual(remote.snapshot.units[id], local.units[id], id);
  assert.deepEqual(remote.snapshot.relations, local.relations);
  const mapOf = (snapshot) => buildArgumentMap({ snapshot, evaluation: evaluateSnapshot(snapshot), ksgIds: remote.ksgIds });
  assert.deepEqual(mapOf(remote.snapshot), mapOf(local));
  // Every unit has its own KnowShowGo id. (The adapter's own table holds the
  // latest write across branches, so it is compared only on single-branch cases.)
  assert.deepEqual(Object.keys(remote.ksgIds), Object.keys(local.units));
  for (const [id, uuid] of Object.entries(remote.ksgIds)) assert.match(uuid, UUID, id);
  assert.equal(new Set(Object.values(remote.ksgIds)).size, Object.keys(local.units).length);
  if (singleBranch) assert.deepEqual(remote.ksgIds, Object.fromEntries(Object.keys(local.units).map((id) => [id, ksg.objectUuids.get(id)])));
}

const cases = (make, skip = false) => {
  test(`RT-001 ${make.label}: a case with formal logic and terms reads back unchanged`, { skip }, async () => {
    const env = await make();
    try { sameCase(await roundTrip(env.client, 'hermione')); } finally { await env.close(); }
  });

  test(`RT-002 ${make.label}: attacks, fallacy annotations and sources read back unchanged, and the map is the same`, { skip }, async () => {
    const env = await make();
    try {
      const rt = await roundTrip(env.client, 'ai-risk', { upTo: 1 });
      sameCase(rt, { singleBranch: true });
      assert.ok(Object.keys(rt.local.relations).length > 10);
      // Each relation is its own KnowShowGo assertion, with an id.
      for (const id of Object.keys(rt.local.relations)) assert.match(rt.ksg.assertionIds.get(id) ?? '', UUID, id);
    } finally { await env.close(); }
  });

  test(`RT-003 ${make.label}: references inside stored objects are KnowShowGo ids, not local names`, { skip }, async () => {
    const env = await make();
    try {
      const { ksg, remote, local } = await roundTrip(env.client, 'hermione');
      const props = async (uuid) => Object.fromEntries((await env.client.get_assertions({ subject: uuid })).map((a) => [a.predicate, String(a.object)]));
      const arg = await props(ksg.objectUuids.get('argument:A1'));
      assert.deepEqual(JSON.parse(arg.premises), ['claim:C1', 'claim:C2'].map((c) => ksg.objectUuids.get(c)));
      assert.equal(arg.conclusion, ksg.objectUuids.get('claim:C3'));
      const claim = await props(ksg.objectUuids.get('claim:C1'));
      assert.ok(!/concept:mammal/.test(claim.terms), 'terms point at Concept uuids');
      assert.ok(claim.terms.includes(ksg.objectUuids.get('concept:mammal')));
      const concept = await props(ksg.objectUuids.get('concept:mammal'));
      assert.equal(concept.label, 'mammal');
      assert.equal(concept.gloss, 'An animal of the class Mammalia.');
      assert.equal(concept.lexicalCategory, 'predicate');
      assert.equal(remote.project.id, 'repo:hermione');
      assert.ok(Object.keys(local.units).length > 0 && remote.commit);
    } finally { await env.close(); }
  });

  test(`RT-004 ${make.label}: a later commit is a new version of the case, and reading gives the latest`, { skip }, async () => {
    const env = await make();
    try {
      const one = await roundTrip(env.client, 'hermione', { upTo: 1 });
      assert.equal(one.remote.snapshot.units['argument:A2'], undefined);
      const env2 = await make();
      try {
        const two = await roundTrip(env2.client, 'hermione');
        assert.ok(two.remote.snapshot.units['argument:A2']);
        assert.equal(two.remote.commit, two.head);
        // A branch is its own case lineage: main is untouched by the repair branch.
        const repair = await readCase({ client: two.client, caseUuid: two.ksg.caseUuid('repair') });
        assert.deepEqual(repair.snapshot.units, two.store.getSnapshot('repair').units);
        assert.equal(repair.branch, 'repair');
        assert.ok(repair.snapshot.units['claim:C7'] && !two.remote.snapshot.units['claim:C7']);
        assert.notEqual(repair.ksgIds['argument:A2'], two.remote.ksgIds['argument:A2']);
      } finally { await env2.close(); }
    } finally { await env.close(); }
  });

  test(`RT-005 ${make.label}: a viewer lists the stored cases and gets the map of one by its KnowShowGo id`, { skip }, async () => {
    const env = await make();
    try {
      const { local, ksg } = await roundTrip(env.client, 'hermione');
      const list = await listCases({ client: env.client });
      assert.deepEqual(list.map((c) => `${c.project}@${c.branch}`), ['repo:hermione@main', 'repo:hermione@repair']);
      assert.equal(list[0].uuid, ksg.caseUuid('main'), 'the latest version of the main case');
      const got = await caseMap({ client: env.client, caseUuid: list[0].uuid });
      assert.equal(got.project.id, 'repo:hermione');
      assert.deepEqual(got.problems, []);
      const a1 = got.map.nodes.find((n) => n.id === 'argument:A1');
      assert.equal(a1.form, 'AAA-1 Barbara');
      assert.equal(a1.verdict, 'valid');
      assert.equal(got.map.nodes.find((n) => n.id === 'argument:A2').label, 'defeated');
      assert.equal(got.map.nodes.length, buildArgumentMap({ snapshot: local, evaluation: evaluateSnapshot(local) }).nodes.length);
      for (const n of got.map.nodes) assert.match(n.ids.ksg ?? '', UUID, `${n.id} carries its KnowShowGo id`);
    } finally { await env.close(); }
  });
};

const fake = async () => ({ client: createFakeKsgClient(), close: async () => {} });
fake.label = 'offline fake';
cases(fake);

const real = async () => {
  const local = await startLocalKsg();
  const { KnowShowGoClient } = await import('@lehelkovach/knowshowgo-client');
  return { client: new KnowShowGoClient({ baseUrl: local.baseUrl, defaultOwnerUserId: 'truth-app-test' }), close: local.close };
};
real.label = 'real KnowShowGo engine';
cases(real, ksgRepoAvailable() ? false : 'no ../knowshowgo checkout with dependencies (set KSG_REPO)');
