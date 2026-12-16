#!/usr/bin/env node
/**
 * truth — command line for TruthApp fixtures.
 *
 *   truth validate  <fixture-dir | patch.json>
 *   truth evaluate  <fixture-dir> [--commit N] [--json] [--quiet]
 *   truth report    <fixture-dir> [--commit N] [--format md|html] [--out FILE]
 *   truth history   <fixture-dir>
 *   truth diff      <fixture-dir> [--from N] [--to N]
 *   truth verify    <fixture-dir>
 *   truth compile   <case.json> [--out patch.json] [--message TEXT]
 *   truth fallacies [--verbose]
 *   truth syllogism "<premise>" "<premise>" "<conclusion>" [--json]   exit 0 valid, 1 invalid, 2 not a syllogism
 *   truth ksg-push  <fixture-dir> [--live] [--expect-release vX.Y.Z]
 *   truth compare   <fixture-dir> <ref> <ref>        ref = branch | branch@n | commit id
 *   truth logic     <fixture-dir> [claim id] [--ref R] [--datalog] [--json]
 *   truth concept   <fixture-dir> [concept id] [--ref R]
 *   truth map       <fixture-dir> [node id] [--ref R] [--json]   the argument map; with a claim id, its trace back to what it rests on
 *   truth compose   <file.truth> [--json] [--out patch.json] [--all] [--show]
 *   truth extract   <transcript.txt> --out case.truth [--model M] [--proposal raw.json]
 *                   a model proposes the reasoning (spends model budget); writes composer
 *                   text to edit and accept, and <out>.proposal.json with spans and what
 *                   was set aside. --proposal replays a saved raw answer without a model call
 *   truth flow      <case.truth> --html out.html [--title T] [--transcript t.txt --proposal raw.json]
 *                   one self-contained page: the flow chart, the map and (with the
 *                   transcript and the model's saved answer) who said each claim
 *   truth bundle    <fixture-dir> --out public/data/<name>.json
 *   truth demo      <fixture-dir>
 */

import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { compileCase } from './domain/authoring.mjs';
import { FALLACIES } from './domain/fallacies.mjs';
import { formatDiff, formatEvaluationDiff } from './domain/semantic-diff.mjs';
import { render as renderIr } from './logic/ir.mjs';
import { toProlog, toDatalog } from './logic/text.mjs';
import { claimExpression } from './logic/kb.mjs';
import { buildBundle } from './services/bundle.mjs';
import { compose } from './services/compose.mjs';
import { extractProposal, proposalToCase } from './services/extract.mjs';
import { buildArgumentMap, drill, trace } from './services/argument-map.mjs';
import { analyzeSyllogism, describeSyllogism } from './logic/syllogism.mjs';
import { assertValidPatch, snapshotProblems } from './domain/validate.mjs';
import { applyPatch, emptySnapshot } from './domain/truth-patch.mjs';
import { createFakeKsgClient, createKsgAdapter, createKsgClientFromEnv } from './adapters/ksg.mjs';
import { loadFixture, readFixture } from './adapters/local-fixture-store.mjs';
import { renderHtml } from './report/html.mjs';
import { renderMarkdown, LABEL_WORD } from './report/markdown.mjs';

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) { flags[key] = next; i += 1; } else flags[key] = true;
    } else positional.push(a);
  }
  return { positional, flags };
}

function commitAt(commits, n) {
  if (n === undefined) return commits.at(-1);
  const i = Number(n) - 1;
  if (!(i >= 0 && i < commits.length)) throw new Error(`commit index ${n} out of range 1..${commits.length}`);
  return commits[i];
}

async function withFixture(dir) {
  return loadFixture(dir);
}

