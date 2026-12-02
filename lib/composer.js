import { anEarlierTurn, aPastThatIsNotThere } from './conversation-history.js';
import { seededChoice } from './seeded-choice.js';
export function template(value, context) {
  return String(value).replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, path) => {
    let result = context;
    for (const key of path.split('.')) result = result && Object.hasOwn(result, key) ? result[key] : undefined;
    return result === undefined || result === null ? '' : String(result);
  });
}
export function compose(response, context, turn = 0) {
  return template(Array.isArray(response) ? response[turn % response.length] : response, context);
}

// Shared scope helpers, ported from bot/compose/__init__.py.
const negators = new Set('not no never hardly barely nothing without cant cannot dont doesnt didnt isnt wasnt arent werent wont wouldnt couldnt shouldnt havent hasnt aint nao nunca nem sem'.split(' '));
const auxiliaries = new Set('can could do does did is was were are would should have has had wo ai must need might'.split(' '));
const contracted = new Set('do did ca wo ai is are was were has have had could would should must need dare does am might'.split(' '));
export function negator(word) {
  const plain = word.replace(/['’]/g, '');
  return negators.has(plain) || plain.length > 3 && plain.endsWith('nt') && contracted.has(plain.slice(0, -2));
}
export function turned(words) {
  return words.some((word, i) => negator(word) || word === 't' && i > 0 && auxiliaries.has(words[i - 1]));
}
export function turnsRound(words) {
  if (!turned(words)) return false;
  const plain = words.map(word => word.replace(/['’]/g, ''));
  return !(plain.some(word => ['believe', 'believed', 'imagine', 'imagined', 'thought', 'think'].includes(word)) && plain.some(word => ['cant', 'cannot', 'couldnt', 'never', 'always'].includes(word)));
}
function prefixes(clean, phrase, window) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [...clean.matchAll(new RegExp(`\\b${escaped}\\b`, 'g'))].map(match => clean.slice(0, match.index).trim().split(/\s+/).slice(-window));
}
export function negated(clean, phrase, window = 3) {
  return !negator(phrase.split(/\s+/)[0]) && prefixes(clean, phrase, window).some(turnsRound);
}
export function nearly(clean, phrase, window = 2) {
  return !['nearly', 'almost', 'quase'].includes(phrase.split(/\s+/)[0]) && prefixes(clean, phrase, window).some(words => words.some(w => ['nearly', 'almost', 'quase'].includes(w)));
}
const sure = new Set('think thought know knew reckon guess suppose sure expect imagine say believe believed certain'.split(' '));
const doubtWords = new Set('doubt doubts doubted doubting unsure uncertain'.split(' '));
export function doubted(clean, window = 4) {
  const words = String(clean).split(/\s+/).map(word => word.replace(/^[.,!?;:"']+|[.,!?;:"']+$/g, '').replace(/’/g, ''));
  if (words.some(word => doubtWords.has(word))) return true;
  for (let i = 0; i < words.length; i++) {
    const before = words.slice(Math.max(0, i - window), i), word = words[i];
    if (!sure.has(word) || !turnsRound(before)) continue;
    if (['believe', 'believed', 'imagine', 'imagined', 'thought', 'think'].includes(word) && before.some(w => ['cant', 'cannot', 'couldnt', 'never', 'always'].includes(w))) continue;
    if (['believe', 'believed'].includes(word) && words[i + 1] === 'it') continue;
    return true;
  }
  return false;
}
export const saidAgain = text => String(text || '').toLowerCase().trim().replace(/\s+/g, ' ').replace(/\b(?:he|she|they|him|her|them|his|hers|their|himself|herself|themselves)\b/gi, '@');
const helloOpens = ['hi ', 'hi,', 'hello', 'hey', 'morning', 'afternoon', 'evening', 'nice to meet', 'good to meet'];
const sentenceOpens = new Set(`a an the and but or nor so yet if then when while with without for from to of in on at by it its it's i i'm im you you're ur your yours he she they we us them there here this that these those what whats why how who whom where which yes no not never always often usually sometimes maybe perhaps probably honestly actually really just only also still even too one two three four five few some any all each both most many more less least enough good bad best worst great fine okay ok right well now today tonight tomorrow first next last check try keep stop start put take give get go going let leave look make use ask call add avoid buy clean cook cover cut drink eat drive hold pick raise read ring run say see set sit sort speak stick tell turn walk wash wear write fill fix top find change wait watch worth sounds looks seems sorry thanks thank please sorry glad sadly luckily hopefully`.split(' '));
export function greetWith(name, reply) {
  if (!name || typeof reply !== 'string' || !reply.trim()) return reply;
  const body = reply.trim(), low = body.toLowerCase();
  if (helloOpens.some(hello => low.startsWith(hello)) || low.startsWith(`i'm ${String(name).toLowerCase()}`)) return body;
  name = String(name).trim();
  if (/^I(?:['’]|\b)/.test(body)) return `Hi ${name} — ${body}`;
  const match = body.match(/^([A-Za-z'’-]{1,20})\s*(?:—|--|-|\?|!|:|,)/);
  if (match && !sentenceOpens.has(match[1].toLowerCase().replace(/^['’]+|['’]+$/g, ''))) return `Hi ${name}. ${body}`;
  return `Hi ${name} — ${body[0].toLowerCase()}${body.slice(1)}`;
}
export function nameJustGiven(memory) {
  if (memory.aside || !Array.isArray(memory.facts_log)) return '';
  const now = Array.isArray(memory.turns) ? memory.turns.length : 0;
  for (const entry of [...memory.facts_log].reverse()) {
    if (entry?.turn === now && entry.key === 'name' && typeof entry.value === 'string' && entry.value.trim()) return entry.value.trim();
  }
  return '';
}
export function withName(reply, memory) {
  if (typeof reply !== 'string' || !reply.trim()) return reply;
  const name = nameJustGiven(memory).replace(/\s+/g, ' ');
  if (!name || !/^\p{L}+$/u.test(name) || [...name].length > 20) return reply;
  const escaped = name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`\\b${escaped}'?s?\\b`).test(reply.toLowerCase())) return reply;
  return greetWith(name[0].toUpperCase() + name.slice(1).toLowerCase(), reply);
}

const fragmentExceptions = new Set('what who why when where which how whatever honestly really sorry right ok okay so then and but well anyway'.split(' '));
export function asksAboutAThingNobodySaid(option, last, said) {
  if (last && String(last).trim().endsWith('?')) return false;
  const fragment = String(option || '').match(/^\s*([A-Z][\p{L}\p{N}_'’]*(?:\s+[\p{L}\p{N}_'’]+){0,3})\?\s/u);
  if (!fragment) return false;
  const words = (fragment[1].toLowerCase().match(/[a-z']+/g) || []).filter(word => word.length > 2);
  if (!words.length || words.some(word => fragmentExceptions.has(word))) return false;
  const heard = new Set(`${last || ''} ${said || ''}`.toLowerCase().match(/[a-z']+/g) || []);
  return !words.some(word => heard.has(word));
}
export function pick(options, memory, seedText = '') {
  const turns = memory.turns || [];
  const last = turns.at(-1)?.bot;
  const standing = options.filter(option => !asksAboutAThingNobodySaid(option, last, seedText));
  if (standing.length) options = standing;
  if (!anEarlierTurn(memory)) {
    const backed = options.filter(option => !aPastThatIsNotThere(option, memory));
    if (backed.length) options = backed;
  }
  let fresh = options.filter(option => option !== last);
  if (!fresh.length) fresh = [...options];
  const said = new Map();
  turns.forEach((turn, position) => {
    if (turn && typeof turn === 'object' && !Array.isArray(turn) && !said.has(saidAgain(turn.bot))) said.set(saidAgain(turn.bot), position);
  });
  const unsaid = fresh.filter(option => !said.has(saidAgain(option)));
  if (unsaid.length) fresh = unsaid;
  else {
    const oldest = Math.min(...fresh.map(option => said.get(saidAgain(option)) ?? -1));
    fresh = fresh.filter(option => (said.get(saidAgain(option)) ?? -1) === oldest);
  }
  const seed = seedText ? turns.length * 7919 + [...String(seedText)].reduce((sum, char) => sum + char.codePointAt(0), 0) : turns.length;
  return seededChoice(fresh, seed);
}
