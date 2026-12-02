// Respostas são código confiável instalado, nunca JavaScript enviado pelo editor.
export class ResponseRegistry {
  #handlers = new Map();
  #extensions = new Map();
  registerExtension(kind, manifest, handler) {
    const { id, description = '', data = [], tools = [], tool, priority = 0 } = manifest;
    const validNames = values => Array.isArray(values) && values.every(value => typeof value === 'string' && /^[\w.-]{1,100}$/.test(value));
    if (!['response', 'observer', 'knowledge', 'tool', 'toolResult'].includes(kind) ||
        typeof id !== 'string' || !/^[a-z][a-z0-9_.-]{0,79}$/i.test(id) || typeof handler !== 'function' ||
        typeof description !== 'string' || !Number.isFinite(priority) || Math.abs(priority) > 10000 ||
        !validNames(data) || data.some(value => !['facts', 'memory', 'knowledge'].includes(value)) ||
        !validNames(tools) || (tools.length && !['tool', 'toolResult'].includes(kind)) ||
        (kind === 'toolResult' ? !validNames([tool]) : tool !== undefined)) {
      throw new Error('Manifesto de extensão Both inválido.');
    }
    if (this.#extensions.has(id)) throw new Error(`Extensão duplicada: ${id}`);
    this.#extensions.set(id, { id, kind, description, data: [...data], tools: [...tools], tool, priority, handler });
    return () => this.#extensions.delete(id);
  }
  registerObserver(manifest, handler) { return this.registerExtension('observer', manifest, handler); }
  registerKnowledgeSource(manifest, handler) { return this.registerExtension('knowledge', manifest, handler); }
  registerToolHandler(manifest, handler) { return this.registerExtension('tool', manifest, handler); }
  registerToolResultHandler(manifest, handler) { return this.registerExtension('toolResult', manifest, handler); }
  getExtension(id) { return this.#extensions.get(id); }
  listExtensions() {
    return [...this.#extensions.values()].map(({ handler, ...manifest }) => structuredClone(manifest));
  }
  registerResponse(name, handler) {
    if (name && typeof name === 'object') return this.registerExtension('response', name, handler);
    if (!/^[a-z][a-z0-9_.-]{0,79}$/i.test(name) || typeof handler !== 'function') throw new Error('Registro de resposta inválido.');
    if (this.#handlers.has(name)) throw new Error(`Resposta duplicada: ${name}`);
    this.#handlers.set(name, handler);
    return () => this.#handlers.delete(name);
  }
  get(name) { return this.#handlers.get(name); }
  list() { return [...this.#handlers.keys()]; }
  // Fonte e exports devem pertencer ao mesmo módulo local, carregado pelo desenvolvedor.
  registerModule(exports, source) {
    const entries = [...source.matchAll(/\/\*\*[\s\S]*?@register_response\s+([\w.-]+)[\s\S]*?\*\/\s*export\s+(?:async\s+)?function\s+(\w+)\s*\(/g)];
    const names = new Set();
    for (const [, name, fn] of entries) {
      if (names.has(name) || this.#handlers.has(name) || typeof exports[fn] !== 'function') throw new Error(`Registro inválido ou duplicado: ${name}`);
      names.add(name);
    }
    for (const [, name, fn] of entries) this.registerResponse(name, exports[fn]);
    return [...names];
  }
}
