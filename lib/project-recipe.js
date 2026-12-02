import { compileRecipe } from './recipes.js';
import { createRecipeLab } from './recipe-lab.js';

const validEvent = event => typeof event?.id === 'string' && event.id.length > 0 &&
  event.id.length <= 128 && ['blocked', 'resolved', 'progress'].includes(event.kind) &&
  Number.isSafeInteger(event.priority);

const types = {
  events: value => Array.isArray(value) && value.length <= 256 && value.every(validEvent),
  blockers: value => Array.isArray(value) && value.every(item =>
    typeof item?.id === 'string' && Number.isSafeInteger(item.priority)),
  text: value => typeof value === 'string',
};
const components = {
  blockers: {
    input: { events: 'events' }, output: 'blockers',
    run({ events }) {
      const active = new Map();
      for (const { id, kind, priority } of events) {
        if (kind === 'blocked') active.set(id, { id, priority });
        if (kind === 'resolved') active.delete(id);
      }
      return [...active.values()].sort((a, b) => b.priority - a.priority);
    },
  },
  summarize: {
    input: { blockers: 'blockers' }, output: 'text',
    run: ({ blockers }) => blockers.length ? `Bloqueios ativos: ${blockers.map(item => item.id).join(', ')}.`
      : 'Nenhum bloqueio ativo nos eventos recebidos.',
  },
};

const recipe = {
  id: 'project-blockers', version: 1, input: { events: 'events' },
  steps: [
    { id: 'active', use: 'blockers', from: { events: 'events' } },
    { id: 'summary', use: 'summarize', from: { blockers: 'active' } },
  ],
  outputs: { blockers: 'active', summary: 'summary' },
};
export const projectRecipes = createRecipeLab({
  recipe,
  components: Object.fromEntries(Object.entries(components).map(([id, { input, output }]) => [id, { input, output }])),
  input: { events: [
    { id: 'revisao', kind: 'blocked', priority: 2 },
    { id: 'publicacao', kind: 'blocked', priority: 8 },
    { id: 'layout', kind: 'progress', priority: 1 },
  ] },
}, draft => compileRecipe(draft, { types, components }));
