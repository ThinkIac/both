// Storage contracts ported from bot/memory/__init__.py (Apache-2.0).
// Readers decide what a line states; this layer never infers a fact from a question.
import { withoutFiller } from './filler.js';
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const plain = value => String(value ?? '').trim().toLowerCase();
const listKeys = new Set(['places', 'allergies', 'people', 'plans', 'condition']);
export function user(memory) {
  if (!memory.user || typeof memory.user !== 'object' || Array.isArray(memory.user)) memory.user = {};
  return memory.user;
}
export function log(memory) { if (!Array.isArray(memory.facts_log)) memory.facts_log = []; return memory.facts_log; }
export function others(memory) { if (!Array.isArray(memory.others)) memory.others = []; return memory.others; }
function record(memory, key, value, text) {
  log(memory).push({ key, value, turn: (memory.turns || []).length, text });
}
export function keepFact(memory, key, value, text = '') {
  if (value == null || value === '' || equal(value, []) || equal(value, {})) return;
  const known = user(memory);
  if (Array.isArray(value)) value = value.map(one => typeof one === 'string' ? withoutFiller(one) : one);
  if (['plan', 'plans'].includes(key) && !Array.isArray(value)) value = withoutFiller(value);
  if (key === 'plans') {
    for (const one of Array.isArray(value) ? value : [value]) {
      if (!readsAsAPlan(one, text)) continue;
      let plans = Array.isArray(known.plans) ? known.plans : [];
      if (plans.includes(one)) continue;
      const thing = planIdentity(one);
      if (thing) plans = plans.filter(held => planIdentity(held) !== thing);
      plans.push(one); known.plans = plans.slice(-6);
    }
    record(memory, key, value, text); return;
  }
  if (key === 'tastes') {
    const held = Array.isArray(known.tastes) ? known.tastes : [];
    for (const taste of Array.isArray(value) ? value : [value]) {
      if (!taste || !taste.thing) continue;
      const same = held.find(item => plain(item.thing).replace(/\s+/g, ' ') === plain(taste.thing).replace(/\s+/g, ' '));
      if (same) { if (same.how === taste.how) continue; same.how = taste.how; }
      else held.push(taste);
      record(memory, 'taste', taste, text);
    }
    known.tastes = held.slice(-6); return;
  }
  if (key === 'owns') {
    const held = known.owns && typeof known.owns === 'object' ? known.owns : {};
    for (const [thing, name] of Object.entries(value)) {
      if (!thing || !name || equal(held[thing], name)) continue;
      held[thing] = structuredClone(name); record(memory, key, { [thing]: name }, text);
    }
    known.owns = held; return;
  }
  // Plans and pets have their own linguistic merge policies, not this generic list policy.
  if (listKeys.has(key) && key !== 'plans') {
    const held = Array.isArray(known[key]) ? known[key] : [];
    for (const item of Array.isArray(value) ? value : [value]) {
      if (!item || held.some(one => equal(one, item))) continue;
      held.push(structuredClone(item)); record(memory, key, item, text);
    }
    known[key] = held.slice(-8); return;
  }
  if (equal(known[key], value)) return;
  known[key] = structuredClone(value); record(memory, key, value, text);
}
function fold(known, entry) {
  for (const [key, value] of Object.entries(entry)) {
    if (['who', 'pronoun'].includes(key)) continue;
    if (key === 'ages') {
      known.ages = [...value]; for (const field of ['age', 'to_come', 'turns']) delete known[field]; continue;
    }
    if (key === 'age' && known.ages?.length) {
      known.age = value; for (const field of ['ages', 'months', 'to_come', 'turns']) delete known[field]; continue;
    }
    if (key === 'age' && Number.isInteger(value) && Number.isInteger(known.age)) {
      const ahead = entry.turns || '', knew = known.turns || '';
      if (ahead && !knew) { known.to_come = value; known.turns = ahead; continue; }
      if (knew && !ahead) {
        if (!Number.isInteger(known.to_come) && known.age !== value) known.to_come = known.age;
        known.age = value;
        if (Number.isInteger(known.to_come) && known.to_come <= value) { delete known.to_come; delete known.turns; }
        continue;
      }
      if (ahead && knew && value !== known.age) { known.to_come = value; known.turns = ahead; continue; }
    }
    if (!Array.isArray(value)) known[key] = structuredClone(value);
    else {
      if (!(key in known)) known[key] = [];
      if (Array.isArray(known[key])) for (const item of value) if (!known[key].some(one => equal(one, item))) known[key].push(structuredClone(item));
    }
  }
  return known;
}
const anotherWords = new Set('other another second third fourth youngest eldest oldest first middle last'.split(' '));
function saidAnother(text, who) {
  const words = plain(text).match(/[a-z']+/g) || [], word = plain(who);
  return !!word && words.some((one, at) => (one === word || one.replace(/s+$/, '') === word.replace(/s+$/, '')) && words.slice(Math.max(0, at - 2), at).some(w => anotherWords.has(w)));
}
export function rememberOther(memory, entry, text = '') {
  if (!entry || Array.isArray(entry) || typeof entry !== 'object' || !Object.values(entry).some(Boolean)) return;
  const who = entry.who || '', named = plain(entry.name), held = others(memory);
  if (!who && named) {
    const same = held.filter(one => plain(one.name) === named);
    return same.length === 1 ? fold(same[0], entry) : undefined;
  }
  for (const known of held) {
    if (known.who !== who || entry.name && known.name && plain(entry.name) !== plain(known.name)) continue;
    if (!entry.name && !known.name && Number.isInteger(entry.age) && Number.isInteger(known.age) && entry.age !== known.age && saidAnother(text, who)) continue;
    return fold(known, entry);
  }
  const kept = structuredClone(entry);
  held.push(kept); record(memory, 'other', kept, text);
}
export function forget(memory, key, values, why = null) {
  const known = user(memory), wanted = Array.isArray(values) ? values : [values];
  const doomed = new Set(wanted.map(plain).filter(Boolean)), had = known[key];
  if (key === 'pets') {
    if (!Array.isArray(had) || !doomed.size) return [];
    const kept = [], gone = [];
    for (const pet of had) {
      if (!pet || typeof pet !== 'object') continue;
      const worded = doomed.has(plain(pet.animal)) || doomed.has(plain(pet.name));
      const named = wanted.some(value => equal(value, pet));
      if (!doomed.has('*') && !worded && !named) { kept.push(pet); continue; }
      if (named && !doomed.has('*') && !worded && (pet.count || 1) > 1) {
        pet.count--; if (pet.count <= 1) delete pet.count; kept.push(pet); continue;
      }
      gone.push(pet);
    }
    if (kept.length) known[key] = kept; else delete known[key];
    if (gone.length) {
      const past = (known.pets_gone || []).filter(pet => pet && typeof pet === 'object');
      for (const pet of gone) if (!past.some(one => equal(one, pet))) past.push({ ...pet, gone: why || 'gone' });
      known.pets_gone = past;
    }
    return gone;
  }
  if (listKeys.has(key)) {
    if (!Array.isArray(had) || !doomed.size) return [];
    known[key] = had.filter(value => !doomed.has(plain(value)));
    return had.filter(value => doomed.has(plain(value)));
  }
  if (had != null && doomed.has(plain(had))) { delete known[key]; return [had]; }
  return [];
}
export const thereIsAChat = memory => (memory?.turns || []).some(turn => typeof turn?.user === 'string' && turn.user.trim());
const countHead = /^\W*(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a few|several|lots of|\d+)\b/i;
const questionOpen = /^\W*(?:what|how|why|when|where|who|which|whose|should|shall|do|does|did|can|could|is|are|was|were|will|would|any)\b/i;
export function readsAsAPlan(value, text = '') {
  value = String(value).trim().replace(/\s+/g, ' ');
  if (value.split(' ').length < 2 || countHead.test(value)) return false;
  const said = String(text || '').trim().replace(/\s+/g, ' ');
  return !(said && (said.endsWith('?') || questionOpen.test(said)));
}
const whenWords = new Set('january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec monday tuesday wednesday thursday friday saturday sunday weekend next this coming tomorrow tonight morning afternoon evening week month year the of on in at for and on'.split(' '));
function planIdentity(plan) {
  const words = (plain(plan).match(/[a-z']+/g) || []).filter(word => !whenWords.has(word));
  return words.length > 1 ? words.join(' ') : '';
}
