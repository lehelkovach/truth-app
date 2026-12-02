# Development plan: gates to the North Star

## North Star (the owner, 2026-12-02)

Upload someone's argument — a transcript, a YouTube video, a debate — and get
a viewer where you can click into the logic: the claims, what each rests on,
the assumptions, the definitions of terms, any fallacies, whether each step is
valid (deductive) or strong (inductive), and follow the reasoning to see
whether it holds. KnowShowGo is the data-model backend.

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

## Gates

| Gate | What you can do when it closes | Opens with | State |
|---|---|---|---|
| **G0** Categorical syllogisms | Type three plain sentences; get mood, figure, valid / invalid, the fallacy named, soundness kept apart | `test/syllogism.test.mjs` | ✅ 2026-12-02 |
| **G0b** Real KnowShowGo engine | Push a case into KnowShowGo's own server (in memory) and get its casts and inference verdicts | `test/ksg-engine.test.mjs` | ✅ 2026-12-02 |
| **G1** Argument forms | Propositional arguments (if/then, or, not) judged by truth table, with modus ponens / tollens, hypothetical and disjunctive syllogism named, affirming the consequent and denying the antecedent named as fallacies with a counterexample. Inductive arguments (statistical syllogism, generalization from a sample) rated strong / moderate / weak with the reason and the open critical questions, never a probability | `test/forms.test.mjs` | ✅ 2026-12-02 |
| **G2** Argument map view-model | One function turns a case and its evaluation into a map: nodes (claims, inferences, terms), edges (premise-of, concludes, attacks, defines), each with verdict, colour, assumptions flagged, and the drill-down for a click. Pure, so it is tested without a browser | `test/argument-map.test.mjs` | next |
| **G3** Clickable viewer | The map on screen: click a conclusion to see its premises, click an inference to see form, verdict, fallacy and counterexample, click a term to see its definition and every claim using it. Browser test drives the clicks | `test/viewer.e2e.test.mjs` (Playwright) | after G2 |
| **G4** KnowShowGo as the backend | Save a case to KnowShowGo and load it back unchanged: terms as Concepts, claims as subject / predicate / object propositions, arguments with premises and conclusion, premises as rules; the viewer shows KnowShowGo's own derivation tree. Tested against the real engine | `test/ksg-roundtrip.test.mjs` | after G3 |
| **G5** Answer keys | Three hand-authored cases with every claim, term, argument, attack and verdict checked by hand: a short deductive debate, an inductive one, and the mind-body case (materialism, idealism, dualism). These are what extraction is scored against | `test/answer-keys.test.mjs` | after G4 |
| **G6** Transcript in | Paste a transcript: a model proposes claims, terms, arguments and attacks, each tied to the span of text it came from; you accept or edit; only accepted units are judged. Scored against G5 (claims found, arguments matched, spans correct) with n and method in a report. First gate that spends model budget | `test/extract.test.mjs` + `.AGENT/reports/` | after G5 |
| **G7** Debates and video | Speakers as parties, replies as attacks, the attack graph stored in KnowShowGo; a YouTube link fetched to a transcript and run through G6 | `test/debate.test.mjs` | after G6 |
| **G8** Shareable | A hosted, read-only link to a mapped argument | — | after G7; needs the owner's word to publish |

## What each verdict means (kept apart on purpose)

| Question | Values | Evaluator |
|---|---|---|
| Does the conclusion follow by form? | valid / valid only if a term has members / invalid, with the form or fallacy named | `syllogism.categorical`, `forms.propositional`, `logic.native` |
| How strongly do the premises support it? (inductive only) | strong / moderate / weak, with the reason and open critical questions | `forms.inductive` |
| Do the premises stand in this case? | sound / unsound / undetermined | from the attack graph |
| Does the argument survive the attacks made on it? | stands / defeated / contested | grounded argumentation |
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
