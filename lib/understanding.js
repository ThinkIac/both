import { resolveReferences } from './references.js';
export const normalize = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const CHAT = new Map([['idk','i do not know'],['imo','in my opinion'],['btw','by the way'],['pls','please'],['plz','please'],['wanna','want to'],['gonna','going to'],['tmoz','tomorrow'],['tmrw','tomorrow'],['wats','what is'],['whats','what is'],['cn u','can you'],['can u','can you'],['thank u','thank you']]);
const CONTRACTIONS = new Map([["can't",'cannot'],['cant','cannot'],["won't",'will not'],['wont','will not'],["don't",'do not'],['dont','do not'],["doesn't",'does not'],['doesnt','does not'],["didn't",'did not'],['didnt','did not'],["isn't",'is not'],['isnt','is not'],["aren't",'are not'],['arent','are not'],["wasn't",'was not'],['wasnt','was not'],["weren't",'were not'],['werent','were not'],["i'm",'i am'],['im','i am'],["i've",'i have'],['ive','i have'],["i'll",'i will'],['ill','i will'],["you're",'you are'],['youre','you are'],["that's",'that is'],['thats','that is']]);
const BREAKS = new Set('anyway anyways actually instead otherwise also plus so but then however meanwhile finally'.split(' '));
const ASK_WORDS = new Set('what why how when where who which whose can could should would is are do does did will have has shall may might am was were qual quem como onde quando quanto porque'.split(' '));
function replaceWhole(text, from, to) { const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return text.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'gu'), to); }

/** Memory-free shared normalisation record consumed by every module. */
export function normalizeInput(value) {
  let clean = normalize(value).replace(/[’`]/g, "'").replace(/([a-z])\1{2,}/g, '$1$1');
  for (const [from, to] of [...CHAT, ...CONTRACTIONS].sort((a, b) => b[0].length - a[0].length)) clean = replaceWhole(clean, from, to);
  const clauses = clean.split(/(?:[.!?;]+|\s*,\s*)/).flatMap(part => { const words = part.trim().split(/\s+/).filter(Boolean), out = []; let start = BREAKS.has(words[0]) ? 1 : 0; for (let at = start + 1; at < words.length; at++) if (BREAKS.has(words[at])) { out.push(words.slice(start, at).join(' ')); start = at + 1; } out.push(words.slice(start).join(' ')); return out; }).filter(Boolean);
  const ask = clauses.findIndex(clause => ASK_WORDS.has(clause.split(' ')[0]));
  const tokens = clean.match(/[\p{L}]+(?:'[\p{L}]+)*|\d+(?:[.,]\d+)*[\p{L}%]*/gu) || [];
  return { clean, normalized: clean, tokens, words: tokens, clauses, focus: ask < 0 ? Math.max(0, clauses.length - 1) : ask };
}

export function understand(text, definition, memory) {
  const base = normalizeInput(text);
  let normalized = base.normalized;
  const replacements = { ...(definition.corrections || {}), ...(definition.synonyms || {}) };
  for (const [alias, canonical] of Object.entries(replacements).sort((a, b) => b[0].length - a[0].length)) {
    const escaped = normalize(alias).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    normalized = normalized.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'gu'), normalize(canonical));
  }
  const tokens = normalized.match(/[\p{L}]+(?:'[\p{L}]+)*|\d+(?:[.,]\d+)*[\p{L}%]*/gu) || [];
  const topics = Object.entries(definition.topics || {}).filter(([, words]) => words.some(word => normalized.includes(normalize(word)))).map(([topic]) => topic);
  const intent = /^(ola|oi|bom dia|boa tarde|boa noite)[!. ]*$/.test(normalized) ? 'greeting'
    : /^(tchau|ate mais|adeus)/.test(normalized) ? 'farewell'
    : /^(obrigad[oa]|valeu)/.test(normalized) ? 'thanks'
    : /^(sim|nao|ok|certo)[!. ]*$/.test(normalized) ? 'ack'
    : /^(qual|quem|como|onde|quando|quanto|por que)\b/.test(normalized) || normalized.includes('?') ? 'question' : 'statement';
  const entities = [];
  for (const [type, entries] of Object.entries(definition.entities || {})) {
    for (const entry of entries) {
      const phrase = normalize(entry).split(' ');
      for (let at = 0; at < tokens.length; at++) if (phrase.every((word, i) => tokens[at + i] === word)) entities.push({ type, text: entry, at });
    }
  }
  entities.sort((a, b) => a.at - b.at);
  const previous = (memory.turns || []).at(-1);
  const previousRead = memory.understood || (previous ? { entities: [], topic: memory.topic } : null);
  const resolved = resolveReferences(tokens, previousRead, { topic: memory.topic, intent, ownTopics: topics, entities, clauses: normalized.split(/[.!?;,]+/).map(clause => clause.trim().split(/\s+/)) });
  const followup = resolved.followup;
  const references = tokens.filter(token => ['isso', 'isto', 'ele', 'ela', 'aquilo', 'it', 'that'].includes(token)).map(token => ({ token, subject: memory.topic || null }));
  const returned = /\b(voltar|voltando|retomar)\b/.test(normalized) ? topics[0] || null : null;
  return { text, normalized, clean: normalized, tokens, words: tokens, topics, topic: topics[0] || (followup ? memory.topic : null), followup,
    kind: intent === 'question' ? 'question' : ['greeting', 'farewell', 'thanks', 'ack'].includes(intent) ? 'social' : 'statement', intent,
    clauses: base.clauses, focus: base.focus,
    numbers: [...normalized.matchAll(/(-?\d+(?:[.,]\d+)?)\s*(minutos?|horas?|dias?|kg|km|reais)?/g)].map(match => ({ value: Number(match[1].replace(',', '.')), unit: match[2] || null })),
    entities, refs: resolved, references, returned, negated: /\b(nao|nunca|nem|sem)\b/.test(normalized),
    keywords: tokens.filter(token => token.length > 2 && !['que', 'como', 'uma', 'para', 'com', 'isso'].includes(token)).slice(0, 14),
  };
}

export function matches(condition, input, memory) {
  if (!condition) return true;
  if (condition.all && !condition.all.every(c => matches(c, input, memory))) return false;
  if (condition.any && !condition.any.some(c => matches(c, input, memory))) return false;
  if (condition.not && matches(condition.not, input, memory)) return false;
  if (condition.includes && !condition.includes.some(word => input.normalized.includes(normalize(word)))) return false;
  if (condition.equals !== undefined && normalize(condition.equals) !== input.normalized) return false;
  if (condition.intent && input.intent !== condition.intent) return false;
  if (condition.followup !== undefined && input.followup !== condition.followup) return false;
  if (condition.topic && input.topic !== condition.topic) return false;
  if (condition.fact && !memory.facts[condition.fact]) return false;
  return true;
}
