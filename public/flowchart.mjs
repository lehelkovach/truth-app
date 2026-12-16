/**
 * The logic flow chart: one self-contained module, no imports, no library.
 *
 *   mountFlowChart(element, map, { selected, onSelect, view, ksgHref })  draws an argument
 *   map (src/services/argument-map.mjs) and answers clicks.
 *   layoutFlow(map), drill(map, id), trace(map, claimId) are pure and run in
 *   Node as well, which is how they are tested.
 *
 * Reading direction is the direction of the reasoning: premises on top, the
 * inference under them, its conclusion under that. Terms are not boxes; they
 * open from the claims that use them. The component only displays what the
 * evaluators decided; it computes no verdict. Colours are the component's own
 * (`--tf-*`), light or dark by the reader's system setting unless `theme` is
 * given, so it looks the same on any host page.
 */

const byId = (map, id) => map.nodes.find((n) => n.id === id) ?? null;
const into = (map, id, role) => map.edges.filter((e) => e.to === id && e.role === role);
const outOf = (map, id, role) => map.edges.filter((e) => e.from === id && e.role === role);
const premisesOf = (map, inferenceId) => into(map, inferenceId, 'premise').sort((a, b) => a.order - b.order).map((e) => byId(map, e.from));

/** What a click on a node shows: the node and its immediate neighbourhood. */
export function drill(map, id) {
  const node = byId(map, id);
  if (!node) return null;
  if (node.kind === 'claim') {
    return {
      node,
      supportedBy: into(map, id, 'concludes').map((e) => ({ ...byId(map, e.from), premises: premisesOf(map, e.from) })),
      usedIn: outOf(map, id, 'premise').map((e) => byId(map, e.to)),
      terms: outOf(map, id, 'uses').map((e) => byId(map, e.to)),
      attackers: into(map, id, 'attacks').map((e) => ({ ...byId(map, e.from), operator: e.operator, at: e.at })),
      attacks: outOf(map, id, 'attacks').map((e) => ({ ...byId(map, e.to), operator: e.operator, at: e.at }))
    };
  }
  if (node.kind === 'inference') {
    return {
      node,
      premises: premisesOf(map, id),
      conclusion: byId(map, outOf(map, id, 'concludes')[0]?.to),
      attackers: into(map, id, 'attacks').map((e) => ({ ...byId(map, e.from), operator: e.operator, at: e.at })),
      attacks: outOf(map, id, 'attacks').map((e) => ({ ...byId(map, e.to), operator: e.operator, at: e.at })),
      supporters: into(map, id, 'supports').map((e) => byId(map, e.from))
    };
  }
  return { node, usedBy: into(map, id, 'uses').map((e) => byId(map, e.from)) };
}

/** Walk a claim back through the inferences for it to the claims nothing argues for. */
export function trace(map, claimId) {
  const steps = [];
  const restsOn = [];
  const seen = new Set();
  const visit = (id, depth) => {
    if (seen.has(id)) return;
    seen.add(id);
    const supporters = into(map, id, 'concludes');
    if (!supporters.length) { const n = byId(map, id); if (n && id !== claimId) restsOn.push(n); return; }
    for (const e of supporters) {
      const premises = premisesOf(map, e.from);
      steps.push({ inference: e.from, conclusion: id, premises: premises.map((p) => p.id), depth });
      for (const p of premises) visit(p.id, depth + 1);
    }
  };
  visit(claimId, 0);
  return { claim: claimId, steps, restsOn };
}

const SIZE = { claim: { w: 230, h: 64 }, inference: { w: 230, h: 46 } };
const GAP = { x: 26, y: 54, pad: 24 };

