/**
 * Categorical syllogisms: read "All S are P / No S are P / Some S are P /
 * Some S are not P" (and singular "Socrates is a man") from plain sentences,
 * find the three terms, name the mood and figure, and decide validity by the
 * rules of distribution. An invalid form is named by the rule it breaks.
 *
 * This is a formal check on the shape of an argument. It says nothing about
 * whether the premises are true; soundness is computed elsewhere from the
 * standing of the premises in the case (`soundnessOf`).
 *
 * Stance on existence: modern (Boolean). A particular conclusion from two
 * universal premises is `conditionally_valid` and names the term that must
 * have members, unless that term is a named individual, which exists.
 * Singular statements are treated as universals over their one subject.
 *
 * Deliberately not guessed: "All S are not P" (ambiguous between E and O),
 * verbs other than is/are, and term identity beyond singular/plural. Three
 * sentences that do not line up on three terms are not called a syllogism.
 */

export const SYLLOGISM_EVALUATOR_ID = 'syllogism.categorical';
export const SYLLOGISM_EVALUATOR_VERSION = '0.1.0';

/** The 15 forms valid without any assumption of existence. */
export const VALID_FORMS = Object.freeze({
  'AAA-1': 'Barbara', 'EAE-1': 'Celarent', 'AII-1': 'Darii', 'EIO-1': 'Ferio',
  'EAE-2': 'Cesare', 'AEE-2': 'Camestres', 'EIO-2': 'Festino', 'AOO-2': 'Baroco',
  'IAI-3': 'Disamis', 'AII-3': 'Datisi', 'OAO-3': 'Bocardo', 'EIO-3': 'Ferison',
  'AEE-4': 'Camenes', 'IAI-4': 'Dimaris', 'EIO-4': 'Fresison'
});

/** The 9 forms valid only if the named term has members. */
export const CONDITIONAL_FORMS = Object.freeze({
  'AAI-1': { name: 'Barbari', needs: 'minor' }, 'EAO-1': { name: 'Celaront', needs: 'minor' },
  'EAO-2': { name: 'Cesaro', needs: 'minor' }, 'AEO-2': { name: 'Camestros', needs: 'minor' },
  'AEO-4': { name: 'Calemos', needs: 'minor' },
  'AAI-3': { name: 'Darapti', needs: 'middle' }, 'EAO-3': { name: 'Felapton', needs: 'middle' },
  'EAO-4': { name: 'Fesapo', needs: 'middle' },
  'AAI-4': { name: 'Bamalip', needs: 'major' }
});

export const SYLLOGISTIC_FALLACIES = Object.freeze({
  undistributed_middle: 'Undistributed middle',
  illicit_major: 'Illicit major',
  illicit_minor: 'Illicit minor',
  exclusive_premises: 'Exclusive premises',
  affirmative_from_negative: 'Affirmative conclusion from a negative premise',
  negative_from_affirmatives: 'Negative conclusion from affirmative premises',
  existential: 'Existential fallacy'
});

const IRREGULAR = { men: 'man', women: 'woman', people: 'person', children: 'child', mice: 'mouse', feet: 'foot', teeth: 'tooth', geese: 'goose', oxen: 'ox', lives: 'life', wolves: 'wolf', leaves: 'leaf', knives: 'knife', wives: 'wife' };

function singular(word) {
  if (IRREGULAR[word]) return IRREGULAR[word];
  if (word.length <= 3 || /(ss|us|is)$/.test(word)) return word;
  if (/ies$/.test(word) && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(sses|xes|ches|shes|zes)$/.test(word)) return word.slice(0, -2);
  if (/s$/.test(word)) return word.slice(0, -1);
  return word;
}

const HEAD_ENDS = new Set(['in', 'of', 'at', 'on', 'for', 'with', 'from', 'by', 'to', 'under', 'over', 'who', 'that', 'which', 'whose', 'we', 'they', 'you']);

