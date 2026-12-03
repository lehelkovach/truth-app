/**
 * Read a case back from KnowShowGo alone.
 *
 * `readCase({ client, caseUuid })` starts from the case object the adapter
 * writes on every commit, follows it to the current object of each unit and
 * the assertion of each relation, and rebuilds the snapshot from the objects'
 * own properties. References stored as KnowShowGo uuids are turned back into
 * unit ids. Nothing is read from local files.
 */

const rows = async (client, subject) => {
  const out = {};
  for (const a of (await client.get_assertions({ subject })) ?? []) if (!(a.predicate in out)) out[a.predicate] = typeof a.object === 'string' ? a.object : a.object == null ? '' : typeof a.object === 'object' ? JSON.stringify(a.object) : String(a.object);
  return out;
};

export async function readCase({ client, caseUuid }) {
  if (!caseUuid) throw new Error('readCase needs the KnowShowGo uuid of a case');
  const index = await rows(client, caseUuid);
  if (!index.members) throw new Error(`${caseUuid} is not a TruthApp case (no members property)`);
  const members = JSON.parse(index.members);
  const idOf = new Map(members.map(([id, uuid]) => [uuid, id]));
  const fromKsgRefs = (v) => (typeof v === 'string' ? idOf.get(v) ?? v : Array.isArray(v) ? v.map(fromKsgRefs) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fromKsgRefs(x)])) : v);
  const units = {};
  const problems = [];
  for (const [id, uuid] of members) {
    const p = await rows(client, uuid);
    if (!p.truthFields) { problems.push(`${id} (${uuid}) has no truthFields`); continue; }
    const unit = {};
    for (const [prop, field, enc] of JSON.parse(p.truthFields)) {
      if (!(prop in p)) { problems.push(`${id}: property ${prop} missing`); continue; }
      unit[field] = enc === 's' ? p[prop] : enc === 'r' ? idOf.get(p[prop]) ?? p[prop] : fromKsgRefs(JSON.parse(p[prop]));
    }
    units[id] = { ...unit, id, kind: p.truthUnitKind };
  }
  const relations = {};
  for (const r of JSON.parse(index.relations ?? '[]')) {
    const extra = fromKsgRefs(r.extra);
    let edge = r.fallback;
    if (r.assertion) {
      const a = ((await client.get_assertions({ uuid: r.assertion })) ?? [])[0];
      if (a) edge = { from: idOf.get(a.subject) ?? a.subject, operator: a.predicate, to: idOf.get(a.object) ?? a.object };
      else problems.push(`${extra.id}: assertion ${r.assertion} not found`);
    }
    if (!edge) { problems.push(`${extra.id}: no assertion recorded`); continue; }
    relations[extra.id] = { ...extra, ...edge };
  }
  return {
    project: JSON.parse(index.project ?? '{}'), commit: index.commit ?? null, branch: index.branch ?? 'main', snapshotHash: index.snapshotHash || null,
    snapshot: { units, relations }, ksgIds: Object.fromEntries(members), problems
  };
}
