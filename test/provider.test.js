import test from 'node:test';
import assert from 'node:assert/strict';
import { openAiModels, openAiChatCompletions } from '../index.js';
import { validateDefinition } from '../lib/definition.js';

const registry = { get: () => null };

test('aceita até 10 mil regras e rejeita definições acima desse limite', () => {
  const rule = index => ({ id: `rule-${index}`, when: { equals: `input-${index}` }, response: `output-${index}` });
  const definition = { id: 'large-bot', name: 'Large Bot', rules: Array.from({ length: 10000 }, (_, index) => rule(index)) };
  assert.equal(validateDefinition(definition, registry).rules.length, 10000);
  assert.throws(
    () => validateDefinition({ ...definition, rules: [...definition.rules, rule(10000)] }, registry),
    /10\.000 regras/,
  );
});

test('publica cada definição como modelo OpenAI-compatible', () => {
  const result = openAiModels();
  assert.equal(result.object, 'list');
  assert.ok(result.data.some(model => model.id === 'elisa' && model.owned_by === 'both'));
});

test('responde pelo modelo publicado sem streaming', async () => {
  const result = await openAiChatCompletions({ body: {
    model: 'elisa', messages: [{ role: 'user', content: 'oi' }], tools: [],
  } });
  assert.equal(result.object, 'chat.completion');
  assert.equal(result.model, 'elisa');
  assert.equal(result.choices[0].message.role, 'assistant');
  assert.equal(typeof result.choices[0].message.content, 'string');
});

test('rejeita modelo inexistente e oferece streaming SSE para o Shell', async () => {
  assert.equal((await openAiChatCompletions({ body: { model: 'inexistente', messages: [{ role: 'user', content: 'oi' }] } })).status, 404);
  const response = await openAiChatCompletions({ body: { model: 'elisa', messages: [{ role: 'user', content: 'oi' }], stream: true } });
  assert.equal(response.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  const body = await response.text();
  assert.match(body, /chat\.completion\.chunk/);
  assert.match(body, /data: \[DONE\]/);

  const headers = new Map();
  let streamedBody = '';
  const res = {
    setHeader(name, value) { headers.set(name.toLowerCase(), value); },
    end(value) { streamedBody = value; },
  };
  const result = await openAiChatCompletions({ body: { model: 'elisa', messages: [{ role: 'user', content: 'oi' }], stream: true } }, res);
  assert.equal(result, undefined);
  assert.equal(res.statusCode, 200);
  assert.equal(headers.get('content-type'), 'text/event-stream; charset=utf-8');
  assert.match(streamedBody, /chat\.completion\.chunk/);
  assert.match(streamedBody, /data: \[DONE\]/);
});
