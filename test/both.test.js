import test from 'node:test';
import assert from 'node:assert/strict';
import { chat, completeBoth, listDefinitions, openAiChatCompletions, openAiModels, resetConversation } from '../index.js';
import { respondBoth } from '../lib/both.js';
import { formatMessageForModel, normalizeMessageMetadata } from '../../agent/core/message_metadata.js';
import { consumer } from '../lib/bot-catalog.js';
import { graceBot, graceShellContext } from '../../shell/grace.js';
import { chessBot, garryReviewContext } from '../../chess/bot.js';

const ask = content => [{ role: 'user', content }];
const metadata = normalizeMessageMetadata({ timezone: "America/Sao_Paulo" });

test('Both aparece e responde no Studio e no endpoint do provedor', async () => {
  assert.ok(listDefinitions().structuredBots.some(bot => bot.id === 'both'));
  assert.ok(openAiModels().data.some(model => model.id === 'both'));
  const studio = await chat({ body: { botId: 'structured:both', text: 'O que é Lógos?' } });
  assert.match(studio.message.content, /\*\*Grace\*\*[\s\S]*runtime/);
  resetConversation({ body: { conversationId: studio.conversationId } });

  const bot = await consumer('bot').prepare([{ handler: () => chessBot }], { package: 'chess' });
  const context = await consumer('bot-context').prepare([{ handler: garryReviewContext }], { package: 'chess' });
  bot.commit();
  context.commit();
  try {
    const completion = await openAiChatCompletions({ body: {
      model: 'both', messages: ask('O que é Lógos e como o Garry analisa uma partida?'),
    } });
    assert.match(completion.choices[0].message.content, /\*\*Grace\*\*[\s\S]*\*\*Garry\*\*[\s\S]*variantes/);
  } finally {
    context.dispose();
    bot.dispose();
  }
});

test('Both encaminha somente a parte em aberto em uma chamada', async () => {
  let calls = 0;
  const result = await respondBoth(ask('O que é Lógos? Como corrijo este erro?'), [graceShellContext()], [graceBot], {
    defaultModel: 'external@test',
    accesses: [{ id: 'external@test', provider: 'test' }],
    callModel: async payload => {
      calls++;
      assert.equal(payload.messages.at(-1).content, 'Como corrijo este erro?');
      return { success: true, text: 'Diagnóstico externo.' };
    },
  });
  assert.equal(calls, 1);
  assert.match(result.content, /\*\*Grace\*\*[\s\S]*Diagnóstico externo/);
});

test('saudações do Both são respondidas localmente pelo endpoint', async () => {
  for (const text of ['Oi', 'E aí!', 'Olá!']) {
    const response = await openAiChatCompletions({ body: { model: 'both', messages: ask(text) } });
    assert.match(response.choices[0].message.content, /Olá! Sou Both/);
  }
});

test('Both usa o ID gravado em Sessões e fixa a pool externa ao encaminhar', async () => {
  const accesses = [
    { id: 'both@both', model: 'both', provider: 'both' },
    { id: 'openrouter/free@router', model: 'openrouter/free', provider: 'openrouter', accessId: 'router' },
  ];
  for (const config of [
    { defaultModel: 'openrouter/free' },
    { defaultModel: 'openrouter/free@router' },
    { defaultModel: 'ada-thin', defaultModels: ['both', 'openrouter/free'] },
  ]) {
    const result = await respondBoth(ask('Pergunta aberta'), [], [], {
      ...config, accesses,
      callModel: async payload => {
        assert.equal(payload.model, 'openrouter/free');
        assert.equal(payload.pool, 'router');
        assert.equal(payload.exactModel, true);
        return { success: true, text: 'Resposta do provedor.' };
      },
    });
    assert.match(result.content, /Resposta do provedor/);
  }
});

test('autocompletar usa os casos aceitos pelos bots registrados', async () => {
  const bot = await consumer('bot').prepare([{ handler: () => chessBot }], { package: 'chess' });
  const context = await consumer('bot-context').prepare([{ handler: garryReviewContext }], { package: 'chess' });
  bot.commit();
  context.commit();
  try {
    for (const [prefix, name] of [['O', 'Grace'], ['O que e lo', 'Grace'], ['Como o Ga', 'Garry']]) {
      const { suggestions } = completeBoth({ body: { prefix } });
      const suggestion = suggestions.find(item => item.bot === name);
      assert.ok(suggestion, prefix);
      const response = await openAiChatCompletions({ body: { model: 'both', messages: ask(suggestion.text) } });
      assert.ok(response.choices[0].message.content.includes('**' + name + '**'));
    }
    assert.deepEqual(completeBoth({ body: { prefix: 'frase fora do catálogo' } }).suggestions, []);
  } finally {
    context.dispose();
    bot.dispose();
  }
});

test('preview do Both completa uma parte e preserva os operandos digitados', async () => {
  for (const [prefix, next, text] of [
    ['Som', 'ar', 'Somar 1 + 2'],
    ['Somar', ' 1', 'Somar 1 + 2'],
    ['Somar 19', ' +', 'Somar 19 + 2'],
    ['Somar 19 ', '+', 'Somar 19 + 2'],
    ['Somar 19 +', ' 2', 'Somar 19 + 2'],
    ['Somar 19 + -', '2', 'Somar 19 + -2'],
  ]) {
    assert.deepEqual(completeBoth({ body: { prefix } }).suggestions[0], { text, next, bot: 'Both' });
  }
  for (const prefix of ['Somar 19 + -2', 'Somar texto', 'Somar 19 - 2']) {
    assert.deepEqual(completeBoth({ body: { prefix } }).suggestions, []);
  }
  const suggestion = completeBoth({ body: { prefix: 'O que é Lo' } }).suggestions.find(item => item.text === 'O que é Lógos?');
  assert.equal(suggestion?.next, 'gos?');
  const response = await openAiChatCompletions({ body: { model: 'both', messages: ask('Somar 19 + -2') } });
  assert.equal(response.choices[0].message.content, '17');
});

test('Tab e envio pelo Shell usam os mesmos casos de definição', async () => {
  for (const prefix of ['O', 'Oque', 'Oque é', 'O que Thin', 'O que ThinKiac', 'Oque é Lo']) {
    let text = prefix;
    let tabs = 0;
    while (tabs < 8) {
      const suggestion = completeBoth({ body: { prefix: text } }).suggestions.find(item => item.next);
      if (!suggestion) break;
      text = suggestion.insert ?? text + suggestion.next;
      tabs++;
    }
    assert.ok(tabs > 0 && tabs < 8, prefix);
    assert.match(text, /^O que é /i);
    for (const model of ['both', 'grace']) {
      const messages = ask(formatMessageForModel({ role: 'user', content: text, metadata }));
      const response = await openAiChatCompletions({ body: { model, messages } });
      assert.match(response.choices[0].message.content, /ambiente formado por pacotes|runtime que descobre/, prefix);
    }
  }
});

test('definições abreviadas funcionam enviadas diretamente pelo Shell', async () => {
  for (const text of ['O que é ThinkIac?', 'Oque é ThinkIac', 'O que ThinKiac', 'O que é Lógos?']) {
    const messages = ask(formatMessageForModel({ role: 'user', content: text, metadata }));
    const response = await openAiChatCompletions({ body: { model: 'both', messages } });
    assert.match(response.choices[0].message.content, /^\*\*Grace\*\*/, text);
  }
});
