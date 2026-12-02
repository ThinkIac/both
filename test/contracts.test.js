import test from 'node:test';
import assert from 'node:assert/strict';
import { ModuleRuntime } from '../lib/runtime.js';
import { arbitrate, topicLabels } from '../lib/arbiter.js';
import { understand } from '../lib/understanding.js';
import { createMemory } from '../lib/memory.js';
import { validateDefinition } from '../lib/definition.js';
import { negator, negated, nearly } from '../lib/composer.js';
const input = { normalized: 'cake', clean: 'cake', topics: ['food'], topic: 'food', tokens: ['cake'] };
const choose = (_text, state, candidates) => arbitrate(candidates, state.understood || input, state).winner;
const mod = (name, PRIORITY, extra = {}) => ({ name, PRIORITY, respond: () => name, ...extra });

test('whole-line declaration can claim from fallback; reply-dependent deferral selects fitting card', async () => {
  const modules = [mod('general', 5000), mod('whole', -1, { ANSWERS_INSTEAD: ['food'] }), mod('card', 0, { ANSWERS: ['food'] })];
  assert.equal((await new ModuleRuntime(modules, { choose }).turn('cake')).module, 'whole');
  modules[1].DEFERS_TO = (reply, text) => reply === 'card' && text === 'cake';
  assert.equal((await new ModuleRuntime(modules, { choose }).turn('cake')).module, 'card');
  modules.push(mod('emergency', 9000));
  assert.equal((await new ModuleRuntime(modules, { choose }).turn('cake')).module, 'emergency');
});
test('declaration exceptions are observable and do not lose proposals', async () => {
  const result = await new ModuleRuntime([mod('whole', 10, { ANSWERS_INSTEAD: ['food'], DEFERS_TO() { throw Error('broken'); }, CLAIMS_INSTEAD() { throw Error('claim'); } }), mod('other', 0)], { choose }).turn('cake');
  assert.equal(result.module, 'whole');
  assert.deepEqual(result.errors.map(e => e.phase), ['CLAIMS_INSTEAD', 'DEFERS_TO']);
  assert.doesNotThrow(() => structuredClone(result.candidates));
});
test('chat recall prevents topic card from answering a recap about the same topic', async () => {
  const result = await new ModuleRuntime([mod('recall', 7000, { ASKS_ABOUT_THE_CHAT: () => true }), mod('card', 0, { ANSWERS: ['food'] })], { choose }).turn('cake');
  assert.equal(result.module, 'recall');
});
test('topic records ignore turn metadata and accept scored mappings and phrases', () => {
  assert.deepEqual(topicLabels({ id: 'food', turn: 2, kind: 'question' }), ['food']);
  assert.deepEqual(topicLabels({ food: 2 }), ['food']);
  const candidates = [{ id: 'a', priority: 5000, text: 'general' }, { id: 'b', priority: 0, text: 'specific', answers: ['birthday cake'] }];
  assert.equal(arbitrate(candidates, { ...input, topics: [], topic: null, clean: 'birthday cake' }, {}).winner.id, 'b');
});
test('references prefer named thing over recipient and retain separate person and place', () => {
  const definition = { entities: { thing: ['bolo'], name: ['Ana'], place: ['Recife'] } };
  const memory = createMemory();
  memory.understood = understand('Faço bolo para Ana em Recife', definition, memory);
  const next = understand('Ela gosta disso la?', definition, memory);
  assert.equal(next.refs.it, 'bolo'); assert.equal(next.refs.she, 'Ana'); assert.equal(next.refs.there, 'Recife');
  assert.equal(next.followup, true);
  assert.equal(understand('isso?', definition, createMemory()).refs.it, null);
  assert.equal(understand('obrigado', definition, memory).followup, false);
});
test('boolean followup conditions roundtrip through definition validation', () => {
  assert.equal(validateDefinition({ id: 'test', name: 'Test', rules: [{ id: 'next', when: { followup: true }, response: 'Sim' }] }).rules[0].when.followup, true);
});
test('shared negation respects scope, apostrophe loss, intensifiers and near-results', () => {
  assert.equal(negator('pregnant'), false);
  assert.equal(negated('i can t be happy', 'happy'), true);
  assert.equal(negated('i cant believe i finished', 'finished', 5), false);
  assert.equal(negated('i dont think im happy', 'happy', 5), true);
  assert.equal(nearly('i almost won', 'won'), true);
  assert.equal(negated('not ok', 'not ok'), false);
});
test('higher priority counterclaim can displace whole-line take; safety cannot be displaced', async () => {
  const modules = [mod('take', 2000, { TAKES_AS_IT_COMES: () => true }), mod('expert', 3000, { CLAIMS_INSTEAD: () => true })];
  assert.equal((await new ModuleRuntime(modules, { choose }).turn('cake')).module, 'expert');
  modules.push(mod('safe', 9000));
  assert.equal((await new ModuleRuntime(modules, { choose }).turn('cake')).module, 'safe');
});
test('chatter take yields to declared specialist and fallback take yields to real proposal', async () => {
  const modules = [mod('chat', 100, { TAKES_AS_IT_COMES: () => true }), mod('expert', 0, { ANSWERS: ['food'] })];
  assert.equal((await new ModuleRuntime(modules, { choose }).turn('cake')).module, 'expert');
  modules[0].PRIORITY = -100;
  assert.equal((await new ModuleRuntime(modules, { choose }).turn('cake')).module, 'expert');
});
