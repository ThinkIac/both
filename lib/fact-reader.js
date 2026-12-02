import { keepFact, rememberOther } from './fact-store.js';

const trim = value => String(value || '').trim().replace(/[.!?]+$/, '').trim();
const RELATIONS = 'son|daughter|child|kid|brother|sister|mother|mum|mom|father|dad|husband|wife|partner|friend';

/** Conservative shared readers: explicit assertions only, never questions. */
export function readFacts(input, memory) {
  if (!input || input.kind === 'question' || /\?$/.test(input.text || '')) return [];
  const line = input.clean || input.normalized || '', found = [];
  const own = (key, value) => { value = trim(value); if (!value) return; keepFact(memory, key, value, input.text); found.push({ key, value }); };
  let match;
  if ((match = line.match(/^(?:my name is|i am called|call me)\s+([a-z][a-z'-]{1,40})$/i))) own('name', match[1]);
  if ((match = line.match(/^i am\s+(\d{1,3})(?:\s+years? old)?$/i))) { keepFact(memory, 'age', Number(match[1]), input.text); found.push({ key: 'age', value: Number(match[1]) }); }
  if ((match = line.match(/^i live in\s+(.+)$/i))) own('city', match[1]);
  if ((match = line.match(/^i am from\s+(.+)$/i))) own('from', match[1]);
  if ((match = line.match(/^i am\s+allergic to\s+(.+)$/i))) { const values = match[1].split(/\s*(?:,| and )\s*/).filter(Boolean); keepFact(memory, 'allergies', values, input.text); found.push({ key: 'allergies', value: values }); }
  if ((match = line.match(/^i am\s+(vegetarian|vegan|pescatarian|gluten[- ]free|dairy[- ]free)$/i))) own('diet', match[1]);
  if ((match = line.match(/^i\s+(like|love|hate|dislike)\s+(.+)$/i))) { const value = { thing: trim(match[2]), how: /hate|dislike/.test(match[1]) ? 'no' : 'yes' }; keepFact(memory, 'tastes', value, input.text); found.push({ key: 'taste', value }); }
  if ((match = line.match(new RegExp(`^(?:my )?(${RELATIONS})(?:'s name is| is called)\\s+([a-z][a-z'-]{1,40})$`, 'i')))) { const value = { who: match[1], name: match[2] }; rememberOther(memory, value, input.text); found.push({ key: 'other', value }); }
  if ((match = line.match(new RegExp(`^(?:my )?(${RELATIONS})\\s+(?:is|is aged)\\s+(\\d{1,3})(?:\\s+years? old)?$`, 'i')))) { const value = { who: match[1], age: Number(match[2]) }; rememberOther(memory, value, input.text); found.push({ key: 'other', value }); }
  return found;
}
