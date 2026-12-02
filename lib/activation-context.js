import { listResources } from './bot-catalog.js';

const normalize = text => typeof text === 'string'
  ? text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  : '';

const matches = (values, predicate) => Array.isArray(values) && values.some(value => {
  const phrase = normalize(value);
  return phrase && predicate(phrase);
});

export function selectActivationContext(intent) {
  if (typeof intent !== 'string') return [];
  const query = normalize(intent.slice(0, 8000));
  if (!query) return [];

  const queryWithBoundaries = ' ' + query + ' ';
  const bots = new Map(listResources('bot').map(bot => [bot.id, bot]));
  const candidates = [];
  for (const context of listResources('bot-context')) {
    const bot = bots.get(context.botId);
    if (!bot || context.activation !== true || typeof context.source !== 'string' || !context.source.trim()
      || !Array.isArray(context.entries)) continue;

    for (const entry of context.entries) {
      if (typeof entry?.answer !== 'string' || !entry.answer.trim()) continue;
      const exact = matches(entry.questions, phrase => phrase === query);
      const topical = matches(entry.topics, phrase => queryWithBoundaries.includes(' ' + phrase + ' '));
      if (!exact && !topical) continue;
      candidates.push({
        botId: bot.id,
        rank: exact ? 2 : 1,
        evidence: {
          bot: (typeof bot.name === 'string' ? bot.name : bot.id).slice(0, 80),
          package: context.package.slice(0, 80),
          source: context.source.slice(0, 220),
          text: entry.answer.trim().slice(0, 600),
        },
      });
    }
  }
  candidates.sort((a, b) => b.rank - a.rank);
  const ranked = [];
  const seen = new Set();
  for (const candidate of candidates) {
    if (seen.has(candidate.botId)) continue;
    seen.add(candidate.botId);
    ranked.push(candidate);
  }
  return [...ranked, ...candidates.filter(candidate => !ranked.includes(candidate))]
    .slice(0, 4)
    .map(candidate => candidate.evidence);
}
