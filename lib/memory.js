import { keepFact, rememberOther } from './fact-store.js';
export { keepFact, rememberOther, forget, user, others, log, thereIsAChat } from './fact-store.js';
export function createMemory() {
  return { facts: {}, user: {}, others: [], facts_log: [], topics: [], turns: [], topic: null, pending: null, history: [], turn: 0, asked: null, answers: {} };
}
export function rememberFact(memory, key, value, text = '', who = null) {
  if (who) {
    const start = memory.facts_log?.length || 0;
    const result = rememberOther(memory, { who, [key]: value }, text);
    for (const entry of (memory.facts_log || []).slice(start)) entry.who = who;
    return result;
  }
  return keepFact(memory, key, value, text);
}
export const recent = (memory, count = 4) => Array.isArray(memory?.turns) ? memory.turns.slice(-count) : [];
export function lastUser(memory, count = 1) {
  const turns = recent(memory, count);
  if (count > 1) return turns.map(turn => turn.user || '');
  return turns.at(-1)?.user || memory?.history?.filter(turn => turn.role === 'user').at(-1)?.content || '';
}
export const lastBot = memory => recent(memory, 1).at(-1)?.bot || memory?.history?.filter(turn => turn.role === 'assistant').at(-1)?.content || '';
export const lastModule = memory => recent(memory, 1).at(-1)?.module ?? null;
export const name = memory => typeof memory?.user?.name === 'string' ? memory.user.name : '';
export function rememberToolReply(memory, input, winner) {
  const turns = memory.turns.slice(0, -1);
  const last = turns.at(-1);
  const history = [...memory.history];
  if (winner.text) {
    if (last) turns[turns.length - 1] = { ...last, bot: winner.text, module: winner.module };
    const reply = { role: 'assistant', content: winner.text };
    if (history.at(-1)?.role === 'assistant') history[history.length - 1] = reply;
    else history.push(reply);
  }
  const result = { ...memory, history: history.slice(-80), turns };
  for (const [key, value] of Object.entries(result.facts)) {
    if (JSON.stringify(result.user?.[key]) !== JSON.stringify(value)) rememberFact(result, key, value, input.text);
  }
  return result;
}
export function remember(memory, input, winner) {
  const topic = winner.topic || input.topic || memory.topic;
  const facts = { ...memory.facts, ...winner.facts };
  const result = {
    ...memory, facts, topic,
    pending: winner.pending || null, turn: (memory.turn || 0) + 1,
    history: [...(memory.history || []), { role: 'user', content: input.text }, { role: 'assistant', content: winner.text || '[tool_call]' }].slice(-80),
    topics: [...(memory.topics || []), ...(topic && topic !== memory.topic ? [{ topic, turn: memory.turn, text: input.text }] : [])].slice(-80),
    answers: { ...(memory.answers || {}), ...(topic && winner.text && !['fallback', 'clarification'].includes(winner.kind) ? { [topic]: winner.text } : {}) },
  };
  for (const [key, value] of Object.entries(facts)) if (JSON.stringify(memory.user?.[key]) !== JSON.stringify(value)) rememberFact(result, key, value, input.text);
  return result;
}
