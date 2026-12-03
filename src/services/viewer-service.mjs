/**
 * What a viewer needs from KnowShowGo, in two calls. Both read KnowShowGo
 * only; nothing here touches local files.
 *
 *   listCases({ client })            the stored cases, latest version of each
 *   caseMap({ client, caseUuid })    the argument map of one case, built from
 *                                    its stored objects, every node carrying
 *                                    its KnowShowGo id
 *
 * The evaluation is run here, from the stored units, by the same evaluators
 * as everywhere else; the viewer draws the result and decides nothing.
 */
import { readCase } from '../adapters/ksg-reader.mjs';
import { evaluateSnapshot, EVALUATOR_ID, EVALUATOR_VERSION } from '../domain/argumentation.mjs';
import { buildArgumentMap } from './argument-map.mjs';

export async function listCases({ client, limit = 100 }) {
  const res = await client.list_objects({ category: 'TruthCase', limit });
  const rows = Array.isArray(res) ? res : res?.objects ?? res?.items ?? [];
  return rows
    .map((r) => { const [project, branch = 'main'] = String(r.objectLineageKey ?? r.object_lineage_key ?? '').split('@'); return { uuid: r.uuid, title: r.title ?? project, project, branch, version: r.version ?? null, updatedAt: r.createdAt ?? null }; })
    .sort((a, b) => a.title.localeCompare(b.title) || a.branch.localeCompare(b.branch));
}

export async function caseMap({ client, caseUuid }) {
  const stored = await readCase({ client, caseUuid });
  const evaluation = evaluateSnapshot(stored.snapshot);
  const map = buildArgumentMap({ snapshot: stored.snapshot, evaluation, ksgIds: stored.ksgIds });
  return { caseUuid, project: stored.project, branch: stored.branch, commit: stored.commit, evaluator: `${EVALUATOR_ID}@${EVALUATOR_VERSION}`, problems: stored.problems, map };
}
