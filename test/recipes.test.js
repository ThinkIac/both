import test from 'node:test';
import assert from 'node:assert/strict';
import { compileRecipe } from '../lib/recipes.js';

const types = { number: Number.isFinite, text: value => typeof value === 'string' };
const components = {
  double: { input: { value: 'number' }, output: 'number', run: ({ value }) => value * 2 },
  label: { input: { value: 'number' }, output: 'text', run: ({ value }) => String(value) },
  skip: { input: {}, output: 'number', run: () => undefined },
};
const recipe = {
  id: 'example', version: 1, input: { raw: 'number' },
  steps: [
    { id: 'derived', use: 'double', from: { value: 'raw' } },
    { id: 'text', use: 'label', from: { value: 'derived' } },
  ],
  outputs: { amount: 'derived', comment: 'text' },
};
const compile = (draft = recipe, catalog = components) => compileRecipe(draft, { types, components: catalog });

test('composes typed data and runs only the dependencies of requested outputs', () => {
  const run = compile();
  const result = run({ raw: 3 }, ['amount']);
  assert.deepEqual(result.outputs, { amount: 6 });
  assert.deepEqual(result.trace.map(step => step.id), ['derived']);
  assert.deepEqual(run({ raw: 3 }), run({ raw: 3 }));
  assert.deepEqual(run({ raw: 3 }).outputs, { amount: 6, comment: '6' });
});

test('rejects incompatible, unresolved and unknown references before execution', () => {
  for (const step of [
    { id: 'text', use: 'missing', from: {} },
    { id: 'text', use: 'label', from: { value: 'text' } },
    { id: 'text', use: 'label', from: { value: 'raw', extra: 'raw' } },
  ]) assert.throws(() => compile({ ...recipe, steps: [step] }));
  assert.throws(() => compile({ ...recipe, input: { raw: 'text' } }), /number/);
  assert.throws(() => compile()({ raw: '3' }), /raw/);
  assert.throws(() => compile()({ raw: 3 }, ['other']), /other/);
});

test('records omission, skips dependent stages and still returns independent outputs', () => {
  const run = compile({
    ...recipe,
    steps: [{ id: 'derived', use: 'skip', from: {} }, recipe.steps[1]],
    outputs: { ...recipe.outputs, original: 'raw' },
  });
  const result = run({ raw: 4 });
  assert.deepEqual(result.outputs, { original: 4 });
  assert.deepEqual(result.trace.map(step => step.status), ['omitted', 'skipped']);
});

test('rejects invalid component results and snapshots recipe wiring', () => {
  const draft = structuredClone(recipe);
  const run = compile(draft);
  draft.steps[0].from.value = 'text';
  assert.equal(run({ raw: 2 }).outputs.amount, 4);
  assert.throws(() => compile(recipe, {
    ...components, double: { ...components.double, run: () => 'wrong' },
  })({ raw: 2 }), /derived/);
});

test('Studio runs an edited project recipe on structured events', async () => {
  const { listRecipes, runRecipe } = await import('../index.js');
  const { recipe, input } = listRecipes();
  input.events.push({ id: 'revisao', kind: 'resolved', priority: 0 });
  input.events.push({ id: 'dados', kind: 'blocked', priority: 8 });
  recipe.version = 2;
  recipe.outputs = { pendencias: 'active' };
  const result = runRecipe({ body: { recipe, input, outputs: ['pendencias'] } });
  assert.deepEqual(result.recipe, { id: 'project-blockers', version: 2 });
  assert.deepEqual(result.outputs.pendencias, [
    { id: 'publicacao', priority: 8 }, { id: 'dados', priority: 8 },
  ]);
  assert.deepEqual(result.trace.map(step => step.use), ['blockers']);
  assert.equal(listRecipes().recipe.version, 1);
  assert.equal(runRecipe({ body: { recipe: null, input } }).status, 400);
  assert.equal(runRecipe({ body: { input: { events: [{}] } } }).status, 400);
});
