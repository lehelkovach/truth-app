# G6 extraction benchmark, first run (2026-12-03)

**What was measured.** A model reads each G5 transcript once per run and proposes
claims (quoted verbatim), terms, arguments and attacks under a strict JSON schema
(`src/services/extract.mjs`). Each proposal is checked against the transcript (a claim
whose words are not there is set aside) and scored against the hand-written answer key
(`src/services/score-extraction.mjs`). Verdicts and labels are not proposed by the
model: they come from the deterministic evaluators after the whole proposal is
accepted, and are compared with the key's.

**Method.** Model `claude-opus-5-5`, effort `high`, structured outputs, one request per
run, no examples in the prompt, prompt and scorer written before the first live call
and not changed after. Server-side refusal fallbacks were enabled; none was used (no
refusals, no cut-offs, no errors). 3 cases × 3 runs = 9 runs, run in parallel.
Raw proposals, scores and token usage: `2026-12-03-g6-extraction.json` beside this file.
Reproduce: `node scripts/extract-benchmark.mjs --runs 3`.

**n and intervals.** n = 3 runs per case, on one transcript per case. The spread shown
(min–max over the runs) is run-to-run variation on the same text, not a confidence
interval for unseen transcripts; three hand-built transcripts cannot give one. Key
sizes: bridge 11 claims / 4 arguments / 1 attack; reading 12 / 6 / 1; mind-body
34 / 16 / 14. With one attack in each of the first two keys, their attack scores are
one item.

## Results (mean over 3 runs; min–max where the runs differ)

| Case | Claims P | Claims R | Args P | Args R | Attacks R (typed) | Attack edges R | Not in transcript | Speaker right | Scheme agrees | Verdict agrees | Label agrees | Thesis | Cost (3 runs) | Tokens in / out per run |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| bridge-debate | 0.79 | 1.00 | 0.80 | 1.00 | 1.00 | 1.00 | 0 | 1.00 | 1.00 | 1.00 | 1.00 | 0/3 | $0.17 | 2141 / 2405 |
| reading-programme | 0.83 | 0.83 | 0.67 | 0.67 | 1.00 | 1.00 | 0 | 1.00 | 0.75 | 1.00 | 0.75 | 3/3 | $0.17 | 2150 / 2406 |
| mind-body | 0.82 | 0.92 (0.91–0.94) | 0.69 (0.67–0.72) | 0.77 (0.75–0.81) | 0.38 (0.36–0.43) | 0.45 (0.43–0.50) | 0 | 1.00 | 0.89 (0.83–0.92) | 1.00 | 0.16 (0.08–0.25) | 3/3 | $0.50 | 2771 / 7737 |

Total spend: about $0.84 (Opus 5.5 at $4 / $20 per million input / output tokens),
plus a $0.06 single-run check before the benchmark.

## What the numbers say

- **No invented claims.** In 9 runs every proposed claim was found verbatim in the
  transcript and attributed to the speaker who said it.
- **When an argument is found, its verdict agrees with the key every time** (verdict
  agreement 1.00 in all runs). The evaluators are deterministic, so this says the
  model reproduced the premises and conclusion faithfully, not that it judged well.
- **Labels follow the attack graph, and attacks are the weak point.** In mind-body
  the key records most disagreements as mutual rebuttals (A1 rebuts D1 *and* D1
  rebuts A1); the model mostly drew one direction. With attacks missing, grounded
  labels move between contested, defeated and stands, so label agreement is 0.16.
  This is the gap G7 (debates: replies as attacks) has to close.
- **Precision below 1 is partly the key's narrowness, not error.** In the bridge
  debate the model also mapped Okafor's counter ("The signs prove nothing; trucks were
  banned years ago because of the noise") as an argument undercutting the truck-ban
  inference; it is in the transcript and the key leaves it out. In reading-programme it
  added "B1 undercuts A5" (A5 rests on the same hand-picked sample). These are scored
  as misses because the key is the reference; a reader may count them as finds.
- **Thesis:** in the bridge debate the model set no thesis in all three runs (the key's
  is C3, "The bridge must close"); it read the transcript as two sides with no single
  point. In the other cases it matched.
- **A matcher limit, left as is:** both reading-programme claim misses are hedged
  quotations: the model quoted "Dana is a stronger reader, then, in all likelihood."
  where the key's claim is "Dana is a stronger reader." The scorer requires the same
  words (or token overlap ≥ 0.8), so these count as misses, and the arguments built on
  them (A3, A4) count as missed too. Matching on containment would raise the reading
  case's claim and argument recall; it was not changed after seeing results.
- Scheme disagreement: reading-programme's B1 (abductive in the key) was proposed as
  deductive in every run.

## Not shown by this run

- Anything about unseen or real transcripts: the three are short, hand-written and
  clean (speaker labels, full sentences). Live debates and video captions (G7) are
  messier.
- Whether a person accepting and editing the proposal reaches the key faster than
  writing the case by hand. That needs timed sessions.
