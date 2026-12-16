# G7c informal fallacies proposed, first measurement (2026-12-16)

**What changed.** The model may propose informal fallacies on the arguments it
maps: a catalogue code (20 common debate fallacies added: ad hominem, appeal to
popularity, red herring, ...), the words that commit it (located in the
transcript or set aside), why, and fatal (no support at all) or weakens. Each is
one line in the case text: kept is accepted, deleted is rejected. An accepted
fatal fallacy rejects the inference before attacks are weighed (evaluator
0.6.0); one that weakens keeps the label and never shows the step as holding.
Tests: `test/informal.test.mjs` INF-001..006.

**Method.** Same benchmark as G6 (`scripts/extract-benchmark.mjs`), model
`claude-opus-5-5`, effort high, 3 runs x 3 keyed cases, about $1.02; raw data
`2026-12-16-g7c-extraction.json`. Plus one live run (about $0.06) on invented,
unlabelled auto-captions (WebVTT, no punctuation) through the flow page.

**Live clip.** "Nothing is better than eternal happiness; everyone agrees with
that; a ham sandwich is better than nothing; so a ham sandwich is better than
eternal happiness; my opponent cannot answer that because he failed his logic
class." Proposed and judged: appeal to popularity (fatal), ad hominem (fatal),
equivocation on "nothing" (found from the senses). All three inferences are
defeated; "you would rather have a sandwich than nothing" stands.

**Keyed cases (n = 3 runs each).** No key records an informal fallacy outside
equivocation, so every proposal was read by hand against the key's "why" notes.

| Case | Proposed per run | Read against the key |
|---|---|---|
| bridge-debate | none, none, none | correct: its faults are formal (found by the evaluators) |
| mind-body | none, none, none | correct: its one fallacy is the equivocation, found from senses |
| reading-programme | 3, 3, 2 | every run: "3 of 4 teachers → most" and "46 of 50 → all" as hasty generalization, which the key calls weak (A2, A5); one run: cherry picking on the hand-picked sample, which the key's own undercut (B1) raises; one run: "unwarranted extrapolation" on "95% of graduates, so Eli, you can count on it", a fair point about overstated certainty under the wrong name |

**Limits.** Three short invented cases and one invented clip. No key yet marks
informal fallacies, so there is no precision or recall to report, only the
reading above. G7f (a real debate, keyed by hand with its informal fallacies)
is where a rate can be measured. A fallacy charge is accepted or not as a
whole; a party contesting the charge (G7d) is not modelled yet.