/** Layered layout. Returns boxes for claims and inferences and the canvas size. */
export function layoutFlow(map, { only = null, perRow = 4 } = {}) {
  const drawn = map.nodes.filter((n) => (n.kind === 'claim' || n.kind === 'inference') && (!only || only.has(n.id)));
  const ids = new Set(drawn.map((n) => n.id));
  const flow = map.edges.filter((e) => (e.role === 'premise' || e.role === 'concludes') && ids.has(e.from) && ids.has(e.to));
  const parents = {}; const children = {};
  for (const n of drawn) { parents[n.id] = []; children[n.id] = []; }
  for (const e of flow) { parents[e.to].push(e.from); children[e.from].push(e.to); }
  // Rank = longest path from a node nothing leads into. A cycle is cut where it is re-entered.
  const rank = {}; const open = new Set();
  const rankOf = (id) => {
    if (id in rank) return rank[id];
    if (open.has(id)) return 0;
    open.add(id);
    const r = parents[id].length ? Math.max(...parents[id].map(rankOf)) + 1 : 0;
    open.delete(id);
    rank[id] = r;
    return r;
  };
  for (const n of drawn) rankOf(n.id);
  // A starting claim sits just above the first step that uses it, not in one wide top row.
  for (const n of drawn) if (!parents[n.id].length && children[n.id].length) rank[n.id] = Math.max(0, Math.min(...children[n.id].map((c) => rank[c])) - 1);
  // A bare objection (a claim that only attacks) sits beside what it attacks.
  const attacksOf = (id) => map.edges.filter((e) => e.role === 'attacks' && e.from === id && ids.has(e.to)).map((e) => e.to);
  for (let pass = 0; pass < 2; pass++) for (const n of drawn) if (!parents[n.id].length && !children[n.id].length && attacksOf(n.id).length) rank[n.id] = Math.min(...attacksOf(n.id).map((t) => rank[t]));
  const rows = [];
  for (const n of drawn) (rows[rank[n.id]] ??= []).push(n);
  const filled = rows.filter(Boolean);
  for (const row of filled) row.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  // Order each row by the average position of what feeds it, then of what it feeds.
  const pos = {};
  const place = () => filled.forEach((row) => row.forEach((n, i) => { pos[n.id] = i; }));
  place();
  const mean = (list) => (list.length ? list.reduce((s, x) => s + pos[x], 0) / list.length : null);
  for (let sweep = 0; sweep < 4; sweep += 1) {
    const side = sweep % 2 === 0 ? parents : children;
    const order = sweep % 2 === 0 ? filled : [...filled].reverse();
    for (const row of order) {
      const key = Object.fromEntries(row.map((n) => [n.id, mean(side[n.id]) ?? pos[n.id]]));
      row.sort((a, b) => key[a.id] - key[b.id] || a.id.localeCompare(b.id, 'en', { numeric: true }));
      row.forEach((n, i) => { pos[n.id] = i; });
    }
  }
  // A long row is wrapped, so a wide case scrolls down, not sideways.
  const wrapped = [];
  for (const row of filled) for (let i = 0; i < row.length; i += perRow) wrapped.push(row.slice(i, i + perRow));
  filled.length = 0;
  filled.push(...wrapped);
  const rowWidth = (row) => row.reduce((s, n) => s + SIZE[n.kind].w, 0) + GAP.x * (row.length - 1);
  const width = Math.max(...filled.map(rowWidth), 0) + GAP.pad * 2;
  const nodes = [];
  let y = GAP.pad;
  for (const row of filled) {
    let x = GAP.pad + (width - GAP.pad * 2 - rowWidth(row)) / 2;
    const h = Math.max(...row.map((n) => SIZE[n.kind].h));
    for (const n of row) {
      const s = SIZE[n.kind];
      nodes.push({ id: n.id, kind: n.kind, x: Math.round(x), y: Math.round(y + (h - s.h) / 2), w: s.w, h: s.h });
      x += s.w + GAP.x;
    }
    y += h + GAP.y;
  }
  return { nodes, width: Math.round(width), height: Math.round(y - GAP.y + GAP.pad) };
}

/* ---------- drawing (browser only below this line) ---------- */

