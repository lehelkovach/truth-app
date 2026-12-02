# Roadmap (from the master handoff, Appendix A)

**The working plan is [`DEVELOPMENT-PLAN.md`](DEVELOPMENT-PLAN.md)** (gates G0–G8 toward the owner's goal of 2026-12-02). The S rows below are folded into it: S1 = G0, S4a = G0b, S2 = G1 (done), S3 = G2–G3, S4b = G4, S4c = G7.

| PR | Scope | State |
|---|---|---|
| 1 | ESM scaffold + CI, schemas + AJV, canonical hashing, patch/revision/commit/diff, fixtures + tests, architecture docs, grounded evaluator, KSG adapter with fake transport | ✅ this branch |
| 1b | Spec v1.1 deterministic core: KSG Logic IR mirror (parity-tested), native evaluator with proofs and open-world UNKNOWN, concept grounding + equivocation, red/yellow/green diagnostics + status dimensions, fixture branches + compare with evaluation diff, static UI over bundles | ✅ this branch |
| 2 | Cast units to KSG's seeded Logic IR prototypes (T1–T6) ✅, mirrored inference core, prototype-match + inference decisions recorded, push report ✅, live round-trip over real HTTP against a v0.2.20 contract server ✅, release-contract smoke in CI ✅ | done; the only step left is pointing `npm run ksg:smoke` at a real deployment (`KSG_API_URL` + token), which the same command already supports |
| S1 | Categorical syllogism evaluator: plain sentences → mood, figure, valid / conditionally valid / invalid with the formal fallacy named, soundness from premise standing; composer and inspector marks, `truth syllogism`, `fixtures/syllogisms` | ✅ 2026-12-02 |
| S4a | Client moved from 0.2.20 to 0.2.40 (pinned by commit; that release has no tag). `scripts/ksg-local-server.mjs` boots the real KnowShowGo server in memory from a sibling checkout, and `npm run ksg:engine` pushes the hermione case into it: the real prototype matcher and Logic IR inference decide exactly what the offline fake decides. Skipped in CI (KnowShowGo is private) | ✅ 2026-12-02 |
| S4b | Use the engine beyond `infer`: claims as subject / predicate / object propositions, premises as stored rules, saturate to a fixpoint and show KnowShowGo's derivation tree in the inspector | next |
| S2 | Deductive vs inductive: classify the form of an argument (propositional forms incl. affirming the consequent / denying the antecedent; inductive strength with reasons, never a probability) | next |
| S3 | Live argument map in the Compose tab: premises → inference → conclusion coloured by verdict, attacks as edges | after S2 |
| S4c | Attack relations stored in KSG (its rung IR4); a Prolog-style text front end over Logic IR | after S3 |
| 3 | AI translator: provider-neutral interface, structured TruthPatch proposals, source alignment, accept / edit / reject → commit, prompt-injection regression fixtures | after 2 |
| later | Logic IR bindings via the client (R1/R2), semantic merge, ASP / Bayesian / LNN evaluators, scientific ingestion | research |