const commands = {
  async validate({ positional }) {
    const target = positional[0];
    if (!target) throw new Error('validate needs a fixture dir or patch file');
    if (statSync(target).isDirectory()) {
      const { project, patches } = readFixture(target);
      let snapshot = emptySnapshot();
      for (const { file, patch } of patches) {
        assertValidPatch(patch);
        snapshot = applyPatch(snapshot, patch);
        console.log(`OK ${file}: ${patch.operations.length} operations`);
      }
      console.log(`OK ${project.id}: ${Object.keys(snapshot.units).length} units, ${Object.keys(snapshot.relations).length} relations`);
    } else {
      const patch = JSON.parse(readFileSync(target, 'utf8'));
      assertValidPatch(patch);
      const problems = snapshotProblems(applyPatch(emptySnapshot(), patch, { validate: false }));
      if (problems.length) { console.log('INVALID'); problems.forEach((p) => console.log('  -', p)); return 1; }
      console.log(`OK ${patch.id ?? target}: ${patch.operations.length} operations`);
    }
    return 0;
  },

  async evaluate({ positional, flags }) {
    const { store, commits } = await withFixture(positional[0]);
    const c = commitAt(commits, flags.commit);
    const ev = store.evaluate(c.id);
    if (flags.json) { console.log(JSON.stringify(ev, null, 2)); return 0; }
    const r = ev.result;
    const snap = store.getSnapshot(c.id);
    console.log(`${store.repository.title}`);
    console.log(`  commit ${c.id} · ${c.message}`);
    console.log(`  arguments: ${r.accepted.length} stand, ${r.rejected.length} defeated, ${r.undecided.length} contested`);
    if (r.thesis) console.log(`  thesis ${r.thesis.claim}: ${r.thesis.status}`);
    console.log();
    for (const id of Object.keys(r.labels)) {
      const a = snap.units[id];
      console.log(`  ${LABEL_WORD[r.labels[id]].padEnd(9)} ${id.padEnd(14)} [${(a.positionRef ?? '-').replace('position:', '')}] ${a.title}  — ${r.derivation[id].reason}`);
    }
    const syl = Object.entries(r.syllogisms ?? {});
    if (syl.length) {
      console.log('\nsyllogisms:');
      for (const [id, S] of syl) console.log(`  ${id.padEnd(14)} ${describeSyllogism(S)}${S.soundness ? `  — ${S.soundness.status}` : ''}`);
    }
    const forms = Object.entries(r.forms ?? {});
    if (forms.length) {
      console.log('\nforms:');
      for (const [id, F] of forms) console.log(`  ${id.padEnd(14)} ${F.kind === 'deductive' ? `${F.validity.padEnd(11)} ${F.name ?? F.fallacy?.name ?? 'by truth table'}` : `${F.strength.padEnd(11)} ${F.family.replace(/_/g, ' ')}${F.fallacy ? `: ${F.fallacy.name}` : ''}`}`);
    }
    console.log('\nfindings:');
    for (const f of r.findings) {
      if (flags.quiet && f.severity === 'info') continue;
      console.log(`  ${f.severity.padEnd(5)} ${f.code.padEnd(20)} ${(f.argument ?? f.claim ?? '').padEnd(14)} ${f.message}`);
    }
    return 0;
  },

  async report({ positional, flags }) {
    const { store, commits, project } = await withFixture(positional[0]);
    const ref = flags.ref ?? (flags.commit ? commitAt(commits, flags.commit).id : 'main');
    const commitId = store.resolveRef(ref);
    const history = store.listHistory(commitId);
    const evaluation = store.evaluate(commitId);
    const snapshot = store.getSnapshot(commitId);
    const prev = history[1] ?? null;
    const cmp = prev ? store.compare(prev.id, commitId) : null;
    const diff = cmp ? { ...cmp.diff, text: formatDiff(cmp.diff), evaluationText: formatEvaluationDiff(cmp.evaluation) } : null;
    const render = flags.format === 'html' ? renderHtml : renderMarkdown;
    const text = render({ snapshot, evaluation, project, history, diff });
    if (flags.out) { writeFileSync(flags.out, text); console.log(`wrote ${flags.out}`); } else process.stdout.write(text);
    return 0;
  },

  async history({ positional, flags }) {
    const { store } = await withFixture(positional[0]);
    for (const b of store.listBranches()) {
      console.log(`branch ${b.name} (${b.commits} commits, head ${b.head})`);
      if (flags.all || b.name === (flags.branch ?? 'main')) for (const c of store.listHistory(b.name).reverse()) console.log(`  ${c.id}  ${c.createdAt}  ${c.message}\n      patch ${c.patchHash.slice(7, 19)}  snapshot ${c.snapshotHash.slice(7, 19)}  parents ${c.parentRefs.join(',') || '-'}`);
    }
    return 0;
  },

  async compare({ positional }) {
    const [dir, fromRef, toRef] = positional;
    if (!fromRef || !toRef) throw new Error('compare <fixture> <ref> <ref>   (ref = branch, branch@n, or commit id)');
    const { store } = await withFixture(dir);
    const cmp = store.compare(fromRef, toRef);
    console.log(`${fromRef} (${cmp.from}) → ${toRef} (${cmp.to})   classes: ${cmp.diff.classes.join(', ') || '-'}`);
    console.log(formatDiff(cmp.diff));
    console.log(formatEvaluationDiff(cmp.evaluation));
    return 0;
  },

  async logic({ positional, flags }) {
    const [dir, unitId] = positional;
    const { store } = await withFixture(dir);
    const snapshot = store.getSnapshot(flags.ref ?? 'main');
    const names = Object.fromEntries(Object.values(snapshot.units).filter((u) => u.kind === 'concept').map((u) => [u.id, u.label]));
    const ids = unitId ? [unitId] : Object.values(snapshot.units).filter((u) => u.kind === 'claim').map((u) => u.id);
    for (const id of ids) {
      const u = snapshot.units[id];
      const ex = u ? claimExpression(u, snapshot) : null;
      if (!ex) { if (unitId) console.log(`${id}: no formal expression`); continue; }
      console.log(`${id}  ${u.text}`);
      console.log(`  IR:      ${renderIr(ex.ir, names)}   (${ex.from}${ex.valid.ok ? '' : ', INVALID: ' + ex.valid.diagnostics.map((d) => d.code).join(',')})`);
      console.log(`  Prolog:  ${toProlog(ex.ir, names)}`);
      if (flags.datalog) console.log(`  Datalog: ${toDatalog(ex.ir, names)}`);
      if (flags.json) console.log(JSON.stringify(ex.ir));
    }
    return 0;
  },

  async concept({ positional, flags }) {
    const [dir, conceptId] = positional;
    const { store } = await withFixture(dir);
    const snapshot = store.getSnapshot(flags.ref ?? 'main');
    const ids = conceptId ? [conceptId] : Object.values(snapshot.units).filter((u) => u.kind === 'concept').map((u) => u.id);
    for (const id of ids) {
      const x = store.explainConcept(id, flags.ref ?? 'main');
      if (!x.concept) { console.log(`${id}: unknown concept`); continue; }
      console.log(`${id}  ${x.concept.label}${x.concept.senseOf ? `  (sense of ${x.concept.senseOf})` : ''}${x.concept.ksgRef ? `  KSG ${x.concept.ksgRef}` : '  (local, not yet in KSG)'}`);
      if (x.concept.definition) console.log(`  ${x.concept.definition}`);
      if (x.concept.aliases?.length) console.log(`  aliases: ${x.concept.aliases.join(', ')}`);
      console.log(`  used by claims: ${x.claims.join(', ') || '-'}`);
      console.log(`  arguments affected by a grounding change: ${x.arguments.join(', ') || '-'}`);
      if (x.competingSenses.length) console.log(`  competing senses: ${x.competingSenses.join(', ')}`);
    }
    return 0;
  },

  async compose({ positional, flags }) {
    const text = readFileSync(positional[0], 'utf8');
    const result = compose(text);
    if (flags.json) { console.log(JSON.stringify(result, null, 2)); return result.ok ? 0 : 1; }
    if (flags.out && result.patch) { writeFileSync(flags.out, JSON.stringify(result.patch, null, 2) + '\n'); console.log(`wrote ${flags.out}`); }
    const lines = text.split(/\r?\n/);
    console.log(`${result.ok ? 'OK' : 'FAILED'} at stage ${result.stage}${result.summary ? ` · ${result.summary.units} units · ${result.summary.accepted} stand / ${result.summary.rejected} defeated · red ${result.summary.red} yellow ${result.summary.yellow} green ${result.summary.green}${result.summary.thesis ? ' · thesis ' + result.summary.thesis : ''}` : ''}`);
    for (const d of result.diagnostics) {
      if (d.state === 'green' && !flags.all) continue;
      const where = d.line ? `${positional[0]}:${d.line.line}` : '(no line)';
      console.log(`  ${d.state.toUpperCase().padEnd(6)} ${where.padEnd(34)} ${d.code.padEnd(20)} ${d.message}`);
      if (d.line && flags.show) console.log(`         > ${lines[d.line.line - 1]}`);
    }
    return result.ok ? 0 : 1;
  },

  async extract({ positional, flags }) {
    if (!positional[0] || !flags.out) { console.log('usage: truth extract <transcript.txt> --out case.truth [--model M] [--proposal raw.json]'); return 1; }
    const transcript = readFileSync(positional[0], 'utf8');
    let propose;
    if (flags.proposal) {
      const output = JSON.parse(readFileSync(flags.proposal, 'utf8'));
      propose = async () => ({ output, model: 'replayed', usage: null });
    } else {
      const { createClaudeProposer } = await import('./adapters/claude.mjs');
      propose = createClaudeProposer(flags.model ? { model: flags.model } : {});
    }
    const proposal = await extractProposal({ transcript, propose });
    writeFileSync(flags.out, proposalToCase(proposal));
    writeFileSync(`${flags.out}.proposal.json`, JSON.stringify(proposal, null, 2) + '\n');
    console.log(`wrote ${flags.out}: ${proposal.claims.length} claims, ${proposal.arguments.length} arguments, ${proposal.attacks.length} attacks proposed by ${proposal.model}`);
    for (const r of proposal.rejected) console.log(`  set aside ${r.id}: ${r.reason}${r.text ? ` ("${r.text}")` : ''}`);
    console.log(`nothing is judged yet: edit ${flags.out}, then run truth compose on it (or paste it in the composer) to accept it`);
    return 0;
  },

  async flow({ positional, flags }) {
    if (!positional[0] || !flags.html) { console.log('usage: truth flow <case.truth> --html out.html [--title T] [--transcript t.txt --proposal raw.json]'); return 1; }
    const { renderStandalone } = await import('./services/standalone.mjs');
    let said = [];
    let model = null;
    if (flags.transcript && flags.proposal) {
      const { mapTranscript } = await import('./services/map-transcript.mjs');
      const output = JSON.parse(readFileSync(flags.proposal, 'utf8'));
      const m = await mapTranscript({ input: { text: readFileSync(flags.transcript, 'utf8') }, propose: async () => ({ output, model: flags.model ?? 'a model', usage: null }) });
      said = m.claims;
      model = m.model;
    }
    const text = readFileSync(positional[0], 'utf8');
    const r = compose(text);
    if (!r.ok) { for (const d of r.diagnostics.filter((x) => x.state === 'red')) console.log(`line ${d.line?.line ?? '?'}: ${d.message}`); return 1; }
    const title = flags.title ?? /^issue\s*:\s*(.+)$/im.exec(text)?.[1]?.trim() ?? 'Argument map';
    writeFileSync(flags.html, renderStandalone({ map: r.map, title, said, model, source: flags.source ?? null }));
    console.log(`wrote ${flags.html}`);
    return 0;
  },

  async bundle({ positional, flags }) {
    const { store, project } = await withFixture(positional[0]);
    const bundle = buildBundle({ store, project });
    const text = JSON.stringify(bundle);
    if (flags.out) { writeFileSync(flags.out, text); console.log(`wrote ${flags.out} (${(text.length / 1024).toFixed(0)} KB, ${bundle.commits.length} commits, ${bundle.branches.length} branches)`); } else process.stdout.write(text);
    return 0;
  },

  async diff({ positional, flags }) {
    const { store, commits } = await withFixture(positional[0]);
    const to = commitAt(commits, flags.to);
    const from = flags.from ? commitAt(commits, flags.from) : commits[commits.indexOf(to) - 1] ?? null;
    const d = store.diff(from ? from.id : null, to.id);
    console.log(`${from ? from.id : '(empty)'} → ${to.id}   classes: ${d.classes.join(', ') || '-'}`);
    console.log(formatDiff(d));
    return 0;
  },

  async verify({ positional }) {
    const { store, commits } = await withFixture(positional[0]);
    for (const c of commits) { const v = store.verify(c.id); console.log(`${v.ok ? 'OK' : 'BAD'} ${c.id}${v.ok ? '' : ' ' + JSON.stringify(v)}`); if (!v.ok) return 1; }
    return 0;
  },

  async compile({ positional, flags }) {
    const c = JSON.parse(readFileSync(positional[0], 'utf8'));
    const patch = compileCase(c, { message: flags.message ?? undefined });
    assertValidPatch(patch);
    const problems = snapshotProblems(applyPatch(emptySnapshot(), patch, { validate: false }));
    if (problems.length) { console.error('compiled case is not valid:'); problems.forEach((p) => console.error('  -', p)); return 1; }
    const text = JSON.stringify(patch, null, 2) + '\n';
    if (flags.out) { writeFileSync(flags.out, text); console.log(`wrote ${flags.out}: ${patch.operations.length} operations`); } else process.stdout.write(text);
    return 0;
  },

  async fallacies({ flags }) {
    for (const d of Object.values(FALLACIES)) { console.log(`${d.name.padEnd(26)} ${d.category.padEnd(12)} ${d.definition}`); if (flags.verbose) console.log(`${''.padEnd(26)} test: ${d.test}`); }
    return 0;
  },

  async map({ positional, flags }) {
    const [dir, nodeId] = positional;
    const { store } = await withFixture(dir);
    const commitId = store.resolveRef(flags.ref ?? 'main');
    const map = buildArgumentMap({ snapshot: store.getSnapshot(commitId), evaluation: store.evaluate(commitId).result });
    if (flags.json) { console.log(JSON.stringify(nodeId ? { drill: drill(map, nodeId), trace: trace(map, nodeId) } : map, null, 2)); return 0; }
    const line = (n) => (n.kind === 'claim' ? `${n.id}  [${n.basis}, ${n.standing}]  ${n.label}` : n.kind === 'inference' ? `${n.id}  [${n.reasoning}${n.verdict ? `, ${n.verdict}` : ''}, ${n.label}]  ${n.form ?? n.title}${n.fallacies.length ? `  — ${n.fallacies.map((f) => f.name).join('; ')}` : ''}` : `${n.id}  [${n.termKind ?? 'term'}]  ${n.label}${n.definition ? `: ${n.definition}` : ''}`);
    if (!nodeId) {
      const s = map.summary;
      console.log(`${s.counts.claims} claims, ${s.counts.inferences} inferences, ${s.counts.terms} terms, ${s.counts.attacks} attacks`);
      if (s.thesis) console.log(`thesis ${s.thesis}: ${s.thesisStanding}`);
      if (s.assumptions.length) { console.log('assumptions the thesis rests on:'); for (const a of s.assumptions) console.log(`  ${a.id}  ${a.label}`); }
      if (s.problems.length) { console.log('problem steps:'); for (const p of s.problems) console.log(`  ${p.id}  ${p.title}  [${p.label}${p.verdict ? `, ${p.verdict}` : ''}]${p.fallacies.length ? `  — ${p.fallacies.join('; ')}` : ''}`); }
      return 0;
    }
    const d = drill(map, nodeId);
    if (!d) { console.log(`${nodeId}: not in the map`); return 1; }
    console.log(line(d.node));
    if (d.node.kind === 'claim') {
      for (const i of d.supportedBy) { console.log(`  from ${line(i)}`); for (const p of i.premises) console.log(`    ${line(p)}`); }
      for (const t of d.terms) console.log(`  term ${line(t)}`);
      const t = trace(map, nodeId);
      if (t.restsOn.length) { console.log('  rests on:'); for (const c of t.restsOn) console.log(`    ${line(c)}`); }
    } else if (d.node.kind === 'inference') {
      for (const p of d.premises) console.log(`  premise ${line(p)}`);
      if (d.conclusion) console.log(`  so ${line(d.conclusion)}`);
      if (d.node.counterexample) console.log(`  counterexample: ${Object.entries(d.node.counterexample).map(([k, v]) => `${k} = ${v}`).join(', ')}`);
      for (const a of d.attackers) console.log(`  attacked (${a.operator}) by ${line(a)}`);
    } else for (const c of d.usedBy) console.log(`  used by ${line(c)}`);
    return 0;
  },

  async syllogism({ positional, flags }) {
    if (positional.length !== 3) throw new Error('syllogism needs three sentences: two premises and a conclusion');
    const a = analyzeSyllogism({ premises: positional.slice(0, 2), conclusion: positional[2] });
    if (flags.json) { console.log(JSON.stringify(a, null, 2)); return a.applicable ? (a.validity === 'invalid' ? 1 : 0) : 2; }
    console.log(describeSyllogism(a));
    if (!a.applicable) { if (a.unparsed?.length) console.log(`  could not read: ${a.unparsed.map((t) => JSON.stringify(t)).join(', ')}`); return 2; }
    console.log(`  major "${a.terms.major}" · minor "${a.terms.minor}" · middle "${a.terms.middle}"`);
    for (const f of a.fallacies) console.log(`  ${f.name}: ${f.message}`);
    return a.validity === 'invalid' ? 1 : 0;
  },

  async 'ksg-push'({ positional, flags }) {
    const client = flags.live ? await createKsgClientFromEnv() : createFakeKsgClient();
    const ksg = createKsgAdapter({ client, ownerUserId: process.env.KSG_OWNER ?? null });
    const expected = flags['expect-release'] ? { expected_release: flags['expect-release'] } : {};
    await ksg.connect(expected);
    const { store, commits } = await loadFixture(positional[0], { ksg });
    console.log(`${flags.live ? 'pushed' : 'mirrored into fake client'}: ${commits.length} commits, ${ksg.objectUuids.size} objects, ${ksg.assertionIds.size} relation assertions`);
    const rep = ksg.formalizationReport(store.getSnapshot(commits.at(-1).id));
    console.log(`  cast: ${rep.propositions} Proposition, ${rep.claims} Claim, ${rep.utterances} Utterance`);
    const infCounts = Object.values(rep.arguments).reduce((a, i) => ((a[i.decision] = (a[i.decision] ?? 0) + 1), a), {});
    if (Object.keys(infCounts).length) console.log(`  KSG inference: ${Object.entries(infCounts).map(([d, n]) => `${n} ${d}`).join(', ')}`);
    if (rep.unresolvedSymbols.length && flags.verbose) {
      console.log('  unresolved terms (E001 — not formalisable until grounded):');
      for (const u of rep.unresolvedSymbols) console.log(`    ${u.claim}: '${u.symbol}' (${u.status})`);
    } else if (rep.unresolvedSymbols.length) {
      console.log(`  unresolved terms: ${rep.unresolvedSymbols.length} (pass --verbose to list; these stay Utterances)`);
    }
    if (!flags.live) console.log('(no --live: nothing left the machine; set KSG_API_URL and pass --live to write to KnowShowGo)');
    return 0;
  },

  async demo({ positional }) {
    const dir = positional[0];
    console.log('== validate'); await commands.validate({ positional: [dir], flags: {} });
    console.log('\n== history'); await commands.history({ positional: [dir], flags: {} });
    console.log('\n== verify'); await commands.verify({ positional: [dir], flags: {} });
    console.log('\n== evaluate (head)'); await commands.evaluate({ positional: [dir], flags: { quiet: true } });
    console.log('\n== diff (previous → head)'); await commands.diff({ positional: [dir], flags: {} });
    const { store } = await withFixture(dir);
    for (const b of store.listBranches()) if (b.name !== 'main') { console.log(`\n== compare main → ${b.name}`); await commands.compare({ positional: [dir, 'main', b.name], flags: {} }); }
    return 0;
  }
};

export async function main(argv = process.argv.slice(2)) {
  const { positional, flags } = parseArgs(argv);
  const [command, ...rest] = positional;
  if (!command || flags.help || !(command in commands)) {
    console.log(`truth <command> ...\n\ncommands: ${Object.keys(commands).join(', ')}\n\nsee src/cli.mjs header for options`);
    return command ? 1 : 0;
  }
  return commands[command]({ positional: rest, flags });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then((code) => process.exit(code ?? 0)).catch((err) => { console.error(err.message ?? err); process.exit(1); });
}
