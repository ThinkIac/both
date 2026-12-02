import { test } from 'node:test';
import assert from 'node:assert/strict';
import { respondGrace, NO_MODEL } from '../lib/grace.js';
import { graceShellContext } from '../../shell/grace.js';

test('Grace reconhece assuntos curtos e variações sem confundir pedidos complexos', async () => {
  const contexts = [graceShellContext()];
  for (const text of ['Lógos', 'E Lógos?', 'me fale sobre o logos', 'o que significa Lógos?']) {
    const messages = [{ role: 'user', content: 'O que é ThinkIac?' }, { role: 'assistant', content: 'ThinkIac é um ambiente.' }, { role: 'user', content: text }];
    assert.match((await respondGrace(messages, contexts)).content, /runtime/);
  }
  for (const text of ['Como conserto Lógos?', 'Qual a diferença entre ThinkIac e Lógos?']) {
    assert.equal((await respondGrace([{ role: 'user', content: text }], contexts)).content, NO_MODEL);
  }
  const ambiguous = { botId: 'grace', entries: [{ topics: ['logos'], answer: 'Outra definição' }] };
  assert.equal((await respondGrace([{ role: 'user', content: 'Lógos' }], [...contexts, ambiguous])).content, NO_MODEL);
});
import { openAiChatCompletions, openAiModels } from '../index.js';

const ask = text => [{ role: 'user', content: text }];
test('Grace responde conhecimento declarado sem chamar modelo e não trata qualquer menção como resposta', async () => {
  const options = { callModel: () => { throw Error('não deve chamar'); } };
  assert.match((await respondGrace(ask('O que é Lógos?'), [graceShellContext()], options)).content, /runtime/);
  assert.equal((await respondGrace(ask('Como conserto um erro do Lógos?'), [graceShellContext()], options)).content, NO_MODEL);
});
test('contribuições adicionais e fallback explícito, evitando recursão', async () => {
  const context = { botId: 'grace', entries: [{ questions: ['o que é teste'], answer: 'Uma contribuição.' }], source: 'pacote' };
  assert.match((await respondGrace(ask('O que é teste?'), [context])).content, /Uma contribuição/);
  let called = 0;
  const callModel = async payload => { called++; assert.equal(payload.model, 'modelo@externo'); return { success: true, text: 'Resposta externa' }; };
  const accesses = [{ id: 'grace@both', provider: 'both' }, { id: 'modelo@externo', provider: 'externo' }];
  assert.match((await respondGrace(ask('outra pergunta'), [], { defaultModel: 'grace@both', accesses, callModel })).content, /Selecione um modelo externo/);
  assert.equal(called, 0);
  assert.match((await respondGrace(ask('outra pergunta'), [], { defaultModel: 'modelo@externo', accesses, callModel })).content, /Resposta externa/);
  assert.equal(called, 1);
  assert.match((await respondGrace(ask('outra pergunta'), [], { defaultModel: 'modelo@externo', accesses, callModel: async () => ({ success: false }) })).content, /Não consegui consultar/);
});
test('modelo Grace é publicado e responde pelo endpoint compatível', async () => {
  assert.ok(openAiModels().data.some(item => item.id === 'grace'));
  const result = await openAiChatCompletions({ body: { model: 'grace', messages: ask('O que é um recurso?') } });
  assert.match(result.choices[0].message.content, /contribuição declarada/);
});

test('Studio lista Grace e conversa pelo catálogo mesmo sem bootstrap de recursos', async () => {
  const { listDefinitions, chat, resetConversation } = await import('../index.js');
  const bots = listDefinitions().structuredBots.filter(bot => bot.id === 'grace');
  assert.equal(bots.length, 1);
  assert.equal(bots[0].package, 'shell');
  const answer = await chat({ body: { botId: 'structured:grace', text: 'O que é Lógos?' } });
  assert.match(answer.message.content, /runtime/);
  assert.ok(answer.conversationId);
  resetConversation({ body: { conversationId: answer.conversationId } });
});
