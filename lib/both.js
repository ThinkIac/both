import { stripMessageMetadata } from './message.js';
import { definitionCompletions, findLocalAnswer, GREETINGS, isGreeting, normalizeCase, respondWithFallback } from './grace.js';

export const bothBot = Object.freeze({
  id: 'both',
  name: 'Both',
  description: 'Combina respostas dos bots e encaminha perguntas em aberto ao modelo padrão.',
  engine: 'both',
});

/** @register bot both */
export function both() { return bothBot; }

function bothResources(contexts, bots) {
  const names = new Map(bots.map(bot => [bot.id, bot.name || bot.id]));
  const available = contexts.filter(context => context.activation === true && names.has(context.botId));
  return { names, available };
}

// Keep the numeric grammar shared by the answer and the completion.
const integer = '[+-]?\\d{1,30}';
const sumCommand = new RegExp('^somar\\s+(' + integer + ')\\s*\\+\\s*(' + integer + ')$', 'i');
const partialSum = new RegExp('^(somar\\s+)(' + integer + ')?(\\s*\\+\\s*|\\s+)?([+-])?$', 'i');

function suggestSum(prefix) {
  if (/^somar$/i.test(prefix)) return prefix + ' 1 + 2';
  if (prefix.length < 5 && 'somar'.startsWith(prefix.toLowerCase())) {
    return prefix + 'Somar'.slice(prefix.length) + ' 1 + 2';
  }
  const match = partialSum.exec(prefix);
  if (!match) return null;
  const [, , first, operator, sign] = match;
  if (!first && (operator || sign)) return null;
  if (!operator && sign) return null;
  if (!first) return prefix + '1 + 2';
  if (!operator?.includes('+')) return prefix + (operator ? '+ 2' : ' + 2');
  return prefix + (prefix.endsWith('+') && !sign ? ' 2' : '2');
}

const fold = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function completion(phrase, input, bot) {
  // Compare graphemes so a decomposed accent never shifts the insertion point.
  const graphemes = Array.from(phrase.matchAll(/\P{M}\p{M}*/gu));
  const prefix = fold(input);
  let consumed = '';
  let end = 0;
  for (const [character] of graphemes) {
    if (consumed.length >= prefix.length) break;
    consumed += fold(character);
    end += character.length;
  }
  const remainder = consumed === prefix ? phrase.slice(end) : '';
  const next = remainder.match(/^\s*\S+/u)?.[0] || '';
  return { text: phrase, bot, next };
}

export function suggestBoth(input, contexts, bots) {
  const draft = input.trimStart();
  const prefix = normalizeCase(draft);
  if (!prefix) return [];
  const { names, available } = bothResources(contexts, bots);
  const suggestions = new Map();
  const sum = suggestSum(draft);
  if (sum && sumCommand.test(sum)) suggestions.set(sum, completion(sum, draft, bothBot.name));
  for (const context of available) {
    for (const entry of Array.isArray(context.entries) ? context.entries : []) {
      const questions = Array.isArray(entry?.questions) ? entry.questions : [];
      const topics = Array.isArray(entry?.topics) ? entry.topics : [];
      const followUps = topics.filter(topic => typeof topic === 'string').map(topic => 'E ' + topic + '?');
      for (const phrase of [...questions, ...topics, ...followUps]) {
        if (typeof phrase !== 'string') continue;
        const key = normalizeCase(phrase);
        if (suggestions.has(key)) continue;
        const bot = names.get(context.botId);
        let candidate = completion(phrase, draft, bot);
        if (!candidate.next || key === prefix) {
          candidate = null;
          for (const variant of definitionCompletions(phrase)) {
            const { next } = completion(variant.text, draft, bot);
            if (!next) continue;
            candidate = { text: phrase, bot, next, insert: variant.accept(draft + next) };
            break;
          }
        }
        if (!candidate || findLocalAnswer(phrase, available)?.entry !== entry) continue;
        suggestions.set(key, candidate);
        if (suggestions.size === 4) return [...suggestions.values()];
      }
    }
  }
  for (const phrase of GREETINGS) {
    const key = normalizeCase(phrase);
    if (key !== prefix && key.startsWith(prefix)) suggestions.set(key, completion(phrase, draft, bothBot.name));
  }
  return [...suggestions.values()].slice(0, 4);
}

export async function respondBoth(messages, contexts, bots, fallback) {
  const turn = messages.findLastIndex(message => message?.role === 'user' && typeof message.content === 'string');
  const content = messages[turn]?.content;
  const input = content && stripMessageMetadata(content).trim();
  if (!input) return null;

  if (isGreeting(input)) return { role: 'assistant', content: 'Olá! Sou Both. Posso reunir respostas dos bots do ThinkIac. Como posso ajudar?' };
  const { names, available } = bothResources(contexts, bots);
  // Only split independent questions. A conjunction inside a comparison must stay intact.
  const parts = input.split(/(?<=\?)\s+|\s+e\s+(?=(?:o\s*que|quem|como|qual|quais|por que|onde)\s)/iu);
  const answers = [];
  const unresolved = [];
  for (const part of parts) {
    const sum = sumCommand.exec(part.trim());
    if (sum) {
      answers.push(String(BigInt(sum[1]) + BigInt(sum[2])));
      continue;
    }
    const match = findLocalAnswer(part, available);
    if (!match) {
      unresolved.push(part);
      continue;
    }
    const { context, entry } = match;
    answers.push(`**${names.get(context.botId)}**\n\n${entry.answer}${context.source ? `\n\nFonte: ${context.source}` : ''}`);
  }

  if (unresolved.length) {
    const history = messages.slice(0, turn);
    if (answers.length) {
      history.push({ role: 'user', content: input }, { role: 'assistant', content: answers.join('\n\n') });
    }
    const response = await respondWithFallback([...history, { role: 'user', content: parts.length === 1 ? content : unresolved.join('\n') }], fallback);
    answers.push(response.content);
  }
  return { role: 'assistant', content: answers.join('\n\n') };
}
