import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ModuleRuntime, loadModules } from '../lib/runtime.js';
import { BotEngine } from '../lib/engine.js';
import { registry, listDefinitions, chat } from '../index.js';
import { elisaDefinition } from '../lib/elisa.js';
import { createMemory, rememberFact } from '../lib/memory.js';
import { understand } from '../lib/understanding.js';

test('ciclo original: ordem, observação compartilhada, cópia vencedora e after de todos', async () => {
  const events = [];
  const bot = new ModuleRuntime([
    { name: 'b', PRIORITY: 1, observe: (_text, m) => { events.push('observe b'); m.observed = true; }, respond: (_text, m) => { events.push('respond b'); assert.equal(m.observed, true); assert.equal(m.loser, undefined); m.winner = true; return 'B'; }, after: (_text, reply, m) => { events.push('after b'); assert.equal(reply, 'B'); assert.equal(m.winner, true); m.afterB = true; } },
    { name: 'a', PRIORITY: 2, observe: () => events.push('observe a'), respond: (_text, m) => { events.push('respond a'); m.loser = true; return 'A'; }, after: () => events.push('after a') },
    { name: 'arbiter', choose: (_text, _memory, candidates) => candidates[1] },
  ]);
  const original = { turns: [] }, result = await bot.turn('oi', original);
  assert.deepEqual(events, ['observe a', 'observe b', 'respond a', 'respond b', 'after a', 'after b']);
  assert.equal(result.reply, 'B'); assert.equal(result.memory.loser, undefined); assert.equal(result.memory.afterB, true);
  assert.deepEqual(result.memory.turns, [{ user: 'oi', bot: 'B', module: 'b' }]);
  assert.deepEqual(original, { turns: [] });
});

test('árbitro ausente, inválido ou quebrado retorna primeiro candidato por prioridade e nome', async () => {
  for (const choose of [undefined, () => true, () => -1, () => 4, () => ({}), () => { throw new Error('falhou'); }]) {
    const bot = new ModuleRuntime([{ name: 'z', PRIORITY: 1, respond: () => 'Z' }, { name: 'a', PRIORITY: 1, respond: () => 'A' }], { choose });
    assert.equal((await bot.turn('oi')).reply, 'A');
  }
});

test('falhas dos hooks são isoladas, silêncio passa, histórico pertence ao runtime', async () => {
  const bot = new ModuleRuntime([
    { name: 'broken', PRIORITY: 10, observe: () => { throw new Error('observe'); }, respond: () => { throw new Error('respond'); }, after: () => { throw new Error('after'); } },
    { name: 'silent', respond: () => '  ' },
    { name: 'ok', respond: (_t, m) => { m.turns.push({ fake: true }); return 'ok'; }, after: (_t, _r, m) => m.turns.push({ fake: true }) },
  ]);
  const result = await bot.turn('oi');
  assert.equal(result.reply, 'ok'); assert.equal(result.errors.length, 3); assert.equal(result.memory.turns.length, 1);
  assert.equal((await new ModuleRuntime([], { fallback: 'vazio' }).turn('oi')).reply, 'vazio');
});

test('prioridade inválida usa zero, aceita escolha por índice e hook de resposta indivisível', async () => {
  const bot = new ModuleRuntime([
    { name: 'invalid', PRIORITY: true, respond: () => 'zero' },
    { name: 'valid', PRIORITY: 2, respond: () => 'dois', TAKES_AS_IT_COMES: () => true },
  ], { choose: () => 1 });
  const result = await bot.turn('oi');
  assert.equal(result.reply, 'zero'); assert.equal(result.candidates[0].takesAsItComes, true);
});

test('carregamento de módulos locais ignora arquivo quebrado e relata falha', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'both-modules-'));
  try {
    await writeFile(join(dir, 'ok.mjs'), "export const PRIORITY = 3; export function respond() { return 'ok'; }");
    await writeFile(join(dir, 'broken.mjs'), 'this is invalid JS');
    const loaded = await loadModules(dir);
    assert.equal(loaded.errors.length, 1); assert.equal((await new ModuleRuntime(loaded.modules).turn('oi')).reply, 'ok');
  } finally { await rm(dir, { recursive: true }); }
});

test('leitura comum corrige abreviações e extrai cláusulas, unidades, negação e referência', () => {
  const reading = understand('vc pode estudar isso? Não tenho 20 minutos.', elisaDefinition, { topic: 'projetos' });
  assert.match(reading.clean, /^voce/); assert.equal(reading.negated, true); assert.equal(reading.clauses.length, 2);
  assert.deepEqual(reading.numbers, [{ value: 20, unit: 'minutos' }]); assert.equal(reading.references[0].subject, 'projetos');
  assert.equal(understand('oal', elisaDefinition, {}).intent, 'greeting');
});

test('memória distingue pessoa, proveniência e fatos, sem atribuir terceiro ao usuário', () => {
  const memory = createMemory();
  rememberFact(memory, 'name', 'Ana', 'me chamo Ana'); rememberFact(memory, 'name', 'Bia', 'minha irmã Bia', 'irmã');
  assert.equal(memory.user.name, 'Ana'); assert.equal(memory.others[0].name, 'Bia'); assert.equal(memory.facts_log[1].who, 'irmã');
});

test('Elisa conversa, recorda depois do histórico curto e mantém projeto após agradecimento', async () => {
  const bot = new BotEngine(elisaDefinition, registry);
  let memory;
  const say = async text => { const result = await bot.respond(text, memory); memory = result.memory; assert.equal(result.trace.errors.length, 0); return result; };
  assert.match((await say('Olá')).message.content, /Elisa/);
  await say('Me chamo Ana');
  assert.equal(memory.user.name, 'Ana'); assert.equal(memory.facts_log[0].value, 'Ana');
  await say('Quero criar um projeto'); await say('obrigado');
  assert.match((await say('por onde começo?')).message.content, /primeiro passo.*criar um projeto/i);
  await say('gosto de música');
  assert.match((await say('do que eu gosto?')).message.content, /música/);
  memory.history = [];
  assert.match((await say('Olá')).message.content, /Ana/);
  assert.equal(memory.turns.length, 8);
});

test('catálogo e rota disponibilizam Elisa junto da base sem sobrescrever definição', async () => {
  assert.ok(listDefinitions().definitions.some(d => d.id === 'elisa'));
  const response = await chat({ body: { botId: 'elisa', text: 'Olá' } });
  assert.match(response.message.content, /Elisa/);
});

test('hooks instalados funcionam no motor de regras e after lê fatos vencedores', async () => {
  const bot = new BotEngine({ id: 'test', name: 'Teste', rules: [{ id: 'rule', response: 'ok', set: { chosen: true } }] }, registry, { modules: [
    { name: 'observer', observe: (_t, m) => m.custom = { value: 1 }, after: (_t, _r, m) => { assert.equal(m.facts.chosen, true); m.custom.after = true; } },
  ] });
  const result = await bot.respond('oi');
  assert.deepEqual(result.memory.custom, { value: 1, after: true }); assert.equal(result.trace.errors.length, 0);
});
