/**
 * Catalogue of named fallacies and reasoning defects.
 *
 * Each entry has a category, a one-line definition and the *test* an analyst
 * applies before attaching the label. Fallacy annotations are units of kind
 * `annotation` that name an entry here; the evaluator only checks that the
 * name exists. Structural checks that can be automated (modal overreach,
 * unsourced premise, circularity) emit codes that map back to entries via
 * `code`.
 */

const entries = [
  ['appeal_to_possibility', 'presumption', "Treating 'X could happen' as if it established 'X will (probably) happen'.", 'Do the premises only establish possibility while the conclusion asserts probability or certainty?', 'MODAL_OVERREACH'],
  ['unsupported_premise', 'presumption', 'A load-bearing premise is asserted without evidence, definition or argument.', 'Would the argument collapse if this premise were denied, and is nothing offered for it?', 'UNSOURCED_PREMISE'],
  ['circular_reasoning', 'presumption', 'The conclusion is assumed, directly or through a chain, among the premises.', 'Trace the support chain: does it return to the conclusion?', 'CIRCULAR'],
  ['hasty_generalization', 'induction', 'Generalising from a small, unrepresentative or contrived sample.', 'Is the sample size, setting or selection adequate for the population the conclusion covers?'],
  ['unwarranted_extrapolation', 'induction', 'Extending a trend beyond the range where it was observed without a mechanism that guarantees it continues.', 'What physical, economic or data constraint could bend the curve, and has it been ruled out?'],
  ['appeal_to_authority', 'relevance', "Using an expert's opinion as evidence outside the domain where expertise gives privileged access, or where equally qualified experts disagree.", "Is the claim within the authority's domain, does expertise confer accuracy on it, and is expert opinion divided?"],
  ['argument_from_ignorance', 'presumption', 'Treating the absence of a disproof as support for a claim.', "Is the only support 'nobody has shown it is false'?"],
  ['false_dilemma', 'presumption', 'Presenting two options as exhaustive when intermediate or alternative outcomes exist.', 'List the outcomes the argument excludes. Are any of them live?'],
  ['slippery_slope', 'causal', 'A chain of consequences asserted without showing each link is likely, treating the endpoint as the probable outcome.', 'Assign a probability to each link; is the product still high enough to support the conclusion?'],
  ['equivocation', 'ambiguity', 'A key term shifts meaning between premises and conclusion.', 'Substitute one fixed definition throughout: does the argument still go through?'],
  ['pascals_mugging', 'decision', 'Justifying an action by multiplying a tiny or unmeasured probability by an unbounded stake, so the probability estimate does no work.', 'Would the argument recommend the same action at a probability 100x smaller?'],
  ['conjunction_neglect', 'probability', 'Assigning a multi-step scenario a probability higher than the product of its steps.', 'How many independent links must all hold? Multiply.'],
  ['disjunction_neglect', 'probability', 'Assuming a bad outcome requires one specific path when many independent paths lead to it.', 'Are there other routes to the conclusion the objection ignores, and are they independent?'],
  ['anthropomorphism', 'analogy', 'Attributing human motives (self-preservation, ambition, deceit) to a system without showing it has them.', 'Is the motive demonstrated in the system or imported from the human analogy?'],
  ['lump_of_labor', 'economics', 'Assuming a fixed quantity of work so that automating a task removes a job one-for-one.', 'Does the argument account for new tasks, lower prices and demand growth?'],
  ['appeal_to_history', 'induction', "Treating failed past predictions as evidence that a present prediction is wrong ('cry wolf').", 'Is the reference class of past predictions relevant, and are the mechanisms the same?'],
  ['survivorship_bias', 'induction', 'Reasoning only from cases that were observed to turn out fine.', 'Would the cases that turned out badly have been observed?'],
  ['motte_and_bailey', 'ambiguity', 'Defending a modest claim when challenged, then reasserting the strong claim.', 'Are there two claims sharing a name, one easy to defend and one doing the work?'],
  ['straw_man', 'relevance', "Attacking a weaker version of the opponent's argument.", 'Would the opponent recognise the version being attacked as their own?'],
  ['burden_shift', 'presumption', 'Demanding the other side disprove a claim the proponent has not supported.', 'Who asserted, and who is being asked to prove?'],
  ['base_rate_neglect', 'probability', 'Ignoring the prior frequency of an outcome when weighing new evidence.', 'What is the base rate, and does the argument say why this case differs?'],
  ['tu_quoque', 'relevance', "Dismissing a claim because the speaker does not act consistently with it.", "Does the speaker's behaviour bear on whether the claim is true?"],
  // Common in debate (G7c, 2026-12-16).
  ['ad_hominem', 'relevance', 'Rejecting a claim or argument by attacking the person who makes it (their character, motives, record or group) instead of what they said.', 'Would the argument be any weaker if someone else, with no such trait, had made it?'],
  ['appeal_to_popularity', 'relevance', 'Treating the number of people who believe or do something as evidence that it is true or right.', 'Does the popularity carry information here (an expert consensus with reasons), or is it only a head count?'],
  ['red_herring', 'relevance', 'Bringing in a different topic so that the question at issue is dropped while seeming to be answered.', 'Restate the question: does the reply bear on it, or on something else?'],
  ['appeal_to_emotion', 'relevance', 'Using fear, pity, anger or pride in place of reasons for the conclusion.', 'Strip the emotional language: what reason remains for the conclusion?'],
  ['genetic_fallacy', 'relevance', 'Judging a claim true or false by where it came from rather than by its merits.', 'Could the same claim be true (or false) had it come from somewhere else?'],
  ['post_hoc', 'causal', 'Inferring that one thing caused another only because it came first.', 'Is there a mechanism, a comparison group or a reason to rule out coincidence and common causes?'],
  ['loaded_question', 'presumption', 'A question that presupposes a disputed claim, so any direct answer concedes it.', 'What must already be true for the question to be answerable? Is that agreed?'],
  ['no_true_scotsman', 'ambiguity', 'Saving a generalization from a counterexample by redefining the group to exclude it.', 'Was the definition fixed before the counterexample, or changed to exclude it?'],
  ['composition', 'ambiguity', 'Inferring that the whole has a property because its parts have it.', 'Does the property survive being combined (a team of good players, a wall of light bricks)?'],
  ['division', 'ambiguity', 'Inferring that the parts have a property because the whole has it.', 'Does the property belong to the whole only as a whole?'],
  ['whataboutism', 'relevance', 'Answering a charge by pointing to a different wrong by the other side.', 'If the other wrong is real, does it make the first charge false?'],
  ['circular_reasoning', 'presumption', 'A chain of support that returns to its own starting claim, so the claim ends up supporting itself.', 'Follow each premise back to what supports it: do you reach the conclusion again?'],
  ['begging_the_question', 'presumption', 'A premise assumes, in other words, the conclusion it is meant to support.', 'Would anyone who doubts the conclusion accept the premise?'],
  ['false_equivalence', 'analogy', 'Treating two things as equal in the respect that matters when they differ greatly in it.', 'Name the respect being compared: are the two really alike in it, and in degree?'],
  ['moving_the_goalposts', 'presumption', 'Raising the standard of evidence after it has been met, so no evidence can count.', 'What evidence would have settled it, stated before it arrived?'],
  ['appeal_to_tradition', 'relevance', 'Treating the fact that something has long been done or believed as a reason it is right.', 'What reason, besides its age, supports the practice?'],
  ['appeal_to_nature', 'relevance', 'Treating "natural" as meaning good or right, and "unnatural" as bad or wrong.', 'Which sense of natural is meant, and why would that make it good?'],
  ['anecdotal_evidence', 'induction', 'Using a vivid personal case in place of evidence about how often something happens.', 'How typical is the case? What do counts or studies say?'],
  ['cherry_picking', 'induction', 'Citing only the cases that support the conclusion and leaving out those that do not.', 'What do the cases left out show? How were these chosen?'],
  ['gish_gallop', 'presumption', 'Piling up many weak points quickly so that they cannot all be answered, and treating the unanswered as conceded.', 'Take the points one at a time: which survive on their own?'],
  ['personal_incredulity', 'presumption', 'Concluding that something is false because the speaker cannot imagine or understand how it could be true.', "Is the difficulty in the claim, or in the speaker's knowledge of it?"],
];

export const FALLACIES = Object.freeze(Object.fromEntries(entries.map(([name, category, definition, test, code]) => [name, Object.freeze({ name, category, definition, test, code: code ?? null })])));

export function describeFallacy(name) {
  return FALLACIES[name] ?? null;
}

export function fallacyByCode(code) {
  return Object.values(FALLACIES).find((f) => f.code === code) ?? null;
}
