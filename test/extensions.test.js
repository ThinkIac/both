import test from 'node:test';
import assert from 'node:assert/strict';
import { BotEngine, ResponseRegistry, listDefinitions, registry, respondToTranscript } from '../index.js';

const definition = { id: 'custom', name: 'Custom', rules: [], fallback: 'Não sei.' };
const tool = name => ({ type: 'function', function: { name } });
const proposal = name => ({ tool: { name, arguments: { id: 42 } } });
const user = content => ({ role: 'user', content });
const outcome = (call, value) => ({ role: 'tool', content: JSON.stringify(value), tool_call_id: call.id });

test('Studio lista manifestos e o motor ativa o exemplo somente no bot configurado', async () => {
  const catalog = listDefinitions();
  assert.ok(catalog.extensions.some(entry => entry.id === 'arithmetic.percentage'));
  const question = 'Quanto é 15% de 240?';
  assert.equal((await new BotEngine(definition, registry).respond(question)).message.content, 'Não sei.');
  const engine = new BotEngine({ ...definition, extensions: { 'arithmetic.percentage': {} } }, registry);
  assert.equal((await engine.respond(question)).message.content, 'O resultado é 36.');
  assert.throws(() => new BotEngine({ ...definition, extensions: { missing: {} } }, registry), /não instalada/);
});

test('observadores e fontes disponibilizam dados declarados e configuração por bot', async () => {
  const registry = new ResponseRegistry();
  registry.registerObserver({ id: 'observer' }, ({ config, memory }) => {
    assert.equal(memory, undefined);
    return { subject: config.subject };
  });
  registry.registerKnowledgeSource({ id: 'knowledge', data: ['facts'], priority: -1 }, ({ facts }) => ({
    greeting: `Olá, ${facts.subject}`,
  }));
  registry.registerResponse({ id: 'reply', data: ['knowledge'] }, ({ knowledge, facts }) => {
    assert.equal(facts, undefined);
    return knowledge.greeting;
  });
  const engine = new BotEngine({ ...definition, extensions: { observer: { subject: 'Elisa' }, knowledge: {}, reply: {} } }, registry);
  const result = await engine.respond('ola');
  assert.equal(result.message.content, 'Olá, Elisa');
  assert.equal(result.memory.facts.subject, 'Elisa');
});

test('Tool exige manifesto e catálogo e somente o resultado correspondente pode encadear propostas', async () => {
  const registry = new ResponseRegistry();
  registry.registerToolHandler({ id: 'denied', tools: ['orders.get'], priority: 500 }, () => proposal('orders.delete'));
  registry.registerToolHandler({ id: 'lookup', tools: ['orders.get'], priority: 100 },
    ({ input }) => input.normalized === 'pedido' ? proposal('orders.get') : null);
  registry.registerToolResultHandler({ id: 'tracking', tool: 'orders.get', tools: ['tracking.get'], priority: 100 },
    ({ toolResult }) => toolResult.result.shipped ? proposal('tracking.get') : 'Ainda não enviado.');
  registry.registerToolResultHandler({ id: 'final', tool: 'tracking.get', priority: 100 },
    ({ toolResult }) => ({ text: `Status: ${toolResult.result.status}`, facts: { status: toolResult.result.status } }));
  registry.registerResponse({ id: 'recall', data: ['facts'], priority: 100 },
    ({ input, facts }) => input.normalized === 'status' ? facts.status : null);
  const extensions = { denied: {}, lookup: {}, tracking: {}, final: {}, recall: {} };
  const engine = new BotEngine({ ...definition, extensions }, registry);
  const question = user('pedido');
  const denied = await engine.respond(question.content, undefined, { tools: [tool('orders.delete')] });
  assert.equal(denied.message.tool_calls, undefined);
  assert.ok(denied.trace.errors.some(error => /fora do manifesto/.test(error.error)));
  assert.ok(denied.trace.errors.some(error => /não oferecida/.test(error.error)));

  const tools = ['orders.get', 'orders.delete', 'tracking.get'].map(tool);
  const first = await respondToTranscript(engine, [question], tools);
  const [lookup] = first.message.tool_calls;
  assert.equal(lookup.function.name, 'orders.get');
  const history = [question, first.message, outcome(lookup, { shipped: true })];
  await assert.rejects(respondToTranscript(engine, [...history.slice(0, -1), { ...history.at(-1), tool_call_id: 'wrong' }], tools), /sem chamada correspondente/);
  const second = await respondToTranscript(engine, history, tools);
  const [tracking] = second.message.tool_calls;
  assert.equal(tracking.function.name, 'tracking.get');
  const completed = [...history, second.message, outcome(tracking, { status: 'Entregue' })];
  const result = await respondToTranscript(engine, completed, tools);
  assert.equal(result.message.content, 'Status: Entregue');
  assert.equal(result.memory.turns.length, 1);
  assert.equal(result.memory.turns[0].bot, 'Status: Entregue');
  assert.equal((await respondToTranscript(engine, [...completed, result.message, user('status')], tools)).message.content, 'Entregue');
});
