/**
 * The one place TruthApp calls a language model. A proposer takes
 * `{ system, user, schema }` and returns `{ output, model, usage }`, where
 * `output` is JSON that matches `schema`. Anything that keeps that shape can
 * stand in for it (tests use a fake), so the model and provider stay
 * swappable.
 *
 * What a model returns is a proposal. It is never stored or judged as it
 * stands; see src/services/extract.mjs.
 */
import Anthropic from '@anthropic-ai/sdk';

export const DEFAULT_MODEL = 'claude-opus-5-5';

export class ProposerError extends Error {
  constructor(reason, message, detail = {}) {
    super(message);
    this.name = 'ProposerError';
    this.reason = reason; // refusal | max_tokens | bad_json | no_text
    Object.assign(this, detail);
  }
}

/**
 * @param {{ client?: object, model?: string, effort?: string, maxTokens?: number }} [options]
 *   `client` defaults to an Anthropic client reading ANTHROPIC_API_KEY, or
 *   CLAUDE_API_KEY as OSLO names it.
 */
export function createClaudeProposer({ client = null, model = DEFAULT_MODEL, effort = 'high', maxTokens = 64000 } = {}) {
  let sdk = client;
  return async function propose({ system, user, schema }) {
    sdk ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY || undefined });
    const params = {
      model,
      max_tokens: maxTokens,
      // If the model declines, the API re-runs the request on a fallback model in the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: user }],
      output_config: { effort, format: { type: 'json_schema', schema } }
    };
    // Streamed so a long answer does not hit the request timeout.
    const message = await sdk.beta.messages.stream(params).finalMessage();
    const detail = { model: message.model, usage: message.usage, stopReason: message.stop_reason };
    if (message.stop_reason === 'refusal') throw new ProposerError('refusal', `the model declined to answer (${message.stop_details?.category ?? 'no category given'})`, detail);
    if (message.stop_reason === 'max_tokens') throw new ProposerError('max_tokens', `the answer was cut off at ${maxTokens} tokens`, detail);
    const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    if (!text) throw new ProposerError('no_text', 'the model returned no text', detail);
    let output;
    try { output = JSON.parse(text); } catch (e) { throw new ProposerError('bad_json', `the answer is not JSON: ${e.message}`, detail); }
    return { output, ...detail };
  };
}
