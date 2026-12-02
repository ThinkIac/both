const record = value => value && typeof value === 'object' && !Array.isArray(value);
const safeKey = key => /^[a-z][a-z0-9_-]{0,63}$/i.test(key) && !['__proto__', 'constructor', 'prototype'].includes(key);
const fields = (value, allowed) => { if (Object.keys(value).some(key => !allowed.includes(key))) throw new Error('Campo desconhecido na definição.'); };
function condition(c, depth = 0) {
  if (!record(c) || depth > 8) throw new Error('Condição inválida.');
  fields(c, ['all', 'any', 'not', 'includes', 'equals', 'topic', 'fact', 'intent', 'followup']);
  for (const key of ['all', 'any']) if (c[key] !== undefined) {
    if (!Array.isArray(c[key]) || !c[key].length || c[key].length > 30) throw new Error('Grupo de condições inválido.');
    c[key].forEach(child => condition(child, depth + 1));
  }
  if (c.followup !== undefined && typeof c.followup !== 'boolean') throw new Error('followup deve ser booleano.');
  if (c.not) condition(c.not, depth + 1);
  if (c.includes !== undefined && (!Array.isArray(c.includes) || !c.includes.length || c.includes.some(v => typeof v !== 'string' || !v.trim()))) throw new Error('Informe termos válidos.');
  for (const key of ['equals', 'topic', 'fact', 'intent']) if (c[key] !== undefined && typeof c[key] !== 'string') throw new Error('Condição textual inválida.');
}
export function validateDefinition(value, registry) {
  if (!record(value)) throw new Error('Definição inválida.');
  const d = structuredClone(value);
  fields(d, ['id', 'name', 'description', 'rules', 'knowledge', 'topics', 'synonyms', 'corrections', 'entities', 'fallback', 'extensions']);
  if (!safeKey(d.id || '') || typeof d.name !== 'string' || !d.name.trim() || d.name.length > 100) throw new Error('Informe id e nome válidos.');
  if (!Array.isArray(d.rules) || d.rules.length > 10000) throw new Error('Informe até 10.000 regras.');
  const ids = new Set();
  for (const r of d.rules) {
    if (!record(r)) throw new Error('Regra inválida.');
    fields(r, ['id', 'when', 'priority', 'answers', 'response', 'handler', 'knowledge', 'tool', 'slots', 'set', 'topic']);
    if (!safeKey(r.id || '') || ids.has(r.id)) throw new Error('IDs de regras devem ser únicos.');
    ids.add(r.id);
    if (r.when !== undefined) condition(r.when);
    if (r.priority !== undefined && (!Number.isFinite(r.priority) || Math.abs(r.priority) > 10000)) throw new Error('Prioridade inválida.');
    if (r.answers && (!Array.isArray(r.answers) || r.answers.some(x => typeof x !== 'string'))) throw new Error('Especialidades inválidas.');
    if ([r.response, r.handler, r.knowledge, r.tool].filter(x => x !== undefined).length !== 1) throw new Error('Cada regra deve ter uma resposta, handler, conhecimento ou tool.');
    if (r.response !== undefined && !(typeof r.response === 'string' || Array.isArray(r.response) && r.response.length && r.response.every(x => typeof x === 'string'))) throw new Error('Resposta inválida.');
    if (r.handler !== undefined && (typeof r.handler !== 'string' || !registry.get(r.handler))) throw new Error(`Resposta não registrada: ${r.handler}`);
    if (r.tool && (!record(r.tool) || Object.keys(r.tool).some(key => !['name', 'arguments', 'response', 'error'].includes(key)) || typeof r.tool.name !== 'string' || !/^[\w.-]{1,100}$/.test(r.tool.name) || r.tool.arguments !== undefined && !record(r.tool.arguments) || r.tool.response !== undefined && typeof r.tool.response !== 'string' || r.tool.error !== undefined && typeof r.tool.error !== 'string')) throw new Error('Tool inválida.');
    if (r.slots !== undefined && (!Array.isArray(r.slots) || r.slots.length > 10)) throw new Error('Campos inválidos.');
    for (const slot of r.slots || []) {
      if (!record(slot) || !safeKey(slot.name || '') || !['text', 'number'].includes(slot.type) || typeof slot.prompt !== 'string') throw new Error('Campo requer nome, tipo text/number e pergunta.');
    }
    if (r.set && (!record(r.set) || Object.keys(r.set).some(k => !safeKey(k)))) throw new Error('Fatos inválidos.');
  }
  for (const key of ['topics', 'synonyms', 'corrections', 'knowledge']) if (d[key] !== undefined && !record(d[key])) throw new Error(`${key} deve ser um objeto.`);
  if (d.entities !== undefined && (!record(d.entities) || Object.keys(d.entities).some(key => !['thing', 'title', 'name', 'place', 'person'].includes(key)))) throw new Error('Entidades inválidas.');
  for (const words of [...Object.values(d.topics || {}), ...Object.values(d.entities || {})]) if (!Array.isArray(words) || words.some(x => typeof x !== 'string')) throw new Error('Tópicos inválidos.');
  for (const word of Object.values({ ...d.synonyms, ...d.corrections })) if (typeof word !== 'string') throw new Error('Sinônimo inválido.');
  for (const fact of Object.values(d.knowledge || {})) if (typeof fact !== 'string') throw new Error('Conhecimento deve conter textos.');
  for (const r of d.rules) if (r.knowledge && !Object.hasOwn(d.knowledge || {}, r.knowledge)) throw new Error('Conhecimento inexistente.');
  if (d.fallback !== undefined && typeof d.fallback !== 'string') throw new Error('Fallback inválido.');
  if (d.extensions !== undefined) {
    if (!record(d.extensions)) throw new Error('extensions deve mapear IDs instalados para objetos de configuração.');
    for (const [id, config] of Object.entries(d.extensions)) {
      if (!registry.getExtension?.(id)) throw new Error(`Extensão não instalada: ${id}`);
      if (!record(config)) throw new Error(`Configuração inválida para ${id}.`);
    }
  }
  return d;
}
