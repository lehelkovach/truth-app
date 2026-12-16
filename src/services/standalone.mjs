/**
 * One mapped argument as one HTML file: the flow chart module inlined, the map
 * and what each speaker said embedded as data, a few lines up top that say
 * where the case stands. Nothing is fetched, so it opens from disk, as an
 * attachment or on a phone. Writing the file publishes nothing.
 */
import { readFileSync } from 'node:fs';

const CHART = readFileSync(new URL('../../public/flowchart.mjs', import.meta.url), 'utf8');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Inside a <script>, only "</" can end it early; "<\/" means the same to JavaScript.
const inScript = (s) => s.replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--');
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const short = (id) => String(id).split(':').slice(1).join(':') || id;

/** Where the case stands, in a few plain sentences. */
function headline(map) {
  const node = Object.fromEntries(map.nodes.map((n) => [n.id, n]));
  const out = [];
  const t = map.summary?.thesis ? node[map.summary.thesis] : null;
  if (t) out.push(`<p><b>Thesis</b> (${esc(short(t.id))}): “${esc(t.label)}” — <span class="st st-${esc(t.state)}">${esc(t.standing)}</span>.</p>`);
  const red = map.nodes.filter((n) => n.kind === 'inference' && n.state === 'red');
  if (red.length) {
    out.push(`<p><b>${red.length} step${red.length > 1 ? 's' : ''} fail${red.length > 1 ? '' : 's'}:</b></p><ul>${red.map((n) => {
      const why = n.fallacies?.length ? n.fallacies.map((f) => f.name).join(', ') : String(n.reason ?? n.label).replace(/\b(?:argument|claim):/g, '');
      return `<li><a href="#" data-go="${esc(n.id)}">${esc(short(n.id))} ${esc(n.title ?? '')}</a> — ${esc(why)}</li>`;
    }).join('')}</ul>`);
  }
  const objections = map.nodes.filter((n) => n.kind === 'claim' && n.objection);
  if (objections.length) {
    const by = (w) => objections.filter((n) => n.objection === w).length;
    const parts = [['stands', 'unanswered'], ['defeated', 'answered and defeated'], ['contested', 'contested']].filter(([w]) => by(w)).map(([w, say]) => `${by(w)} ${say}`);
    out.push(`<p><b>${objections.length} objection${objections.length > 1 ? 's' : ''}</b> made as a bare claim: ${parts.join(', ')}.</p>`);
  }
  const unstated = map.nodes.filter((n) => n.kind === 'claim' && n.unstated).length;
  if (unstated) out.push(`<p>${unstated} premise${unstated > 1 ? 's were' : ' was'} not said and supplied to complete a step (dotted).</p>`);
  return out.join('\n');
}

/**
 * @param {{ map: object, title: string, said?: object[], source?: string, model?: string|null }} input
 *   `said` is mapTranscript's `claims` (id, speaker, quote, at, link, unstated, completes).
 */
export function renderStandalone({ map, title, said = [], source = null, model = null }) {
  const saidById = Object.fromEntries(said.map((c) => [`claim:${c.id}`, c]));
  const counts = map.summary?.counts ?? {};
  const provenance = model
    ? `Proposed by ${esc(model)} from the words said, then judged by TruthApp's evaluators. A proposal is not a finding: check each step.`
    : 'Judged by TruthApp\'s evaluators.';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
:root{--bg:#fbfaf7;--fg:#1d1d1b;--muted:#6b6962;--line:#dedbd2;--card:#fff;--red:#c62828;--green:#2e7d32;--yellow:#b26a00;--accent:#3949ab}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#141414;--fg:#ecebe6;--muted:#a09d95;--line:#3a3a3a;--card:#1e1e1e;--red:#ef5350;--green:#66bb6a;--yellow:#ffb74d;--accent:#8fa4ff}}
:root[data-theme="dark"]{--bg:#141414;--fg:#ecebe6;--muted:#a09d95;--line:#3a3a3a;--card:#1e1e1e;--red:#ef5350;--green:#66bb6a;--yellow:#ffb74d;--accent:#8fa4ff}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
header{padding:16px;border-bottom:1px solid var(--line);max-width:1100px}
h1{font-size:20px;margin:0 0 4px}
.meta{color:var(--muted);font-size:13px;margin:0 0 10px}
header p{margin:6px 0}
header ul{margin:4px 0 8px;padding-left:20px}
header a{color:var(--accent)}
.st{font-weight:600}.st-green{color:var(--green)}.st-red{color:var(--red)}.st-yellow{color:var(--yellow)}
#said{padding:10px 16px;border-bottom:1px solid var(--line);background:var(--card);font-size:14px;min-height:42px}
#said q{font-style:italic}
#chart{height:78vh;min-height:520px}
@media (max-width:900px){#chart{height:auto}}
footer{padding:12px 16px;color:var(--muted);font-size:12px}
</style>
</head>
<body>
<header>
<h1>${esc(title)}</h1>
<p class="meta">${source ? `${esc(source)} · ` : ''}${counts.claims ?? 0} claims, ${counts.inferences ?? 0} steps, ${counts.attacks ?? 0} attacks · ${provenance}</p>
${headline(map)}
</header>
<div id="said">Tap a box to see who said it and the words they used.</div>
<div id="chart"></div>
<footer>Green holds, amber needs review, red fails. A dashed box is assumed, a dotted one was not said. Red dashed lines are attacks. Made with TruthApp.</footer>
<script type="module">
${inScript(CHART)}
const map = ${json(map)};
const said = ${json(saidById)};
const escHtml = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clock = (t) => { const m = Math.floor(t / 60); return \`\${m}:\${String(Math.floor(t % 60)).padStart(2, '0')}\`; };
const said$ = document.getElementById('said');
function showSaid(id) {
  const c = said[id];
  if (!c) { said$.textContent = 'Tap a box to see who said it and the words they used.'; return; }
  if (c.unstated) { said$.innerHTML = \`<b>Not said.</b> Supplied to complete \${escHtml((c.completes ?? []).join(', '))} for \${escHtml(c.speaker)}'s side.\`; return; }
  said$.innerHTML = \`Said by <b>\${escHtml(c.speaker)}</b>\${c.at != null ? \` at \${c.link ? \`<a href="\${escHtml(c.link)}" target="_blank" rel="noopener">\${clock(c.at)}</a>\` : clock(c.at)}\` : ''}: <q>\${escHtml(c.quote)}</q>\`;
}
const chart = mountFlowChart(document.getElementById('chart'), map, { view: 'all', onSelect: showSaid });
for (const a of document.querySelectorAll('header [data-go]')) a.addEventListener('click', (ev) => { ev.preventDefault(); chart.select(a.dataset.go, { scroll: true }); document.getElementById('chart').scrollIntoView({ behavior: 'smooth' }); });
</script>
</body>
</html>
`;
}
