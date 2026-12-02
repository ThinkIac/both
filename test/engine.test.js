import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ResponseRegistry } from '../lib/registry.js';
import { BotEngine } from '../lib/engine.js';
import { createMemory } from '../lib/memory.js';
import { arbitrate } from '../lib/arbiter.js';
import { DefinitionStore } from '../lib/store.js';
import { validateDefinition } from '../lib/definition.js';
import { defaultDefinition } from '../lib/default.js';
import * as responses from '../responses.js';
const registry = new ResponseRegistry();
registry.registerModule(responses, readFileSync(new URL('../responses.js', import.meta.url), 'utf8'));
const engine = () => new BotEngine(defaultDefinition, registry);
const definition = rules => ({ id: 'test', name: 'Teste', rules });

test('normaliza acentos e sinônimos e mantém conversas isoladas', async () => {
  assert.equal((await engine().respond('Oi')).trace.selected, 'greeting');
  const first = await engine().respond('Me chamo Gabriel');
  assert.match((await engine().respond('Qual é meu nome?', first.memory)).message.content, /Gabriel/);
  assert.match((await engine().respond('Qual é meu nome?')).message.content, /ainda não/);
});
test('captura campo pendente na mensagem seguinte, valida número e preserva memória de entrada', async () => {
  const first = await engine().respond('Consultar meu pedido');
  const snapshot = structuredClone(first.memory);
  assert.equal(first.memory.pending.slot, 'orderId');
  const invalid = await engine().respond('abc', first.memory);
  assert.equal(invalid.memory.pending.slot, 'orderId');
  assert.equal((await engine().respond('9'.repeat(400), first.memory)).memory.pending.slot, 'orderId');
  const second = await engine().respond('123', first.memory);
  assert.match(second.message.content, /123/);
  assert.equal(second.memory.pending, null);
  assert.equal(second.memory.topic, 'pedidos');
  assert.deepEqual(first.memory, snapshot);
});
test('resposta registrada calcula sem eval e pode recusar uma proposta', async () => {
  assert.equal((await engine().respond('12 + 8')).message.content, 'O resultado é 20.');
  assert.equal((await engine().respond('teste + teste')).trace.selected, 'fallback');
});
test('condições compostas e conhecimento usam contexto compartilhado', async () => {
  const bot = new BotEngine({ ...definition([{ id: 'fact', when: { all: [{ includes: ['como'] }, { not: { equals: 'como nao' } }] }, knowledge: 'info' }]), knowledge: { info: 'Olá {{facts.name}}' } }, registry);
  const memory = createMemory(); memory.facts.name = 'Ana';
  assert.equal((await bot.respond('como', memory)).message.content, 'Olá Ana');
  assert.equal((await bot.respond('como nao', memory)).trace.selected, 'fallback');
});
test('especialista supera generalista e faixa de segurança prevalece', () => {
  const candidates = [{ id: 'general', priority: 1000, text: 'geral' }, { id: 'expert', priority: 10, answers: ['food'], text: 'específico' }];
  assert.equal(arbitrate(candidates, { topics: ['food'] }, createMemory()).winner.id, 'expert');
  assert.equal(arbitrate([...candidates, { id: 'safety', priority: 9000, text: 'segurança' }], { topics: ['food'] }, createMemory()).winner.id, 'safety');
});
test('evita repetição com alternativa real e permite repetir a mesma pergunta', () => {
  const memory = createMemory(); memory.history = [{ role: 'user', content: 'primeiro' }, { role: 'assistant', content: 'igual' }];
  const candidates = [{ id: 'a', priority: 100, text: 'igual' }, { id: 'b', priority: 1, text: 'novo' }];
  assert.equal(arbitrate(candidates, { topics: [], normalized: 'segundo' }, memory).winner.id, 'b');
  assert.equal(arbitrate(candidates, { topics: [], normalized: 'primeiro' }, memory).winner.id, 'a');
});
test('efeitos de proposta perdedora não entram na memória', async () => {
  const bot = new BotEngine(definition([{ id: 'loser', priority: 1, response: 'perde', set: { secret: 'no' } }, { id: 'winner', priority: 2, response: 'vence', set: { chosen: true } }]), registry);
  const result = await bot.respond('teste');
  assert.deepEqual(result.memory.facts, { chosen: true });
});
test('falha de handler não interrompe os demais módulos nem vaza mutação', async () => {
  const local = new ResponseRegistry();
  local.registerResponse('broken', ({ memory }) => { memory.facts.changed = true; throw new Error('falha controlada'); });
  const bot = new BotEngine(definition([{ id: 'bad', handler: 'broken' }, { id: 'good', response: 'ok' }]), local);
  const result = await bot.respond('teste');
  assert.equal(result.message.content, 'ok'); assert.deepEqual(result.memory.facts, {});
  assert.match(result.trace.errors[0].error, /controlada/);
});
test('tool somente é proposta quando oferecida e não é executada pelo motor', async () => {
  const bot = new BotEngine(definition([{ id: 'lookup', tool: { name: 'orders.get', arguments: { id: '{{facts.orderId}}', limit: 1 } }, slots: [{ name: 'orderId', type: 'number', prompt: 'Número?' }] }]), registry);
  const first = await bot.respond('pedido');
  const result = await bot.respond('123', first.memory, { tools: [{ type: 'function', function: { name: 'orders.get' } }] });
  assert.equal(result.message.content, null);
  assert.deepEqual(JSON.parse(result.message.tool_calls[0].function.arguments), { id: '123', limit: 1 });
  assert.equal((await bot.respond('123', first.memory)).trace.selected, 'fallback');
});
test('valida regras e rejeita handlers ausentes e condições desconhecidas', () => {
  assert.throws(() => new BotEngine(definition([{ id: 'a', handler: 'missing' }]), registry), /registrada/);
  assert.throws(() => new BotEngine(definition([{ id: 'a', when: { regex: '(a+)+' }, response: 'x' }]), registry), /desconhecido/);
  assert.throws(() => new BotEngine(definition([{ id: 'a', response: 'x' }, { id: 'a', response: 'y' }]), registry), /únicos/);
});
test('aceita definições maiores que 100 KB sem ignorar a validação estrutural', () => {
  const large = definition([{ id: 'large', response: 'x'.repeat(120_000) }]);
  assert.equal(validateDefinition(large, registry).rules[0].response.length, 120_000);
  assert.throws(() => validateDefinition({ ...large, extra: true }, registry), /desconhecido/);
});
test('registro por anotação recusa duplicação sem instalar parcialmente', () => {
  const local = new ResponseRegistry();
  assert.deepEqual(local.registerModule({ sample: () => 'ok' }, '/** @register_response custom.sample */\nexport function sample() {}'), ['custom.sample']);
  assert.throws(() => local.registerResponse('custom.sample', () => 'x'), /duplicada/);
});
test('persistência sobrevive à reabertura e impede sobrescrever revisão mais nova', () => {
  const dir = mkdtempSync(join(tmpdir(), 'both-test-'));
  try {
    const file = join(dir, 'definitions.json');
    const store = new DefinitionStore(file, defaultDefinition, d => validateDefinition(d, registry));
    const result = store.save({ ...defaultDefinition, name: 'Editado' }, 0);
    assert.equal(result.revision, 1);
    assert.equal(new DefinitionStore(file).read().definitions[0].name, 'Editado');
    assert.throws(() => store.save(defaultDefinition, 0), /catálogo mudou/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('rotas do chat mantêm estado no servidor e reset expira a conversa', async () => {
  const { chat, resetConversation } = await import('../index.js');
  const first = await chat({ body: { botId: 'thinkiac-base', text: 'Me chamo Ana' } });
  const second = await chat({ body: { botId: 'thinkiac-base', conversationId: first.conversationId, text: 'Qual meu nome?' } });
  assert.match(second.message.content, /Ana/);
  assert.equal(resetConversation({ body: { conversationId: first.conversationId } }).success, true);
  assert.match((await chat({ body: { botId: 'thinkiac-base', conversationId: first.conversationId, text: 'oi' } })).error, /expirada/);
});
test('rotas rejeitam mensagens inválidas antes de criar conversas', async () => {
  const { chat } = await import('../index.js');
  assert.equal((await chat({ body: { botId: 'thinkiac-base', text: '' } })).status, 400);
  assert.equal((await chat({ body: { botId: 'thinkiac-base', text: 'a'.repeat(8001) } })).status, 400);
});
