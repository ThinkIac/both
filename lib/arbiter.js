import { aPastThatIsNotThere } from './conversation-history.js';
import { normalize } from './understanding.js';
import { saidAgain } from './composer.js';

// Topic records have labels, not arbitrary metadata keys.
export function topicLabels(value) {
  if (typeof value === 'string') return [normalize(value).replaceAll('-', ' ')];
  if (Array.isArray(value)) return [...new Set(value.flatMap(topicLabels))];
  if (!value || typeof value !== 'object') return [];
  for (const key of ['id', 'label', 'topic', 'name', 'text']) if (typeof value[key] === 'string') return topicLabels(value[key]);
  if (value.topics) return topicLabels(value.topics);
  return Object.keys(value).filter(key => typeof value[key] === 'number').flatMap(topicLabels);
}

export function arbitrate(candidates, input, memory) {
  const history = memory.history || (memory.turns || []).flatMap(t => [{ role: 'user', content: t.user }, { role: 'assistant', content: t.bot }]);
  const sameReply = (left, right) => saidAgain(normalize(left || '')) === saidAgain(normalize(right || ''));
  const last = history.filter(t => t.role === 'assistant').at(-1)?.content || '';
  const repeatedAsk = normalize(history.filter(t => t.role === 'user').at(-1)?.content || '') === input.normalized;
  const own = topicLabels(input.topics), carried = topicLabels(input.topic || memory.topic);
  const words = new Set(input.tokens || input.words || []);
  const clean = ` ${normalize(input.clean || input.normalized || '')} `;
  const fit = (candidate, inherit = true) => topicLabels(candidate.answers).reduce((score, label) => score + (
    own.includes(label) || inherit && carried.includes(label) ? 2 :
      label.includes(' ') ? Number(clean.includes(` ${label} `)) : Number(words.has(label))), 0);
  let pool = candidates.filter(c => c.priority >= 0);
  if (!pool.length) pool = candidates;
  const safety = pool.filter(c => c.priority >= 9000);
  let reason = 'specialist';
  if (safety.length) { pool = safety; reason = 'safety'; }
  else {
    const freshLast = c => !c.text || !sameReply(c.text, last);
    const claims = pool.filter(c => c.takesAsItComes && freshLast(c));
    const claim = claims.find(c => c.priority >= 1000 || !pool.some(other => other !== c && (other.priority > c.priority || fit(other, false) > 0)));
    if (claim) {
      const override = pool.find(c => c.claimsInstead && c.priority > claim.priority && freshLast(c));
      pool = [override || claim]; reason = override ? 'claimsInstead' : 'takesAsItComes';
    } else {
      const instead = candidates.find(c => topicLabels(c.answersInstead).length && freshLast(c));
      if (instead) {
        const deferred = pool.find(c => instead.defersTo?.includes(c.module) && freshLast(c) && (!own.length || fit(c, false)));
        pool = [deferred || instead]; reason = deferred ? 'defersTo' : 'answersInstead';
      } else if (!repeatedAsk) {
        const fresh = pool.filter(c => !c.text || !history.some(t => t.role === 'assistant' && sameReply(t.content, c.text)));
        if (fresh.length) pool = fresh;
      }
    }
  }
  const baseline = pool[0];
  const inherit = !(baseline?.priority >= 7000);
  const chat = baseline?.priority >= 7000 && baseline.asksAboutChat;
  // Lexicographic fit: no numeric PRIORITY can overpower a stronger topic fit below safety.
  const ranked = [...pool].sort((a, b) => safety.length ? b.priority - a.priority :
    (chat ? 0 : fit(b, inherit) - fit(a, inherit)) || b.priority - a.priority);
  const initial = ranked[0];
  const winner = guardUnstartedChat(initial, candidates, input.text || input.clean || input.normalized, memory);
  if (winner !== initial) {
    reason = 'unstartedChat';
    ranked.splice(0, ranked.length, winner, ...ranked.filter(c => c !== winner));
  }
  return { winner, ranked: ranked.map(c => ({ id: c.id, priority: c.priority, score: safety.length ? c.priority : (chat ? 0 : fit(c, inherit)) * 30000 + c.priority, kind: c.kind, reason })) };
}

// The post-selection guard runs after every arbitration path.
export function guardUnstartedChat(winner, candidates, text, memory) {
  try {
    if (!winner || winner.priority >= 9000 || !aPastThatIsNotThere(winner.text, memory, text)) return winner;
    return candidates.find(candidate => candidate.priority >= 0 && !aPastThatIsNotThere(candidate.text, memory, text)) || winner;
  } catch {
    return winner;
  }
}
