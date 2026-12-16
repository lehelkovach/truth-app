# The composer

The composer is the editor surface from spec v1.1 §10: you write a case in
a readable structured subset, and as you type it is compiled to a TruthPatch,
validated, committed to a throwaway store, evaluated, and every diagnostic is
mapped back to the line that caused it. Red is a demonstrable problem, yellow
needs review, green was verified under a named evaluator. Nothing is stored;
to keep a case, save the text as `fixtures/<case>/source/case.truth` and
compile it with `truth compose file.truth --out commits/0001-author-case.json`.

```
truth compose fixtures/hermione/source/case.truth --show
npm run serve      # then the Compose tab, or POST /api/compose { text }
```

## Grammar

One statement per line. Indented lines are properties of the statement above.
`#` starts a comment.

| Statement | Meaning |
|---|---|
| `issue: <question>` | The issue. `title:` optionally sets the project title. |
| `thesis: C3` | The claim the case argues for. |
| `party risk: Existential-risk position` | A position; the id is used in brackets below. |
| `concept mammal (mammal): definition` | A concept. `entity hermione (Hermione): …` and `predicate has_fur (has fur)` set the kind. Properties: `aliases:`, `kind:`, `sense of: <key>`, `ksg: <uuid>`. |
| `C1 [certain, definition, risk]: text` | A claim. Brackets, any order: modality (speculative, possible, plausible, probable, certain), basis (evidence, definition, assumption, derived), kind (empirical, predictive, normative, definitional, conceptual), party id. Properties: `logic:`, `terms:`, `source: Title \| url`, `predicate: pred agent=key patient=key`, `notes:`. |
| `A1 [deductive, risk]: C1, C2 => C3` | An argument. Brackets: scheme, party id. Properties: `title:`, `warrant:`, `source:`, `notes:`. |
| `B1 undercuts A1: note` | An attack: `undercuts`, `rebuts`, `undermines … at <premise>`, `supports`, `qualifies`. |
| `C7 rebuts A1: note` | An objection made with a bare claim: the attacker (or the target) may be a claim id. A claim in an attack is a node of the attack graph: it stands while nothing defeats it. Attacks may run both ways (a mutual rebuttal: both contested). An undercut of an objecting claim grants the claim and defeats only the objection. |
| `fallacy A1 equivocation [inference, weakens, skeptic]: why` | A fallacy annotation from the catalogue (`truth fallacies`). |
| `contest fallacy A1 equivocation [author]: why not` | A speaker denies a fallacy charge. The charge stays, marked contested: a contested fatal charge no longer rejects the step, which is shown as contested (yellow). |

`terms:` is a comma list; a bare word resolves by exact label or alias, and
`word=conceptKey` pins it. `logic:` uses concept keys as identifiers:
`forall x: mammal(x) -> warm_blooded(x)`, `~bird(hermione)`, `a & b`, `a | b`.

## What the marks mean

| Mark | Source |
|---|---|
| red `PARSE` | The line could not be read. |
| red `INVALID` | The compiled patch fails the schema or a reference does not resolve (an undefined claim id, an unknown predicate in `logic:`). |
| red `LOGIC_NOT_ENTAILED` | The native evaluator could not derive the conclusion from the premises; the tip names the missing condition. |
| red `LOGIC_CONTRADICTED`, `W001`, `CIRCULAR`, `ARG_REJECTED` | Contradiction, equivocation, circular support, defeated argument. |
| red `SYLLOGISM_INVALID` | Two premises and a conclusion written as categorical sentences (`All / No / Some … are …`, `Some … are not …`, `Socrates is a man`) form an invalid syllogism; the message names the mood, figure and the rule broken (undistributed middle, illicit major or minor, exclusive premises, affirmative from a negative, negative from affirmatives). Yellow when the argument is not declared deductive. No `logic:` line is needed. |
| red `FORM_INVALID` | An argument built from `if … then …`, `either … or …` and `not` is invalid by truth table; the message names the fallacy (affirming the consequent, denying the antecedent, affirming a disjunct, or non sequitur) and the explanation carries a counterexample. Yellow when the argument is not declared deductive. |
| yellow `INDUCTIVE_MODERATE`, `INDUCTIVE_WEAK`, `SCHEME_MISMATCH` | A statistical syllogism (`Most / 95% of S are P`, `a is S`, so `a is P`) or a generalization from a sample (`480 of 500 sampled S are P`, so `most S are P`) with its strength, the reason and the open questions; or an inductive form declared deductive. `INDUCTIVE_STRONG` is green. |
| yellow `SYLLOGISM_CONDITIONAL`, `SYLLOGISM_FOUR_TERMS` | Valid only if a named term has members; or four terms where a syllogism has three. |
| yellow `GROUNDING_*`, `MODAL_OVERREACH`, `UNSOURCED_PREMISE`, `LOGIC_OUTSIDE_COVERAGE`, `STANDOFF` | Review: something is ambiguous, unsupported, or beyond the evaluator's coverage. |
| green `SYLLOGISM_VALID`, `FORM_VALID`, `INDUCTIVE_STRONG`, `LOGIC_ENTAILED`, `ARG_ACCEPTED`, `GROUNDING_RESOLVED`, `EVIDENCE_PRESENT` | Verified under the named evaluator. |

Clicking a mark opens the full explanation in the inspector: what was
detected, why it matters, what was checked, the proof or missing condition,
and the options. That is the whole contract: no flag without an explanation.