const CSS = `
.tf{--tf-bg:#fbfaf7;--tf-fg:#1c1b19;--tf-muted:#6b6862;--tf-card:#fff;--tf-line:#d9d4c8;--tf-green:#2e7d32;--tf-red:#b3261e;--tf-yellow:#b26a00;--tf-accent:#3b5bdb;--tf-soft:#f1efe9}
@media (prefers-color-scheme:dark){.tf:not([data-tf-theme="light"]){--tf-bg:#141414;--tf-fg:#ecebe6;--tf-muted:#a09d95;--tf-card:#1e1e1e;--tf-line:#3a3a3a;--tf-green:#66bb6a;--tf-red:#ef5350;--tf-yellow:#ffb74d;--tf-accent:#8fa4ff;--tf-soft:#2a2a2a}}
.tf[data-tf-theme="dark"]{--tf-bg:#141414;--tf-fg:#ecebe6;--tf-muted:#a09d95;--tf-card:#1e1e1e;--tf-line:#3a3a3a;--tf-green:#66bb6a;--tf-red:#ef5350;--tf-yellow:#ffb74d;--tf-accent:#8fa4ff;--tf-soft:#2a2a2a}
.tf{display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:0;color:var(--tf-fg);font:13px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;min-height:0;height:100%}
.tf *{box-sizing:border-box}
.tf-scroll{overflow:auto;background:var(--tf-bg);min-height:320px}
.tf-canvas{position:relative;margin:0 auto}
.tf-canvas svg{position:absolute;inset:0;pointer-events:none}
.tf-node{position:absolute;display:flex;flex-direction:column;justify-content:center;gap:2px;padding:6px 10px;background:var(--tf-card);border:1.5px solid var(--tf-line);border-left-width:6px;border-radius:8px;cursor:pointer;overflow:hidden;text-align:left;font:inherit;color:inherit}
.tf-node:hover,.tf-node:focus-visible{border-color:var(--tf-accent);outline:none}
.tf-node .tf-t{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:12.5px}
.tf-node .tf-k{font-size:10.5px;color:var(--tf-muted);text-transform:uppercase;letter-spacing:.04em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tf-inference{border-radius:22px;background:var(--tf-soft);align-items:center;text-align:center}
.tf-inference .tf-t{font-weight:600;-webkit-line-clamp:1}
.tf-green{border-left-color:var(--tf-green)}.tf-red{border-left-color:var(--tf-red)}.tf-yellow{border-left-color:var(--tf-yellow)}
.tf-assumption{border-style:dashed}.tf-unstated{border-style:dotted;font-style:italic;opacity:.92}.tf-thesis{box-shadow:0 0 0 2px var(--tf-fg)}
.tf-selected{border-color:var(--tf-accent);box-shadow:0 0 0 3px var(--tf-accent)}
.tf-dim{opacity:.28}.tf-edge.tf-dim{opacity:.12}
.tf-edge{fill:none;stroke:var(--tf-muted);stroke-width:1.5}
.tf-edge.tf-attacks{stroke:var(--tf-red);stroke-dasharray:6 4}
.tf-edge.tf-supports{stroke:var(--tf-green);stroke-dasharray:2 4}
.tf-edge.tf-path{stroke:var(--tf-accent);stroke-width:2.5}
.tf-side{border-left:1px solid var(--tf-line);background:var(--tf-card);overflow:auto;padding:12px 14px;min-height:0}
.tf-detail h2{font-size:15px;margin:0 0 6px}.tf-detail h4{margin:14px 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--tf-muted)}
.tf-detail p{margin:4px 0}.tf-detail ul{margin:4px 0;padding-left:18px}.tf-detail li{margin:3px 0}
.tf-b{display:inline-block;font:600 10px/1 system-ui;letter-spacing:.04em;text-transform:uppercase;padding:4px 7px;border-radius:999px;color:var(--tf-card);background:var(--tf-muted);margin:0 4px 4px 0}
.tf-b.tf-green{background:var(--tf-green)}.tf-b.tf-red{background:var(--tf-red)}.tf-b.tf-yellow{background:var(--tf-yellow)}
.tf-detail [data-go]{color:var(--tf-accent);cursor:pointer;text-decoration:underline;text-underline-offset:2px;font:inherit}
.tf-views button{font:inherit;font-size:11px;border:1px solid var(--tf-line);background:var(--tf-card);color:var(--tf-fg);padding:3px 9px;cursor:pointer}.tf-views button:first-child{border-radius:6px 0 0 6px}.tf-views button:last-child{border-radius:0 6px 6px 0;border-left:0}.tf-views button.tf-on{background:var(--tf-fg);color:var(--tf-card)}
.tf-chip{display:inline-block;cursor:pointer;font:inherit;color:var(--tf-fg)!important;border:1px solid var(--tf-line);background:var(--tf-soft);border-radius:999px;padding:2px 9px;margin:2px 4px 2px 0;text-decoration:none!important}
.tf-id{font:11px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--tf-muted);word-break:break-all}
.tf-detail table{border-collapse:collapse;font-size:12px}.tf-detail td{border:1px solid var(--tf-line);padding:3px 8px}
.tf-legend{display:flex;gap:12px;flex-wrap:wrap;font-size:11px;color:var(--tf-muted);padding:6px 12px;border-bottom:1px solid var(--tf-line);background:var(--tf-card);position:sticky;top:0;left:0;z-index:1}
.tf-legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}
@media (max-width:900px){.tf{grid-template-columns:1fr;height:auto}.tf-side{border-left:0;border-top:1px solid var(--tf-line)}}
`;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = (id) => id.split(':').slice(1).join(':') || id;
const go = (n, text) => `<a role="button" tabindex="0" data-go="${esc(n.id)}">${esc(text ?? n.label ?? n.title ?? n.id)}</a>`;
const badge = (text, state = '') => (text ? `<span class="tf-b ${state ? `tf-${state}` : ''}">${esc(text)}</span>` : '');
const STANDING = { established: 'green', defeated: 'red', open: 'yellow' };
const LABEL = { stands: 'green', defeated: 'red', contested: 'yellow' };
const VERDICT = { valid: 'green', strong: 'green', conditionally_valid: 'yellow', moderate: 'yellow', invalid: 'red', weak: 'red' };
const words = (s) => String(s ?? '').replace(/_/g, ' ');

