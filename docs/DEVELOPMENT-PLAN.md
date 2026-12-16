# Development plan: gates to the North Star

## North Stars (the owner, 2026-12-02)

1. **Follow the logic.** Upload someone's argument — a transcript, a YouTube
   video, a debate — and get a viewer where you can click into the logic: the
   claims, what each rests on, the assumptions, the definitions of terms, any
   fallacies, whether each step is valid (deductive) or strong (inductive),
   and follow the reasoning to see whether it holds.
2. **Everything is a KnowShowGo graph object.** Every argument, claim or
   proposition, concept (the noun, the verb, its definition), rule and
   derivation has an id in KnowShowGo and is visible on knowshowgo.com, with
   the logic drawn there as a flow chart. KnowShowGo is the store the viewer
   reads; TruthApp's local files are a working copy.

## Side project, not on these gates

The owner also wants Logic IR to grow into one representation for language,
reasoning and code, rendered and translated between languages. That is
already a ladder in KnowShowGo: `knowshowgo/docs/DEVELOPMENT-PLAN.md` §3j, "the
LS ladder" (opened on his words of 2026-11-16; LS0–LS10 open, the code rungs
LS11–LS13 and the argument rendering LS14 held). TruthApp is its first
argument consumer and stays aligned with it in two ways: the map uses that
ladder's edge roles (`premise`, `concludes`, `supports`, `attacks`), and G3
stores arguments on KnowShowGo's existing prototypes so they move onto the LS
core types when LS1 lands. Nothing here builds a language or code renderer.

## Rules for every gate

- **Test first.** A gate opens with a failing test file and closes when it is
  green with the rest of `npm test`. The claim is what the tests show.
- **Deterministic judging.** Validity, strength, fallacies and labels are
  computed by named, versioned evaluators. A model may only *propose* claims,
  terms and structure; a person accepts them before they count.
- **No truth score.** Each step gets its own verdict with the reason; nothing
  is folded into one number, and nothing says who "won".
- **Unknown beats invented.** A sentence the evaluators cannot read gets no
  verdict rather than a guessed one.
- **One gate, one commit series.** Fixture + test for every feature (AGENTS.md).

## Goal for now (the owner, 2026-12-05)

Take someone's argument from a YouTube debate, break it into claims, propositions
and supporting statements, define the terms, and show whether it is valid and
sound or where it fails: a formal fallacy, an equivocation (a term used in two
senses, each sense defined), an informal fallacy. Everything mapped in
KnowShowGo. G7a–G7f are that path, in order of what blocks the judgement most.
A bottom-up proposition ladder (concepts → propositions as their own objects →
rendering back to English → small stories → circularity → classical proofs →
Plato and Kant) was discussed the same week; it serves this goal and is taken a
rung at a time as these gates need it, shared with KnowShowGo's LS ladder.

## Gates

