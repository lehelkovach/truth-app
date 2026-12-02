# Open questions (need project-owner input; unrelated work is not blocked)

1. **VSIR/TruthIR frame schema.** The master handoff says to reuse the
   existing frame/slot schema. It is not in `truth-app`, `knowshowgo-client`,
   `iac-bus` or `yolo-online-learner`. v0.1 uses a flat profile
   (`schema/truthir-profile-v0.1.schema.json`). If the frame schema lives
   elsewhere, point to it and the profile will be re-expressed as frames.
2. **KSG object category for units.** Resolved 2026-09-18: the adapter casts
   concepts / claims / arguments to KSG's seeded prototypes (Concept,
   Proposition / Claim / Utterance, Argument) and records the prototype-match
   decision as an evaluation. Domain units (issue, position, source, evidence,
   hypothesis, theory, annotation, actor) keep a TruthApp `category_name`
   under `TruthUnit`, since they are not logic primitives. Confirm that split
   is what you want, or name domain prototypes to cast them to as well.
3. **Semantic bindings / Logic IR.** Resolved 2026-09-17: KSG `dev` has R1/R2
   shipped and a seeded `Proposition` prototype. Assessment and build list in
   `docs/KSG-LOGIC-IR-STATUS.md`. Remaining question for the owner: which
   AI-risk claims should be formalised first (T5 there needs Concept uuids).
4. **Rebuttal symmetry.** A `rebut` is authored as a directed relation. Should
   the evaluator add the reverse edge automatically (Pollock) or leave it to
   the author? v0.1 leaves it to the author and reports STANDOFF only when
   both directions exist.
5. **Client pin.** Pinned to commit `8e221bd` (0.2.40) from GitHub since
   2026-12-02: releases after `v0.2.28-client` carry no tag. Tagging client
   releases again would let this be a tag pin.
6. **Comparisons in Logic IR.** Spec v1.1 §6.1 lists comparisons in the
   first-slice subset. KSG's v0.0.1 AST has no comparison node and adding one
   here would fork the IR (D14). Proposal for KSG: a `Compare` kind
   (`{ kind: 'Compare', op: '<'|'<='|'='|'>='|'>', left, right }` over
   literal or bound values) in Logic IR v0.0.2, with canonicalisation rules.
7. **Export the Logic IR core from the client.** `src/logic/ir.mjs` mirrors
   `knowshowgo/src/logic_ir/core.js` and is parity-tested, but it is a copy.
   The August handoff §46 puts the logic facade in `knowshowgo-client`; once
   `core.js` is exported there, this file becomes a re-export.
8. **Quantifier domain.** The local evaluator answers `∀`/`∃` over the
   snapshot's entities and labels the result `domain: 'snapshot'`. Confirm
   this is acceptable for TruthApp (closed snapshot) while KSG refuses until
   KG4 (open graph).