let ksgLink = null; // set per mount: (uuid) => address of that object in a KnowShowGo viewer
function idLines(n) {
  const k = n.ids?.ksg;
  return `<p class="tf-id">id ${esc(n.ids?.local ?? n.id)}${k ? `<br>KnowShowGo ${ksgLink ? `<a class="tf-ksg" href="${esc(ksgLink(k))}">${esc(k)}</a>` : esc(k)}` : ''}</p>`;
}
function inferenceLine(i) {
  const what = [i.reasoning !== 'unclassified' ? i.reasoning : null, i.verdict ? words(i.verdict) : null, i.form].filter(Boolean).join(', ');
  return `${go(i, `${short(i.id)} ${i.title ?? ''}`.trim())}${what ? ` <span class="tf-id">${esc(what)}</span>` : ''}`;
}

/** One side of an attack: an argument by its id and title, a claim (a bare objection) by its words. */
function attackItem(a, withLabel) {
  const name = a.kind === 'claim' ? go(a) : go(a, `${short(a.id)} ${a.title ?? ''}`);
  const state = a.kind === 'claim' ? a.objection : a.label;
  return `<li>${name} <span class="tf-id">${esc(a.operator)}${a.at ? ` at ${esc(short(a.at))}` : ''}${withLabel && state ? `, ${esc(state)}` : ''}</span></li>`;
}

