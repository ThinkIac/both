import test from 'node:test';
import assert from 'node:assert/strict';
import { createTrainingService } from '../lib/training.js';

const registry = { get: () => null };
const definition = { id: 'saudacao', name: 'Saudação', rules: [{ id: 'ola', when: { equals: 'ola' }, response: 'Olá, posso ajudar.' }], fallback: 'Não entendi.' };

test('treinamento pede testes estruturados antes de gerar a definição', async () => {
  const calls = [];
  const service = createTrainingService({ registry, callModel: async payload => {
    calls.push(payload);
    return calls.length === 1
      ? { text: JSON.stringify({ tests: [{ input: 'ola', expect: { includes: 'Olá' } }] }), model: 'modelo-usado' }
      : { text: JSON.stringify({ definition }) };
  } });
  const result = await service.generate({ goal: 'Cumprimente quem disser oi.', model: 'modelo-escolhido' });
  assert.equal(calls.length, 2);
  assert.match(calls[0].system, /testes/i);
  assert.equal(calls[0].model, 'modelo-escolhido');
  assert.match(calls[1].prompt, /"tests"/);
  assert.equal(result.tests[0].passed, true);
  assert.equal(result.model, 'modelo-usado');
  assert.deepEqual(result.definition, definition);
});

test('treinamento rejeita testes ou definição fora do contrato', async () => {
  const service = createTrainingService({ registry, callModel: async () => ({ text: '{"tests":[{"input":"oi","expect":{"includes":""}}]}' }) });
  await assert.rejects(() => service.generate({ goal: 'x' }), /Teste 1 inválido/);
});