| Gate | What you can do when it closes | Opens with | State |
|---|---|---|---|
| **G0** Categorical syllogisms | Type three plain sentences; get mood, figure, valid / invalid, the fallacy named, soundness kept apart | `test/syllogism.test.mjs` | ✅ 2026-12-02 |
| **G0b** Real KnowShowGo engine | Push a case into KnowShowGo's own server (in memory) and get its casts and inference verdicts | `test/ksg-engine.test.mjs` | ✅ 2026-12-02 |
| **G1** Argument forms | Propositional arguments (if/then, or, not) judged by truth table, with modus ponens / tollens, hypothetical and disjunctive syllogism named, affirming the consequent and denying the antecedent named as fallacies with a counterexample. Inductive arguments (statistical syllogism, generalization from a sample) rated strong / moderate / weak with the reason and the open critical questions, never a probability | `test/forms.test.mjs` | ✅ 2026-12-02 |
| **G2** Argument map view-model | One function turns a case and its evaluation into a map: nodes (claims, inferences, terms) each with its ids (local and KnowShowGo), edges with roles (`premise`, `concludes`, `supports`, `attacks`, `uses`), verdict and colour per node, assumptions flagged, and the drill-down and the trace back to assumptions for a click. Pure, so it is tested without a browser | `test/argument-map.test.mjs` | ✅ 2026-12-02 |
| **G3** KnowShowGo is the store | Save a case to KnowShowGo and build the same map from KnowShowGo alone: terms as Concepts (noun, verb, definition), claims as Propositions with subject / predicate / object, arguments with premises and conclusion, attacks as relations, every node carrying its KnowShowGo id. Tested against the real engine in memory | `test/ksg-roundtrip.test.mjs` | ✅ 2026-12-03 |
| **G4** Logic flow chart | The map drawn as a flow chart you click through: a conclusion opens its premises, an inference opens its form, verdict, fallacy and counterexample, a term opens its definition and every claim using it. One self-contained component, driven by a browser test | `test/viewer.e2e.test.mjs` (Playwright) | ✅ 2026-12-03 |
| **G4b** On knowshowgo.com | The same component mounted in the KnowShowGo viewer (`knowshowgo-token-viewer`): open an argument by its KnowShowGo id and see the flow chart built from the stored objects. Deploying it to knowshowgo.com needs the owner's word | `tests/integration/argument_flow.test.mjs` in that repo | ✅ built and tested 2026-12-03 on branch `ccr-c430a2d4-szzdsj` of the viewer; **not deployed** (needs the owner's word, and the host needs a TruthApp checkout beside the viewer) |
| **G5** Answer keys | Three hand-authored cases with every claim, term, argument, attack and verdict checked by hand: a short deductive debate, an inductive one, and the mind-body case (materialism, idealism, dualism). These are what extraction is scored against | `test/answer-keys.test.mjs` | ✅ 2026-12-03 |
| **G6** Transcript in | Paste a transcript: a model proposes claims, terms, arguments and attacks, each tied to the span of text it came from; you accept or edit; only accepted units are judged. Scored against G5 (claims found, arguments matched, spans correct) with n and method in a report. First gate that spends model budget | `test/extract.test.mjs` + `.AGENT/reports/` | ✅ 2026-12-03 (`truth extract`; first benchmark `.AGENT/reports/2026-12-03-g6-extraction.md`) |
| **G7a** Terms and equivocation | Extraction proposes the senses of each key term (a definition per sense) and which sense each claim uses; one argument using two senses of a word is caught as equivocation (W001) and shown on the inference with both definitions | `test/senses.test.mjs` | ✅ 2026-12-05 (evaluator 0.5.0; `.AGENT/reports/2026-12-05-g7a-senses.md`) |
| **G7b** Unstated premises | Debaters leave premises out. A model may supply the missing premise an inference needs, marked *unstated* (not quoted, basis assumption) and shown apart from what was said, so validity can be judged without pretending the speaker said it | `test/unstated.test.mjs` | ✅ 2026-12-16 (live: the supplied premise behind "passed our trials, so safe for the public" was the one the other side attacked) |
| **G7b2** Claims formalized | The model proposes each claim's logic (Logic IR over the claim's term senses), checked and accepted like everything else, so the logic engine computes on real debate claims, not only hand-written ones; a claim whose logic cannot be given stays unformalized and says so | `test/formalize-proposed.test.mjs` | after G7b |
| **G7c** Informal fallacies proposed | A model proposes informal fallacies (straw man, ad hominem, false dilemma, ...) from the catalogue, each with the quoted span and the reason, as *proposed* annotations a person accepts; formal fallacies stay the evaluators' | `test/informal.test.mjs` | ✅ 2026-12-16 (evaluator 0.6.0; `.AGENT/reports/2026-12-16-g7c-informal.md`) |
| **G7d** Debate structure | Speakers as parties, replies as attacks in both directions where both sides deny each other, a stated claim attacking an argument directly (so the model need not build a reconstructed argument around a bare objection), circular support named; the attack graph stored in KnowShowGo (its rung IR4) | `test/debate.test.mjs` | ✅ 2026-12-16 (evaluator 0.7.0): claims attack and are attacked directly, both directions, undercut of an objection keeps the fact, `contest fallacy`, circular reasoning named, stored and read back from KnowShowGo; tried on Lincoln at Ottawa (1858, public domain), `.AGENT/reports/2026-12-16-g7d-debate.md`. Speakers as parties needs a transcript with both voices (G7f) |
| **G7e** Video in | A YouTube link or caption file to a speaker-labelled transcript (captions have no speakers: a person labels them, or a model proposes the turns, marked proposed), then G6 | `test/transcript-in.test.mjs` | ✅ 2026-12-16, pulled forward on the owner's word: paste, caption file (VTT, SRT, YouTube's transcript panel) or link → proposed map on the flow page → Accept and save stores it in KnowShowGo. Links: YouTube asks servers to sign in, so fetching works where YouTube allows it (e.g. on the owner's machine); elsewhere the page says to paste |
| **G7f** A real debate, keyed | One real public debate excerpt mapped by hand as an answer key, and the whole path (link → map → KnowShowGo → flow chart) benchmarked against it | `test/answer-keys.test.mjs` + `.AGENT/reports/` | after G7e |
| **G9** The argument page | One page per argument: a red line under the exact words that fail (the shifted term, the step that does not follow); a drill from claim → term → its KnowShowGo object → the claim's logic → the evaluator's working; three states per step: *does not follow*, *checked and holds*, *not formally checkable* (then the scheme's critical questions) | `test/page.e2e.test.mjs` (Playwright) | after G7f |
| **G10** Contribute | Add a supporting statement, a counter-argument or a sharper definition from the page; fork the argument (my version, his version); merge a branch back like a pull request; a new definition is stored in KnowShowGo as a new sense with its author, never an overwrite | `test/contribute.test.mjs` | after G9 |
| **G11** Given what you accept | Tick the premises you accept and see the conclusions you are committed to, and which you would have to give up; the logic is the same for everyone, only the starting points differ; no winner is declared | `test/commitments.test.mjs` | after G10 |
| **G12** AIF in and out | Import and export the Argument Interchange Format, so real annotated debate corpora (AIFdb) can be loaded as answer keys and other tools can read TruthApp maps; licences checked before any corpus is stored | `test/aif.test.mjs` | after G11 |
| **Later** | Chess openings as branching arguments (an engine's evaluation as ground truth); a scientific model and its rivals, with the reasons one is the best explanation and citations as evidence objects | — | not yet scheduled |
| **G8** Shareable | A public, read-only link to a mapped argument | — | after G9; needs the owner's word to publish. Step one done 2026-12-16: `truth flow case.truth --html out.html` writes one self-contained page (chart, map, who said what; nothing fetched) that opens from disk or on a phone; writing it publishes nothing (`test/standalone.test.mjs`) |

### What G3 stores (so the viewer can read KnowShowGo alone)

- **Each unit is one KnowShowGo object** that is a complete record of it:
  every field is a property, and a reference to another unit is written as
  that unit's KnowShowGo uuid (an argument's `premises` and `conclusion`, a
  claim's `terms`). `truthFields` on the object lists which property holds
  which field.
- **Each relation** (rebut, undercut, undermine, supports, qualifies) **is one
  KnowShowGo assertion** between the two objects, and its id is kept. Before
  G3 that id was lost against the real server.
- **The case is an object too** (`TruthCase`, one lineage per project and
  branch, a new version per commit). It lists the current object of every
  unit and the assertion of every relation. `readCase({ client, caseUuid })`
  in `src/adapters/ksg-reader.mjs` starts there and rebuilds the snapshot; the
  evaluation and the map built from it equal the local ones.
- Limits: a claim is cast to a Proposition with subject / predicate / object
  only when its sentence formalizes; otherwise it is a Claim or Utterance
  holding the text. Reading makes one request per unit and per relation; a
  batch read is for G4b if it is slow on the live site.

### What G4 draws

`public/flowchart.mjs` is the component: one file, no imports, no library.
`mountFlowChart(element, map)` draws claims as boxes and each step of
reasoning as a rounded box, premises above, conclusion below, attacks as red
dashed arrows. A click opens the panel: a claim shows how it is held, what
supports it and what it finally rests on, and its terms; a step shows
deductive / inductive, its form, verdict, fallacy, counterexample, open
questions, soundness and what attacks it; a term shows its definition and every
claim using it. Each box shows its local id and, when the map has one, its
KnowShowGo id. A case with more than 30 boxes opens on one line of reasoning
(the thesis, its support, and what attacks that support); "Whole case" shows
everything. The page is `public/flow.html` (`npm run serve`, then
`/flow.html?case=hermione&node=claim:C3`); the address carries the selection.
The browser tests run where Playwright is installed and are skipped in CI.

### What G4b adds to the KnowShowGo viewer

`argument.html?case=<KnowShowGo id>` in `knowshowgo-token-viewer`. Its server
reads the stored objects through the SDK (`truth-app/viewer`: `listCases`,
`caseMap`), TruthApp's evaluators judge them, and the page draws the result
with the same `flowchart.mjs`. Every KnowShowGo id in the panel links to that
object in the viewer's explorer, and a `TruthCase` object in the explorer
links to its chart. TruthApp is a `file:../truth-app` dependency there, like
the client SDK.

### The G5 answer keys

Three cases under `fixtures/`, each with `source/transcript.txt` (the prose a
reader or a model starts from), `source/case.truth` (the hand mapping) and
`answer-key.json` (premises, conclusion, kind of reasoning, verdict, form or
fallacy and label for every argument; every attack; the standing of every
derived claim; a line of why for the steps that need one).

| Case | What it covers |
|---|---|
| `bridge-debate` | Deductive: modus ponens that is valid but defeated through its premise, affirming the consequent, modus tollens, a Barbara syllogism |
| `reading-programme` | Inductive: generalization from a sample (moderate, then undercut), hasty generalization, statistical syllogisms (strong, moderate), "all" overstated from a sample |
| `mind-body` | Materialism, dualism, idealism: 34 claims, 16 arguments, 14 attacks. Causal argument, zombie argument, Mary, the argument from doubt, Berkeley's argument, and the textbook replies. Most steps end contested because both sides have an unanswered reply on record; it maps the dispute and does not settle it |

The invented cases say so in their files; their numbers are illustrative.
One thing the inductive key records as a known limit: a weak inductive
argument that nobody attacks is labelled "stands" and its conclusion
"established". Strength and standing are separate answers today.

### Where the viewer lives

The flow chart is built once, in this repository, as a component that takes a
map (G2) and draws it. TruthApp's own page uses it (G4) and the KnowShowGo
viewer mounts the same component (G4b), so there is one drawing of the logic,
not two. `knowshowgo-token-viewer` today is a small page (one server, one
script, no graph drawing); it gains a route per argument id. A separate third
viewer is not planned.

### What G6 does, and what its first benchmark showed

- `truth extract <transcript.txt> --out case.truth` asks the model once, under a strict
  JSON schema, for claims quoted verbatim, terms, arguments and attacks. No verdicts
  are asked for. Each claim is located in the transcript (a standalone sentence is
  preferred to the same words inside an "If ..."), given its character span and the
  speaker of that turn; a claim whose words are not there, and any argument or attack
  that needs it, is set aside with the reason. The result is composer text to edit,
  plus `<out>.proposal.json` with the spans and what was set aside. Composing the text
  is accepting it; `acceptProposal(p, { accept: [...] })` accepts part of it.
- The model sits behind one function shape (`{ system, user, schema }` in,
  `{ output, model, usage }` out, `src/adapters/claude.mjs`), so it can be swapped.
  Server-side refusal fallbacks are on.
- First benchmark (n = 3 runs on each of the three keys, $0.84): no claim outside the
  transcript, every speaker right, every found argument's verdict as the key's; claim
  recall 0.83–1.00; attacks are the gap (mind-body: 0.38 of 14 typed, mutual
  rebuttals drawn one way) and labels follow them (mind-body label agreement 0.16).
  Report with method and limits: `.AGENT/reports/2026-12-03-g6-extraction.md`.

## What each verdict means (kept apart on purpose)

| Question | Values | Evaluator |
|---|---|---|
| Does the conclusion follow by form? | valid / valid only if a term has members / invalid, with the form or fallacy named | `syllogism.categorical`, `forms.propositional`, `logic.native` |
| How strongly do the premises support it? (inductive only) | strong / moderate / weak, with the reason and open critical questions | `forms.inductive` |
| Do the premises stand in this case? | sound / unsound / undetermined | from the attack graph |
| Does the argument survive the attacks made on it? | stands / defeated / contested | grounded argumentation |
| | An argument offered as deductive whose form is decided invalid is defeated before any attack is weighed: it does not support its conclusion and does not defeat what it attacks (evaluator 0.4.0, 2026-12-03). The same sentences offered as inductive are left to the attack graph | |
| Are the terms used in one sense? | resolved / ambiguous / equivocation | grounding |

## Known limits carried forward

- Sentence reading is narrow by design: is/are categorical sentences,
  if/then/or/not, "most / N% of / N of M" for induction. Anything else is left
  without a formal verdict until a person (or an accepted proposal, G6)
  supplies the form.
- Modal, causal and normative claims are outside KnowShowGo's Logic IR; they
  are handled as argument schemes with critical questions, not formal validity.
- The real-engine tests are skipped in CI because the KnowShowGo repository is
  private; they run locally with `npm run ksg:engine`.