function detailHtml(map, id) {
  const d = drill(map, id);
  if (!d) return '<p class="tf-id">Click a box to see what it says and what it rests on.</p>';
  const n = d.node;
  if (n.kind === 'claim') {
    const t = trace(map, id);
    return `<h2>${esc(n.label)}</h2>
${badge(n.standing, STANDING[n.standing])}${badge(n.basis)}${badge(n.modality)}${n.thesis ? badge('thesis') : ''}${n.assumption ? badge('assumption', 'yellow') : ''}${n.unsupported ? badge('no support given', 'red') : ''}${n.unstated ? badge('not said', 'yellow') : ''}${n.objection ? badge(`objection ${n.objection}`, LABEL[n.objection]) : ''}
${n.notes ? `<p><i>${esc(n.notes)}</i></p>` : ''}
${n.unstated ? `<p><i>Not said by the speaker: ${esc(n.unstated)}. Delete it from the case text to judge the step as it was said.</i></p>` : ''}
${idLines(n)}
${d.supportedBy.length ? `<h4>Supported by</h4><ul>${d.supportedBy.map((i) => `<li>${inferenceLine(i)}<ul>${i.premises.map((p) => `<li>${go(p)}</li>`).join('')}</ul></li>`).join('')}</ul>` : `<h4>Supported by</h4><p>${n.assumption ? 'Nothing: it is assumed.' : n.basis === 'derived' ? 'No argument is given for it.' : `Nothing in this case argues for it; it is held as ${esc(n.basis)}.`}</p>`}
${t.restsOn.length ? `<h4>Rests on</h4><ul>${t.restsOn.map((c) => `<li>${go(c)} <span class="tf-id">${esc(c.basis)}${c.standing ? `, ${esc(c.standing)}` : ''}</span></li>`).join('')}</ul>` : ''}
${d.usedIn.length ? `<h4>Used as a premise in</h4><ul>${d.usedIn.map((i) => `<li>${inferenceLine(i)}</li>`).join('')}</ul>` : ''}
${d.attacks.length ? `<h4>Objects to</h4><ul>${d.attacks.map((a) => attackItem(a, true)).join('')}</ul>` : ''}
${d.attackers.length ? `<h4>Answered by</h4><ul>${d.attackers.map((a) => attackItem(a, true)).join('')}</ul>` : ''}
${d.terms.length ? `<h4>Terms</h4><p>${d.terms.map((x) => `<button type="button" class="tf-chip" data-go="${esc(x.id)}">${esc(x.label)}</button>`).join('')}</p>` : ''}
${n.sources?.length ? `<h4>Sources</h4><ul>${n.sources.map((s) => `<li>${esc(s.title ?? s.id)}${s.url ? ` <span class="tf-id">${esc(s.url)}</span>` : ''}</li>`).join('')}</ul>` : ''}`;
  }
  if (n.kind === 'inference') {
    return `<h2>${esc(short(n.id))}: ${esc(n.title ?? '')}</h2>
${badge(n.reasoning === 'unclassified' ? 'form not read' : n.reasoning)}${badge(n.verdict ? words(n.verdict) : '', VERDICT[n.verdict])}${badge(n.label, LABEL[n.label])}${n.soundness ? badge(n.soundness, n.soundness === 'sound' ? 'green' : n.soundness === 'unsound' ? 'red' : 'yellow') : ''}
${idLines(n)}
${n.form ? `<h4>Form</h4><p>${esc(n.form)}</p>` : n.reasoning === 'unclassified' ? '<h4>Form</h4><p>The sentences are not in a form the checkers read, so there is no formal verdict. It is judged by the attacks made on it.</p>' : ''}
${n.fallacies?.length ? `<h4>Fallacy</h4><ul>${n.fallacies.map((f) => `<li><b>${esc(f.name)}</b> <span class="tf-id">${esc(f.source)}${f.severity ? ` · ${esc(f.severity === 'fatal' ? 'no support at all' : 'weakens it')}` : ''}</span>${f.message ? `<br>${esc(f.message)}` : ''}${f.note ? `<br><i>${esc(f.note)}</i>` : ''}${f.contested ? `<br><b>Contested</b>${f.contested.by ? ` by ${esc(short(f.contested.by))}` : ''}: ${esc(f.contested.text)}` : ''}${f.test ? `<br><span class="tf-id">Check: ${esc(f.test)}</span>` : ''}</li>`).join('')}</ul>` : ''}
${n.counterexample ? `<h4>Counterexample</h4><p>The premises are true and the conclusion false when:</p><table>${Object.entries(n.counterexample).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v ? 'true' : 'false'}</td></tr>`).join('')}</table>` : ''}
${n.questions?.length ? `<h4>Open questions</h4><ul>${n.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>` : ''}
${n.soundnessReason ? `<h4>Soundness</h4><p>${esc(n.soundnessReason)}</p>` : ''}
${n.reason ? `<h4>Why it ${esc(n.label ?? 'is labelled so')}</h4><p>${esc(n.reason)}</p>` : ''}
<h4>Premises</h4><ul>${d.premises.map((p) => `<li>${go(p)} <span class="tf-id">${esc(p.basis)}${p.standing ? `, ${esc(p.standing)}` : ''}</span></li>`).join('')}</ul>
<h4>Conclusion</h4><p>${d.conclusion ? go(d.conclusion) : 'none'}</p>
${n.warrant ? `<h4>Warrant</h4><p>${esc(n.warrant)}</p>` : ''}
${d.attackers.length ? `<h4>Attacked by</h4><ul>${d.attackers.map((a) => attackItem(a, true)).join('')}</ul>` : ''}
${d.attacks.length ? `<h4>Attacks</h4><ul>${d.attacks.map((a) => attackItem(a, false)).join('')}</ul>` : ''}`;
  }
  return `<h2>${esc(n.label)}</h2>
${badge(n.termKind)}${n.equivocal ? badge('used in more than one sense', 'red') : ''}
${idLines(n)}
<h4>Definition</h4><p>${n.definition ? esc(n.definition) : 'No definition given.'}</p>
${n.aliases?.length ? `<h4>Also written</h4><p>${n.aliases.map(esc).join(', ')}</p>` : ''}
${n.senseOf ? `<h4>A sense of</h4><p>${esc(n.senseOf)}</p>` : ''}
<h4>Used in</h4><ul>${d.usedBy.map((c) => `<li>${go(c)}</li>`).join('') || '<li>no claim</li>'}</ul>`;
}

/** The boxes to light for a selection: a claim's whole support, an inference's step, a term's claims. */
function pathOf(map, id) {
  const d = drill(map, id);
  if (!d) return null;
  if (d.node.kind === 'claim') {
    const t = trace(map, id);
    return new Set([id, ...t.steps.flatMap((s) => [s.inference, ...s.premises])]);
  }
  if (d.node.kind === 'inference') return new Set([id, ...d.premises.map((p) => p.id), ...(d.conclusion ? [d.conclusion.id] : []), ...d.attackers.map((a) => a.id), ...d.attacks.map((a) => a.id)]);
  return new Set(d.usedBy.map((c) => c.id));
}

export function mountFlowChart(el, map, { selected = null, onSelect = null, view = null, onView = null, ksgHref = null, theme = null } = {}) {
  const doc = el.ownerDocument;
  if (!doc.getElementById('tf-style')) { const st = doc.createElement('style'); st.id = 'tf-style'; st.textContent = CSS; doc.head.appendChild(st); }
  const node = Object.fromEntries(map.nodes.map((n) => [n.id, n]));
  const boxCount = map.nodes.filter((n) => n.kind !== 'term').length;
  // 'line' shows one line of reasoning at a time; 'all' shows the whole case.
  let mode = view ?? (boxCount > 30 && map.summary?.thesis && node[map.summary.thesis] ? 'line' : 'all');
  let current = null; let anchor = null; let shown = null; let L = null; let at = {};
  const curve = (e) => {
    const a = at[e.from]; const b = at[e.to];
    if (!a || !b) return '';
    if (e.role === 'attacks' || e.role === 'supports') {
      if (Math.abs(a.y - b.y) > 4) {
        const down = a.y < b.y;
        const x1 = a.x + a.w / 2; const y1 = down ? a.y + a.h : a.y; const x2 = b.x + b.w / 2; const y2 = down ? b.y - 2 : b.y + b.h + 2; const mid = (y1 + y2) / 2;
        return `M${x1},${y1} C${x1},${mid} ${x2},${mid} ${x2},${y2}`;
      }
      const left = a.x + a.w / 2 > b.x + b.w / 2;
      const x1 = left ? a.x : a.x + a.w; const y1 = a.y + a.h / 2; const x2 = left ? b.x + b.w + 2 : b.x - 2; const y2 = b.y + b.h / 2;
      return `M${x1},${y1} C${(x1 + x2) / 2},${y1 - 30} ${(x1 + x2) / 2},${y2 - 30} ${x2},${y2}`;
    }
    const x1 = a.x + a.w / 2; const y1 = a.y + a.h; const x2 = b.x + b.w / 2; const y2 = b.y;
    const mid = (y1 + y2) / 2;
    return `M${x1},${y1} C${x1},${mid} ${x2},${mid} ${x2},${y2 - 2}`;
  };
  /** In line mode: the support of the anchor, plus whatever attacks a step on it. */
  const lineOf = (id) => {
    const p = pathOf(map, id);
    if (!p || !p.size) return null;
    const set = new Set(p);
    for (const e of map.edges) if (e.role === 'attacks' && set.has(e.to) && node[e.to]?.kind === 'inference') set.add(e.from);
    // ...and the replies to those objections, two exchanges deep.
    for (let k = 0; k < 2; k++) for (const e of map.edges) if (e.role === 'attacks' && set.has(e.to) && node[e.to]?.kind === 'claim' && node[e.to]?.objection) set.add(e.from);
    for (const x of [...set]) if (node[x]?.kind === 'inference') for (const e of map.edges) if ((e.role === 'premise' && e.to === x) || (e.role === 'concludes' && e.from === x)) set.add(e.role === 'premise' ? e.from : e.to);
    return set;
  };
  el.innerHTML = `<div class="tf"${theme ? ` data-tf-theme="${esc(theme)}"` : ''}><div class="tf-scroll"><div class="tf-legend"><span class="tf-views"><button type="button" data-view="line">One line of reasoning</button><button type="button" data-view="all">Whole case</button></span><span><i style="background:var(--tf-green)"></i>holds</span><span><i style="background:var(--tf-yellow)"></i>review</span><span><i style="background:var(--tf-red)"></i>fails</span><span>dashed box: assumption</span><span>rounded: step of reasoning</span><span style="color:var(--tf-red)">- - attack</span><span>Reasoning runs top to bottom.</span></div><div class="tf-canvas"></div></div><aside class="tf-side"><div class="tf-detail"></div></aside></div>`;
  const canvas = el.querySelector('.tf-canvas');
  const detail = el.querySelector('.tf-detail');
  const draw = () => {
    L = layoutFlow(map, { only: shown });
    at = Object.fromEntries(L.nodes.map((n) => [n.id, n]));
    const drawnEdges = map.edges.filter((e) => e.role !== 'uses' && at[e.from] && at[e.to]);
    const boxes = L.nodes.map((b) => {
      const n = node[b.id];
      const cls = ['tf-node', `tf-${n.kind}`, n.state && n.state !== 'none' && n.state !== 'unchecked' ? `tf-${n.state}` : '', n.assumption ? 'tf-assumption' : '', n.unstated ? 'tf-unstated' : '', n.thesis ? 'tf-thesis' : ''].filter(Boolean).join(' ');
      const kicker = n.kind === 'claim'
        ? [short(n.id), n.unstated ? 'not said' : n.objection ? 'objection' : n.basis, n.objection ?? n.standing].filter(Boolean).join(' · ')
        : [n.reasoning !== 'unclassified' ? n.reasoning : null, n.verdict ? words(n.verdict) : null, n.label].filter(Boolean).join(' · ');
      const text = n.kind === 'claim' ? n.label : `${short(n.id)}${n.form ? ` · ${n.form}` : n.fallacies?.[0] ? ` · ${n.fallacies[0].name}` : n.title ? ` · ${n.title}` : ''}`;
      return `<button type="button" class="${cls}" data-id="${esc(n.id)}" title="${esc(n.kind === 'claim' ? n.label : n.title ?? n.id)}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px"><span class="tf-t">${esc(text)}</span><span class="tf-k">${esc(kicker)}</span></button>`;
    }).join('');
    canvas.style.width = `${L.width}px`; canvas.style.height = `${L.height}px`;
    canvas.innerHTML = `<svg width="${L.width}" height="${L.height}" viewBox="0 0 ${L.width} ${L.height}"><defs><marker id="tf-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="context-stroke"/></marker></defs>${drawnEdges.map((e) => `<path class="tf-edge tf-${e.role}" data-from="${esc(e.from)}" data-to="${esc(e.to)}" marker-end="url(#tf-arrow)" d="${curve(e)}"/>`).join('')}</svg>${boxes}`;
    for (const b of el.querySelectorAll('[data-view]')) b.classList.toggle('tf-on', b.dataset.view === mode);
  };
  const select = (id, { silent = false, scroll = false, redraw = false } = {}) => {
    current = id && node[id] ? id : null;
    if (mode === 'line') {
      // Keep the line while clicking inside it; move to a new line when stepping outside.
      if (!anchor || !shown || (current && !shown.has(current)) || redraw) anchor = current ?? map.summary?.thesis ?? null;
      const next = anchor ? lineOf(anchor) : null;
      const changed = redraw || !shown || !next || next.size !== shown.size || [...next].some((x) => !shown.has(x));
      shown = next;
      if (changed) draw();
    } else if (shown || redraw || !L) { shown = null; anchor = null; draw(); }
    const path = current && mode === 'all' ? pathOf(map, current) : current && node[current].kind === 'term' ? pathOf(map, current) : null;
    for (const b of el.querySelectorAll('.tf-node')) {
      b.classList.toggle('tf-selected', b.dataset.id === current);
      b.classList.toggle('tf-path', !!path && path.has(b.dataset.id));
      b.classList.toggle('tf-dim', !!path && !path.has(b.dataset.id));
    }
    for (const p of el.querySelectorAll('.tf-edge')) {
      const on = !!path && path.has(p.dataset.from) && path.has(p.dataset.to);
      p.classList.toggle('tf-path', on && !p.classList.contains('tf-attacks'));
      p.classList.toggle('tf-dim', !!path && !on);
    }
    ksgLink = ksgHref;
    detail.innerHTML = current ? detailHtml(map, current) : `${map.summary?.thesis && node[map.summary.thesis] ? `<h2>${esc(node[map.summary.thesis].label)}</h2>${badge(map.summary.thesisStanding, STANDING[map.summary.thesisStanding])}${badge('thesis')}<p>${go(node[map.summary.thesis], 'Open the thesis and what it rests on')}</p>` : ''}${map.summary?.problems?.length ? `<h4>Steps that fail</h4><ul>${map.summary.problems.map((p) => `<li>${go(p, `${short(p.id)} ${p.title ?? ''}`)}${p.fallacies?.length ? ` <span class="tf-id">${esc(p.fallacies.join(', '))}</span>` : ''}</li>`).join('')}</ul>` : ''}${map.summary?.assumptions?.length ? `<h4>Assumptions the thesis rests on</h4><ul>${map.summary.assumptions.map((a) => `<li>${go(a)}</li>`).join('')}</ul>` : ''}<p class="tf-id">Click a box to see what it says and what it rests on.</p>`;
    if (scroll && current && at[current]) el.querySelector('.tf-node.tf-selected')?.scrollIntoView({ block: 'center', inline: 'center' });
    if (!silent && onSelect) onSelect(current);
  };
  el.querySelector('.tf-legend').addEventListener('click', (ev) => { const b = ev.target.closest('[data-view]'); if (!b || b.dataset.view === mode) return; mode = b.dataset.view; select(current, { silent: true, redraw: true, scroll: true }); if (onView) onView(mode); });
  canvas.addEventListener('click', (ev) => { const b = ev.target.closest('.tf-node'); select(b ? b.dataset.id : null); });
  detail.addEventListener('click', (ev) => { const b = ev.target.closest('[data-go]'); if (b) select(b.dataset.go, { scroll: true }); });
  detail.addEventListener('keydown', (ev) => { const b = ev.target.closest('[data-go]'); if (b && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); select(b.dataset.go, { scroll: true }); } });
  select(selected, { silent: true, scroll: true, redraw: true });
  return { select, get selected() { return current; }, get view() { return mode; }, get layout() { return L; } };
}
