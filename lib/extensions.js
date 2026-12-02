import { randomUUID } from 'node:crypto';

export function toolCall(name, args, offered) {
  if (!offered.some(tool => (tool.function?.name || tool.name) === name)) {
    throw new Error(`Tool não oferecida: ${name}`);
  }
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Argumentos da Tool devem ser um objeto.');
  return { id: `call_${randomUUID()}`, type: 'function', function: { name, arguments: JSON.stringify(args) } };
}

export function extensionModules(definition, registry, context) {
  const { knowledge, tools, toolResult } = context;
  return Object.entries(definition.extensions || {}).flatMap(([id, config]) => {
    const extension = registry.getExtension(id);
    const { kind, data, handler, priority } = extension;
    if (toolResult ? kind !== 'toolResult' || extension.tool !== toolResult.name : kind === 'toolResult') return [];
    const invoke = memory => {
      const available = { facts: memory.facts, memory, knowledge };
      return handler(structuredClone({
        input: memory.understood,
        bot: { id: definition.id, name: definition.name },
        config,
        ...Object.fromEntries(data.map(key => [key, available[key]])),
        ...(['tool', 'toolResult'].includes(kind) && {
          tools: tools.filter(tool => extension.tools.includes(tool.function?.name || tool.name)),
        }),
        ...(toolResult && { toolResult }),
      }));
    };
    const module = { name: `extension:${id}`, PRIORITY: priority };
    if (kind === 'observer' || kind === 'knowledge') {
      module.observe = async (_text, memory) => {
        const value = await invoke(memory);
        if (value == null) return;
        if (typeof value !== 'object' || Array.isArray(value)) throw new Error('Extensão deve retornar um objeto.');
        const target = kind === 'observer' ? memory.facts : knowledge;
        for (const [key, entry] of Object.entries(structuredClone(value))) {
          if (!['__proto__', 'constructor', 'prototype'].includes(key)) target[key] = entry;
        }
      };
    } else {
      module.respond = async (_text, memory) => {
        const proposal = await invoke(memory);
        if (proposal == null) return null;
        const text = typeof proposal === 'string' ? proposal : proposal.text;
        let candidate;
        if (proposal.tool) {
          const { name, arguments: args = {} } = proposal.tool;
          if (!extension.tools.includes(name)) throw new Error(`Tool fora do manifesto: ${name}`);
          candidate = { id, kind: 'tool', tool: toolCall(name, args, tools) };
        } else {
          if (typeof text !== 'string' || !text.trim()) throw new Error('Extensão deve propor texto, Tool ou null.');
          candidate = { id, kind: 'registered', text };
        }
        for (const [key, value] of Object.entries(structuredClone(proposal.facts || {}))) {
          if (!['__proto__', 'constructor', 'prototype'].includes(key)) memory.facts[key] = value;
        }
        return candidate;
      };
    }
    return [module];
  });
}
