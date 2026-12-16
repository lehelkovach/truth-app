# G7b unstated premises, first measurement (2026-12-16)

**What changed.** A claim may be proposed with `stated: false`: a premise the
speaker left out, worded as the most reasonable one that makes the step work,
adding no facts, names or examples. It has no quote or span, is always an
assumption, may only be a premise, speaks for the side whose argument it
completes, and is marked `unstated:` in the case text and "not said" on the
chart. An argument built only from supplied premises is marked as the model's
reconstruction. Tests: `test/unstated.test.mjs` UNS-001..008.

**Live (about $0.06, invented transcript).** "It passed every safety trial we
ran, so it is safe for the public" was completed with "the people in the trials
are representative of the public", the premise the other speaker then attacks;
"it is natural" with "natural substances are safe", flagged as an appeal to
nature. Two faults seen, both fixed: the model put examples in a supplied
premise ("hemlock and foxglove"; the prompt now forbids facts, names and
examples), and it built two arguments only from supplied premises around bare
objections (now marked as reconstructions; claim-to-argument attacks go to G7d).

**Benchmark (3 runs x 3 keys, about $1.11, raw data
`2026-12-16-g7b-extraction.json`).** Supplied premises per run: bridge 0, 0, 0;
reading-programme 1, 1, 1 (the undercut's hidden premise that a hand-picked
sample is unrepresentative); mind-body 6, 6, 6 (the classic hidden premises:
causal closure, Leibniz's law for the doubt argument, the ability reply, the
parsimony principle, ...). No supplied premise added facts.

The first scoring dropped mind-body argument recall from 0.77 to 0.44, because
the scorer matched an argument by its whole premise set and the keys hold only
what was said. The scorer already left supplied premises out of claim counts;
argument matching now leaves them out too (UNS-008), and the same saved
answers were rescored without a new model call:

| Case | Args recall | Attacks typed (edges) | Verdicts | Labels |
|---|---|---|---|---|
| bridge-debate | 1.00 | 1/1 (1) | 1.00 | 1.00 |
| reading-programme | 0.50 | 1/1 (1) | 1.00 | 1.00 |
| mind-body | 0.69 | 3/14 (5) | 1.00 | 0.18 |

Against the G7c run of the same day (mind-body recall 0.75–0.88, attacks typed
5–6 of 14) this is lower. Some attacks now undermine the supplied premise
instead of the stated one, which the key cannot match; n = 3 cannot separate
the rest from noise.

**Limits.** No key contains supplied premises, so whether a supplied premise is
the right one is read by hand, not scored.
