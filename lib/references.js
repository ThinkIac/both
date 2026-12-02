// Shared reference reader. Entity vocabularies belong to each specialist.
export function resolveReferences(tokens, previous, { topic = null, intent = 'statement', ownTopics = [], entities: ownEntities = [], clauses = [] } = {}) {
  const result = { it: null, that: null, they: null, there: null, he: null, she: null, kind: null, followup: false };
  if (!previous) return result;
  const entities = previous.entities || [];
  const things = entities.filter(e => e.type === 'thing');
  let target = things[0]?.text || null;
  if (things.length) {
    let at = things[0].at;
    for (const next of things.slice(1)) { if (next.at === at + 1) { target += ` ${next.text}`; at = next.at; } }
    result.kind = 'thing';
  } else {
    for (const type of ['title', 'name', 'place', 'person']) {
      const entity = entities.find(e => e.type === type);
      if (entity) { target = entity.text; result.kind = type; break; }
    }
  }
  if (!target && topic) { target = typeof topic === 'string' ? topic : topic.label || topic.text || null; result.kind = target ? 'topic' : null; }
  const groups = pronouns;
  const used = Object.fromEntries(Object.entries(groups).map(([key, forms]) => [key, tokens.some(t => forms.includes(t))]));
  const person = ['name', 'title', 'person'].map(type => entities.find(e => e.type === type)?.text).find(Boolean) || target;
  const placeholder = aPlaceholderIt(tokens);
  const hasOther = ['that', 'they', 'there', 'he', 'she'].some(name => used[name]);
  let reference = Object.values(used).some(Boolean);
  if (placeholder && !hasOther) reference = false;
  if (reference) Object.assign(result, { it: target, that: target, they: target, he: person, she: person });
  result.there = entities.find(e => e.type === 'place')?.text || (topic === 'geography-and-travel' ? 'geography and travel' : null);
  const social = ['greeting', 'farewell', 'thanks', 'ack'].includes(intent);
  const start = tokens.slice(0, 4).join(' ');
  const opens = !(placeholder && !hasOther) && (followupStarts.some(phrase => start === phrase || start.startsWith(`${phrase} `)) || onlyThePurpose(tokens));
  const short = tokens.length <= 3 && !social;
  const asks = intent === 'question' && !ownTopics.length;
  result.followup = !social && !!(reference || opens || short || asks);
  const moved = !!ownTopics.length && !ownTopics.includes(typeof topic === 'string' ? topic : topic?.label);
  const named = [];
  for (const name of ['it', 'that', 'they', 'there']) {
    const at = tokens.findIndex(word => groups[name].includes(word));
    if (at < 0 || at && pointingBack.has(tokens[at - 1])) continue;
    const asksAbout = clauses.some(clause => askOpeners.has(clause[0]) && clause.slice(0, 3).some(word => groups[name].includes(word)));
    if (asksAbout) continue;
    if (!ownEntities.some(entity => ['title', 'name', 'person'].includes(entity.type) && entity.at < at) && !(moved && aThingOfItsOwn(tokens, at, tokens[at]))) continue;
    named.push(name); result[name] = null;
    if (['they', 'that'].includes(name)) result.he = result.she = null;
  }
  const pointed = ['it', 'that', 'they', 'there'].filter(name => used[name]);
  if (pointed.length && pointed.length === named.length && pointed.every(name => named.includes(name)) && !used.he && !used.she) result.followup = !social && !!(opens || short || asks);
  return result;
}
const pronouns = { it: ['it', 'its', 'itself', 'isso', 'isto'], that: ['that', 'this', 'these', 'those', 'one', 'ones', 'aquilo'], they: ['they', 'them', 'their', 'theirs', 'eles', 'elas'], there: ['there', 'la', 'ali'], he: ['he', 'him', 'his', 'himself', 'ele'], she: ['she', 'her', 'hers', 'herself', 'ela'] };
const followupStarts = ['and', 'also', 'but', 'so', 'what about', 'how about', 'what if', 'and what', 'then', 'why', 'how long', 'how much', 'how many', 'how often', 'when', 'where', 'which', 'same', 'another', 'more', 'else', 'other', 'instead', 'so that', 'ok and', 'ok so', 'even if', 'does it', 'is it', 'can it', 'will it', 'does that', 'is that', 'can that', 'will that', 'would it', 'should it', 'what else', 'anything else', 'and then', 'e', 'mas', 'entao'];
const pointingBack = new Set('on in at with to for from by under over near into onto around inside outside about off through across behind beside'.split(' '));
const askOpeners = new Set('will would shall should can could do does did may might must'.split(' '));
const clauseSubjects = new Set('i you we they he she it there its im ive dont cant thats'.split(' '));
const determiners = new Set('a an the this these those that my your his her its our their some any each every another'.split(' '));
const pronounWords = new Set(Object.values(pronouns).flat());
export function onlyThePurpose(tokens) { return tokens.length >= 2 && tokens[0] === 'to' && !tokens.slice(1).some(word => clauseSubjects.has(word)); }
export function aThingOfItsOwn(tokens, at, word) {
  let opened = null;
  for (let index = at - 2; index > Math.max(-1, at - 12); index--) {
    if (determiners.has(tokens[index]) && index + 1 < at) { opened = index; break; }
    if (pronounWords.has(tokens[index])) return false;
  }
  return opened !== null && (['its', 'their'].includes(word) || tokens.slice(opened, at).some(token => ['and', 'but', 'so', 'then'].includes(token)));
}
const standsForSomething = new Set('it its them they that this these those him her one ones there'.split(' '));
const leavesSomethingOut = new Set('after before then while during since until till instead without with on in at for to from about when if and but or that'.split(' '));
export function aPlaceholderIt(tokens) {
  const said = tokens.join(' '), frame = said.match(/^(?:is|was|would|will|does|did|can|could|should)(?:n'?t)?\s+it\s+(?:[a-z']+\s+){0,3}?to\s+[a-z]+/);
  if (!frame) return false;
  const rest = said.slice(frame[0].length);
  if (/\b(?:a|an|the|some|any|my|your|our|their|his|her|its|another)\s+[a-z]/i.test(rest)) return false;
  const words = rest.trim().split(/\s+/).filter(Boolean);
  return !words.some(word => standsForSomething.has(word)) && !leavesSomethingOut.has(words.at(-1));
}