/** A term as compared: lower case, no leading article, head and last word in the singular. */
export function normalizeTerm(text, { keepNumber = false } = {}) {
  const words = String(text).toLowerCase().replace(/[.!?;:,"]+$/g, '').trim().replace(/^(?:an?|the)\s+/, '').split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  if (!keepNumber) {
    words[words.length - 1] = singular(words[words.length - 1]);
    // "pupils in the programme" and "a pupil in the programme" are one term:
    // the head noun is the word before the first preposition or relative word.
    const cut = words.findIndex((w, i) => i > 0 && HEAD_ENDS.has(w));
    if (cut > 0) words[cut - 1] = singular(words[cut - 1]);
  }
  return words.join(' ');
}

const prop = (form, subject, predicate, quantifier, text) => (subject && predicate && subject !== predicate ? { form, subject, predicate, quantifier, singular: quantifier === 'singular', text } : null);

/** One categorical statement from a sentence, or null when it is not one. */
export function parseCategorical(text) {
  if (text && typeof text === 'object' && text.form) return text;
  const raw = String(text ?? '').trim();
  const s = raw.replace(/[.!?]+$/, '').replace(/\bisn['’]t\b/gi, 'is not').replace(/\baren['’]t\b/gi, 'are not').replace(/\s+/g, ' ').trim();
  let m;
  if ((m = /^(?:all|every|each|any)\s+(.+?)\s+(?:are|is)\s+(not\s+)?(.+)$/i.exec(s))) {
    if (m[2]) return null; // "All S are not P": E or O, not guessed.
    return prop('A', normalizeTerm(m[1]), normalizeTerm(m[3]), 'explicit', raw);
  }
  if ((m = /^no\s+(.+?)\s+(?:are|is)\s+(.+)$/i.exec(s))) return prop('E', normalizeTerm(m[1]), normalizeTerm(m[2]), 'explicit', raw);
  if ((m = /^some\s+(.+?)\s+(?:are|is)\s+(not\s+)?(.+)$/i.exec(s))) return prop(m[2] ? 'O' : 'I', normalizeTerm(m[1]), normalizeTerm(m[3]), 'explicit', raw);
  // Other quantities ("most", "many", "90% of", "3 of 4") are not categorical forms; they belong to induction.
  if (/^(?:most|many|few|a few|several|almost|nearly|the (?:vast )?majority|\d)/i.test(s)) return null;
  if ((m = /^(.+?)\s+is\s+(not\s+)?(.+)$/i.exec(s))) return prop(m[2] ? 'E' : 'A', normalizeTerm(m[1], { keepNumber: true }), normalizeTerm(m[3]), 'singular', raw);
  if ((m = /^(.+?)\s+are\s+(not\s+)?(.+)$/i.exec(s))) return prop(m[2] ? 'E' : 'A', normalizeTerm(m[1]), normalizeTerm(m[3]), 'implicit', raw);
  return null;
}

const NEGATIVE = new Set(['E', 'O']);
const UNIVERSAL = new Set(['A', 'E']);
const distributes = (p, term) => (term === p.subject ? UNIVERSAL.has(p.form) : NEGATIVE.has(p.form));

/**
 * The rules, over a major premise, a minor premise and a conclusion whose
 * terms already line up (conclusion: minor–major; middle in both premises).
 */
function judge({ major, minor, conclusion, terms, figure, majorPremise = 0 }) {
  const mood = major.form + minor.form + conclusion.form;
  const form = `${mood}-${figure}`;
  const fallacies = [];
  const add = (code, message) => fallacies.push({ code, name: SYLLOGISTIC_FALLACIES[code], message });
  if (!distributes(major, terms.middle) && !distributes(minor, terms.middle)) add('undistributed_middle', `the middle term "${terms.middle}" is not distributed in either premise, so the premises never speak of all of it and need not connect "${terms.minor}" with "${terms.major}"`);
  if (distributes(conclusion, terms.major) && !distributes(major, terms.major)) add('illicit_major', `the conclusion speaks of all of "${terms.major}" but its premise does not`);
  if (distributes(conclusion, terms.minor) && !distributes(minor, terms.minor)) add('illicit_minor', `the conclusion speaks of all of "${terms.minor}" but its premise does not`);
  const negPremises = [major, minor].filter((p) => NEGATIVE.has(p.form)).length;
  if (negPremises === 2) add('exclusive_premises', 'both premises are negative, so nothing ties the minor term to the major term');
  if (negPremises >= 1 && !NEGATIVE.has(conclusion.form)) add('affirmative_from_negative', 'a premise is negative but the conclusion is affirmative');
  if (negPremises === 0 && NEGATIVE.has(conclusion.form)) add('negative_from_affirmatives', 'both premises are affirmative but the conclusion is negative');
  let validity = fallacies.length ? 'invalid' : 'valid';
  let existentialImport = null;
  if (!fallacies.length && UNIVERSAL.has(major.form) && UNIVERSAL.has(minor.form) && !UNIVERSAL.has(conclusion.form)) {
    const needs = CONDITIONAL_FORMS[form]?.needs ?? 'minor';
    const term = terms[needs];
    const individual = [major, minor].some((p) => p.singular && p.subject === term);
    if (!individual) {
      validity = 'conditionally_valid';
      existentialImport = { role: needs, term };
      add('existential', `two universal premises give a particular conclusion only if the term "${term}" has members; the premises do not say it has any`);
    }
  }
  const name = VALID_FORMS[form] ?? CONDITIONAL_FORMS[form]?.name ?? null;
  return {
    applicable: true, mood, figure, form, name: validity === 'invalid' ? null : name, validity, terms, majorPremise, fallacies,
    ...(existentialImport ? { existentialImport } : {}),
    statements: { major, minor, conclusion },
    evaluator: SYLLOGISM_EVALUATOR_ID, evaluatorVersion: SYLLOGISM_EVALUATOR_VERSION
  };
}

/** Judge an abstract form such as { mood: 'AAA', figure: 1 } (terms S, P, M). */
export function analyzeForms({ mood, figure }) {
  const [a, b, c] = mood;
  const terms = { major: 'P', minor: 'S', middle: 'M' };
  const major = figure === 1 || figure === 3 ? { form: a, subject: 'M', predicate: 'P' } : { form: a, subject: 'P', predicate: 'M' };
  const minor = figure === 1 || figure === 2 ? { form: b, subject: 'S', predicate: 'M' } : { form: b, subject: 'M', predicate: 'S' };
  return judge({ major, minor, conclusion: { form: c, subject: 'S', predicate: 'P' }, terms, figure });
}

/**
 * Analyze two premises and a conclusion given as sentences (or parsed
 * statements). Returns `{ applicable: false, reason }` when they are not a
 * categorical syllogism: `not_categorical` (a sentence did not parse),
 * `four_terms` (exactly four terms: a classic near miss, listed for review),
 * `not_a_syllogism` (anything else).
 */
export function analyzeSyllogism({ premises, conclusion }) {
  const no = (reason, extra = {}) => ({ applicable: false, reason, evaluator: SYLLOGISM_EVALUATOR_ID, evaluatorVersion: SYLLOGISM_EVALUATOR_VERSION, ...extra });
  if (!Array.isArray(premises) || premises.length !== 2) return no('not_two_premises');
  const [p1, p2, c] = [premises[0], premises[1], conclusion].map(parseCategorical);
  if (!p1 || !p2 || !c) return no('not_categorical', { unparsed: [premises[0], premises[1], conclusion].filter((_, i) => ![p1, p2, c][i]).map((t) => (typeof t === 'string' ? t : t?.text ?? null)) });
  const all = [...new Set([p1.subject, p1.predicate, p2.subject, p2.predicate, c.subject, c.predicate])];
  const has = (p, t) => p.subject === t || p.predicate === t;
  const lined = all.length === 3 && all.every((t) => [p1, p2, c].filter((p) => has(p, t)).length === 2);
  if (!lined) {
    if (all.length !== 4) return no('not_a_syllogism');
    const unshared = all.filter((t) => [p1, p2, c].filter((p) => has(p, t)).length === 1);
    return no('four_terms', { terms: all, unshared, statements: { premises: [p1, p2], conclusion: c } });
  }
  const terms = { major: c.predicate, minor: c.subject, middle: all.find((t) => !has(c, t)) };
  const majorPremise = has(p1, terms.major) ? 0 : 1;
  const major = majorPremise === 0 ? p1 : p2;
  const minor = majorPremise === 0 ? p2 : p1;
  const figure = major.subject === terms.middle ? (minor.predicate === terms.middle ? 1 : 3) : (minor.predicate === terms.middle ? 2 : 4);
  return judge({ major, minor, conclusion: c, terms, figure, majorPremise });
}

/**
 * Soundness = a valid form plus premises that stand. `standing` is each
 * premise's state in the case: established | defeated | open. "Sound" here
 * means sound in this case as argued so far, not proven true.
 */
export function soundnessOf(analysis, standing) {
  if (!analysis.applicable) return null;
  if (analysis.validity === 'invalid') return { status: 'unsound', reason: `the form is invalid (${analysis.fallacies.map((f) => f.name.toLowerCase()).join('; ')})` };
  const defeated = Object.entries(standing).filter(([, s]) => s === 'defeated').map(([id]) => id);
  if (defeated.length) return { status: 'unsound', reason: `the form is valid but premise ${defeated.join(', ')} is defeated in this case` };
  if (analysis.validity === 'conditionally_valid') return { status: 'undetermined', reason: `valid only if the term "${analysis.existentialImport.term}" has members, which no premise states` };
  const open = Object.entries(standing).filter(([, s]) => s !== 'established').map(([id]) => id);
  if (open.length) return { status: 'undetermined', reason: `the form is valid but premise ${open.join(', ')} is not established in this case` };
  return { status: 'sound', reason: 'the form is valid and both premises are established in this case (accepted here, not proven true)' };
}

/** One line for terminals and messages: "valid  AAA-1 Barbara". */
export function describeSyllogism(a) {
  if (!a.applicable) return a.reason === 'four_terms' ? `four terms: ${a.terms.map((t) => `"${t}"`).join(', ')}` : `not a categorical syllogism (${a.reason.replace(/_/g, ' ')})`;
  const word = a.validity === 'conditionally_valid' ? 'conditional' : a.validity;
  return `${word.padEnd(11)} ${a.form}${a.name ? ` ${a.name}` : ''}${a.fallacies.length ? `: ${a.fallacies.map((f) => f.name).join('; ')}` : ''}`;
}
