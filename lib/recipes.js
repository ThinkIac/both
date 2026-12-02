// Recipes are data. Only locally registered components execute code.
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validId = value => typeof value === 'string' && /^[a-z][a-z0-9_-]{0,63}$/i.test(value);
const recordEntries = (value, label) => {
  if (!isRecord(value)) throw new TypeError(`${label} deve ser um objeto.`);
  return Object.entries(value);
};

export function compileRecipe(recipe, { types, components }) {
  if (!validId(recipe?.id) || !Number.isSafeInteger(recipe.version) || recipe.version < 1 ||
      !Array.isArray(recipe.steps) || recipe.steps.length > 32) {
    throw new TypeError('Receita inválida: informe id, versão e até 32 etapas.');
  }

  const identity = { id: recipe.id, version: recipe.version };
  const sources = new Map();
  const validateType = type => {
    if (!validId(type) || !Object.hasOwn(types, type) || typeof types[type] !== 'function') {
      throw new TypeError(`Tipo desconhecido: ${type}.`);
    }
    return types[type];
  };
  const inputs = recordEntries(recipe.input, 'input').map(([id, type]) => {
    if (!validId(id)) throw new TypeError(`Entrada inválida: ${id}.`);
    sources.set(id, type);
    return [id, validateType(type)];
  });
  const steps = recipe.steps.map(step => {
    if (!validId(step?.id) || sources.has(step.id)) throw new TypeError('ID de etapa inválido ou repetido.');
    const { id, use } = step;
    if (!validId(use) || !Object.hasOwn(components, use)) throw new TypeError(`Componente desconhecido: ${use}.`);
    const { input, output, run } = components[use];
    const wiring = recordEntries(step.from, id);
    if (wiring.length !== Object.keys(input).length) throw new TypeError(`Portas incompatíveis em ${id}.`);
    for (const [port, reference] of wiring) {
      if (!Object.hasOwn(input, port) || !sources.has(reference) || sources.get(reference) !== input[port]) {
        throw new TypeError(`Porta ${id}.${port} exige ${input[port] ?? 'uma referência declarada'}.`);
      }
    }
    sources.set(id, output);
    return { id, use, wiring, check: validateType(output), run };
  });

  const outputs = new Map(recordEntries(recipe.outputs, 'outputs'));
  if (!outputs.size) throw new TypeError('Declare ao menos uma saída.');
  for (const [id, reference] of outputs) {
    if (!validId(id) || !sources.has(reference)) throw new TypeError(`Saída inválida: ${id}.`);
  }

  return function execute(input, requested = [...outputs.keys()]) {
    recordEntries(input, 'entrada');
    if (!Array.isArray(requested) || requested.length > outputs.size) throw new TypeError('Seleção de saídas inválida.');
    const selected = new Map();
    for (const id of requested) {
      if (!outputs.has(id)) throw new TypeError(`Saída desconhecida: ${id}.`);
      selected.set(id, outputs.get(id));
    }

    const needed = new Set(selected.values());
    for (const step of steps.toReversed()) {
      if (needed.has(step.id)) for (const [, reference] of step.wiring) needed.add(reference);
    }

    const values = new Map();
    for (const [id, check] of inputs) {
      if (!Object.hasOwn(input, id) || !check(input[id])) throw new TypeError(`Entrada inválida: ${id}.`);
      values.set(id, input[id]);
    }

    const trace = [];
    for (const { id, use, wiring, check, run } of steps) {
      if (!needed.has(id)) continue;
      const from = Object.fromEntries(wiring);
      if (wiring.some(([, reference]) => !values.has(reference))) {
        trace.push({ id, use, from, status: 'skipped' });
        continue;
      }

      const value = run(Object.fromEntries(wiring.map(([port, reference]) => [port, values.get(reference)])));
      if (value !== undefined) {
        if (!check(value)) throw new TypeError(`Resultado incompatível na etapa ${id}.`);
        values.set(id, value);
      }
      trace.push({ id, use, from, status: value === undefined ? 'omitted' : 'produced' });
    }

    return {
      recipe: { ...identity },
      outputs: Object.fromEntries([...selected].filter(([, ref]) => values.has(ref)).map(([id, ref]) => [id, values.get(ref)])),
      trace,
    };
  };
}
