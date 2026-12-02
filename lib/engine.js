import { understand, matches } from './understanding.js';
import { createMemory, remember, rememberToolReply } from './memory.js';
import { arbitrate } from './arbiter.js';
import { compose, template, pick } from './composer.js';
import { ModuleRuntime } from './runtime.js';
import { validateDefinition } from './definition.js';
import { readFacts } from './fact-reader.js';
import { extensionModules, toolCall } from './extensions.js';

function argumentsFor(value, context) {
  if (typeof value === 'string') return template(value, context);
  if (Array.isArray(value)) return value.map(v => argumentsFor(v, context));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, argumentsFor(v, context)]));
  return value;
}

export class BotEngine {
  constructor(definition, registry, { modules = [], choose } = {}) { this.registry = registry; this.definition = validateDefinition(definition, registry); this.modules = modules; this.choose = choose; }
  async respond(text, memory = createMemory(), { tools = [], toolResult, resultFallback } = {}) {
    if (typeof text !== 'string' || !text.trim() || text.length > 8000) throw new Error('Mensagem deve conter entre 1 e 8000 caracteres.');
    const started = performance.now();
    let input, ranked = [];
    const errors = [];
    const knowledge = { ...this.definition.knowledge };
    const modules = (toolResult ? [] : this.definition.rules).map(rule => ({
      name: rule.id, PRIORITY: memory.pending?.rule === rule.id ? Math.max(7000, rule.priority || 0) : rule.priority || 0, ANSWERS: rule.answers || [],
      respond: async (text, mine) => {
      const memory = mine;
      input = memory.understood;
      const candidates = [];
      const continuing = memory.pending?.rule === rule.id;
      if (!continuing && !matches(rule.when, input, memory)) return null;
      const facts = { ...memory.facts, ...(rule.set || {}) };
      if (continuing) {
        const slot = rule.slots?.find(s => s.name === memory.pending.slot);
        const value = text.trim();
        if (slot && (slot.type !== 'number' || /^\d+$/.test(value) && Number.isSafeInteger(Number(value)))) facts[slot.name] = slot.type === 'number' ? Number(value) : value;
      }
      const missing = (rule.slots || []).find(slot => facts[slot.name] === undefined || facts[slot.name] === '');
      const base = { id: rule.id, priority: continuing ? Math.max(7000, rule.priority || 0) : rule.priority || 0, answers: rule.answers || [], facts, topic: rule.topic, kind: 'response' };
      const context = { facts, input, knowledge, bot: { name: this.definition.name } };
      if (missing) return { ...base, text: compose(Array.isArray(missing.prompt) ? pick(missing.prompt, memory, text) : missing.prompt, context), pending: { rule: rule.id, slot: missing.name }, kind: 'clarification' };
      try {
        if (rule.tool) {
          candidates.push({ ...base, kind: 'tool', tool: toolCall(rule.tool.name, argumentsFor(rule.tool.arguments || {}, context), tools) });
        } else if (rule.handler) {
          const proposal = await this.registry.get(rule.handler)(structuredClone({ ...context, memory }));
          if (proposal === null || proposal === undefined) return null;
          const response = typeof proposal === 'string' ? proposal : proposal.text;
          if (typeof proposal === 'object' && proposal.facts) Object.assign(facts, proposal.facts);
          if (typeof response !== 'string' || !response.trim()) throw new Error('Handler deve propor texto ou null.');
          candidates.push({ ...base, text: response, kind: 'registered' });
        } else {
          const response = rule.knowledge ? knowledge[rule.knowledge] : rule.response;
          candidates.push({ ...base, text: compose(Array.isArray(response) ? pick(response, memory, text) : response, context, memory.turn), kind: rule.knowledge ? 'knowledge' : 'response' });
        }
      } catch (error) { errors.push({ id: rule.id, error: error.message }); }
      const candidate = candidates[0];
      if (candidate) {
        Object.assign(mine.facts, candidate.facts);
        mine.pending = candidate.pending || null;
        if (candidate.topic) mine.topic = candidate.topic;
      }
      return candidate;
    } }));
    modules.push({ name: '_understanding', PRIORITY: 10001, observe: (text, state) => {
      state.understood = toolResult && state.understood ? state.understood : understand(text, this.definition, state);
      input = state.understood;
      if (!toolResult) readFacts(input, state);
    } });
    modules.push({ name: '@fallback', PRIORITY: -10001, respond: () => ({
      id: 'fallback', priority: -10001, kind: 'fallback',
      text: resultFallback || this.definition.fallback || 'Ainda não tenho um comportamento para essa mensagem. Pode detalhar?',
    }) });
    const extensions = extensionModules(this.definition, this.registry, { knowledge, tools, toolResult });
    const runtime = new ModuleRuntime([...modules, ...extensions, ...(toolResult ? [] : this.modules)], { choose: this.choose || ((_text, state, candidates) => {
      const result = arbitrate(candidates, state.understood, state); ranked = result.ranked; return result.winner;
    }) });
    const result = await runtime.turn(text, memory, { tools, definition: this.definition });
    const { winner } = result;
    errors.push(...result.errors.map(error => ({ ...error, id: error.module })));
    if (!ranked.length) ranked = result.candidates.map(c => ({ id: c.id, priority: c.priority, score: c.priority, kind: c.kind || 'module' }));
    return {
      message: { role: 'assistant', content: winner.text || null, ...(winner.tool && { tool_calls: [winner.tool] }) },
      memory: toolResult ? rememberToolReply(result.memory, input, winner) : remember(result.memory, input, winner),
      trace: { input, selected: winner.id, candidates: ranked, errors, elapsedMs: Math.round((performance.now() - started) * 100) / 100 },
    };
  }
}
