import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { ResponseRegistry } from './lib/registry.js';
import { BotEngine } from './lib/engine.js';
import { validateDefinition } from './lib/definition.js';
import { DefinitionStore } from './lib/store.js';
import { elisaDefinition } from './lib/elisa.js';
import { defaultDefinition } from './lib/default.js';
import * as responses from './responses.js';
import { template } from './lib/composer.js';
import { createTrainingService } from './lib/training.js';

import { listResources } from './lib/bot-catalog.js';
import { graceBot, graceShellContext } from '../shell/grace.js';
import { bothBot, respondBoth, suggestBoth } from './lib/both.js';
import { respondGrace } from './lib/grace.js';
import { projectRecipes } from './lib/project-recipe.js';

export { ResponseRegistry, BotEngine };
export { compileRecipe } from './lib/recipes.js';
export { ModuleRuntime, loadModules } from './lib/runtime.js';
export { createMemory, rememberFact } from './lib/memory.js';
export { normalizeInput, understand } from './lib/understanding.js';
export { readFacts } from './lib/fact-reader.js';
export const registry = new ResponseRegistry();
registry.registerModule(responses, readFileSync(new URL('./responses.js', import.meta.url), 'utf8'));
export const registerResponse = (name, handler) => registry.registerResponse(name, handler);
export const registerObserver = (manifest, handler) => registry.registerObserver(manifest, handler);
export const registerKnowledgeSource = (manifest, handler) => registry.registerKnowledgeSource(manifest, handler);
export const registerToolHandler = (manifest, handler) => registry.registerToolHandler(manifest, handler);
export const registerToolResultHandler = (manifest, handler) => registry.registerToolResultHandler(manifest, handler);
responses.installExtensions(registry);
const store = new DefinitionStore(fileURLToPath(new URL('./data/definitions.json', import.meta.url)), [defaultDefinition, elisaDefinition], value => validateDefinition(value, registry));
const sessions = new Map();
const TTL = 60 * 60 * 1000;

function cleanSessions() { for (const [id, session] of sessions) if (Date.now() - session.updated > TTL) sessions.delete(id); }
function failure(error) { return { status: error.status || 400, error: error.message }; }
const builtInBots = [graceBot, bothBot];
const builtInModel = id => builtInBots.find(bot => bot.id === id);

function withExtensions(catalog) {
  return {
    ...catalog,
    definitions: catalog.definitions.filter(definition => !builtInModel(definition.id)),
    structuredBots: [...listResources('bot').filter(bot => !builtInModel(bot.id)), { ...graceBot, package: 'shell' }, { ...bothBot, package: 'both' }],
    botContexts: listResources('bot-context'),
    responses: registry.list(),
    extensions: registry.listExtensions(),
  };
}

function routingResources() {
  const contexts = listResources('bot-context');
  if (!contexts.some(item => item.id === 'grace-shell')) contexts.unshift(graceShellContext());
  return { contexts, bots: [...listResources('bot'), graceBot] };
}

/** @register_router api/complete @method POST */
export function completeBoth(req) {
  const prefix = req.body?.prefix;
  if (typeof prefix !== 'string' || prefix.length > 200) return { suggestions: [] };
  const { contexts, bots } = routingResources();
  return { suggestions: suggestBoth(prefix, contexts, bots) };
}

/** @register_router api/definitions @method GET */
export function listDefinitions() { try { return withExtensions(store.read()); } catch (error) { return failure(error); } }

/** @register_router api/definitions @method POST */
export function saveDefinition(req) {
  try {
    if (builtInModel(req.body?.definition?.id)) throw new Error('Este modelo integrado é somente leitura.');
    return withExtensions(store.save(req.body?.definition, req.body?.revision));
  }
  catch (error) { return failure(error); }
}

/** @register_router api/chat @method POST */
export async function chat(req) {
  let session;
  let acquired = false;
  try {
    cleanSessions();
    const { botId, text, conversationId } = req.body || {};
    if (typeof text !== 'string' || !text.trim() || text.length > 8000) throw new Error('Mensagem deve conter entre 1 e 8000 caracteres.');
    const catalog = store.read();
    const builtIn = typeof botId === 'string' && botId.startsWith('structured:') ? builtInModel(botId.slice(11)) : null;
    const definition = builtIn || catalog.definitions.find(d => d.id === botId);
    if (!definition) throw new Error('Comportamento não encontrado.');
    const id = conversationId || randomUUID();
    session = sessions.get(id);
    if (conversationId && !session) throw new Error('Conversa expirada. Inicie uma nova conversa.');
    if (session && (session.botId !== botId || session.revision !== catalog.revision)) throw new Error('O comportamento mudou. Inicie uma nova conversa.');
    if (session?.busy) throw new Error('Aguarde a resposta anterior.');
    if (!session) {
      if (sessions.size >= 500) throw new Error('Limite de conversas ativas. Aguarde uma conversa expirar.');
      session = { botId, revision: catalog.revision, updated: Date.now() };
      sessions.set(id, session);
    }
    session.busy = true;
    acquired = true;
    // Chat não executa tools. A API do motor pode receber o catálogo permitido.
    const result = builtIn
      ? await (async () => {
          const history = [...(session.history || []), { role: 'user', content: text }];
          const response = await openAiChatCompletions({ body: { model: builtIn.id, messages: history } });
          if (response.error) throw new Error(response.error);
          const message = response.choices[0].message;
          session.history = [...history, message].slice(-8);
          return { message };
        })()
      : await new BotEngine(definition, registry).respond(text, session.memory);
    const { snapshot, ...visible } = result;
    session.snapshot = snapshot;
    session.memory = visible.memory;
    session.updated = Date.now();
    return { ...visible, conversationId: id };
  } catch (error) { return failure(error); }
  finally { if (acquired) session.busy = false; }
}

/** @register_router api/reset @method POST */
export function resetConversation(req) { sessions.delete(req.body?.conversationId); return { success: true }; }

async function callTrainingModel(payload) {
  const result = await dispatchEvent('llm:call', payload);
  if (!result?.success) throw new Error(result?.error || 'A LLM não respondeu ao treinamento.');
  return result;
}

/** @register_router api/training/generate @method POST */
export async function generateTraining(req) {
  try {
    const service = createTrainingService({ registry, callModel: callTrainingModel });
    return await service.generate({ goal: req.body?.goal, model: req.body?.model || null });
  } catch (error) { return failure(error); }
}

function offeredTools(tools = []) {
  return tools.map(tool => tool?.function ? tool : {
    type: 'function',
    function: { name: tool?.name, description: tool?.description || '', parameters: tool?.input_schema || tool?.parameters || { type: 'object', properties: {} } },
  }).filter(tool => tool.function?.name);
}

function completion(model, message, finishReason = 'stop') {
  return {
    id: `chatcmpl_${randomUUID()}`, object: 'chat.completion', created: Math.floor(Date.now() / 1000), model,
    choices: [{ index: 0, message, finish_reason: finishReason }],
    usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
  };
}

function streamingCompletion(result, res) {
  const choice = result.choices[0];
  const chunk = {
    id: result.id,
    object: 'chat.completion.chunk',
    created: result.created,
    model: result.model,
    choices: [{
      index: choice.index,
      delta: {
        ...choice.message,
        ...(choice.message.tool_calls && {
          tool_calls: choice.message.tool_calls.map((call, index) => ({ ...call, index })),
        }),
      },
      finish_reason: choice.finish_reason,
    }],
  };
  const body = `data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`;
  if (res && typeof res.setHeader === 'function' && typeof res.end === 'function') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.end(body);
    return;
  }
  return new Response(body, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    },
  });
}

function parseToolResult(call, result) {
  const name = call.function?.name || call.name;
  let value = result.content;
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch {}
  }
  const failed = typeof result.content === 'string' && result.content.startsWith('ERROR:');
  return { name, result: value, error: failed ? value : null, failed, callId: call.id };
}

function renderToolResult(definition, tool, memory) {
  const { name, result: value, failed } = tool;
  const rule = definition.rules.find(item => item.tool?.name === name);
  const pattern = failed ? rule?.tool?.error : rule?.tool?.response;
  return pattern
    ? template(pattern, { tool, facts: memory?.facts || {}, input: memory?.understood || {}, knowledge: definition.knowledge || {}, bot: { name: definition.name } })
    : failed
      ? `Não consegui concluir ${name}: ${typeof value === 'string' ? value : JSON.stringify(value)}`
      : `Resultado de ${name}: ${typeof value === 'string' ? value : JSON.stringify(value)}`;
}

export async function respondToTranscript(engine, messages, tools) {
  let memory, result, lastUser;
  let pending = new Map();
  for (const message of messages) {
    if (message?.role === 'assistant') {
      pending = new Map((Array.isArray(message.tool_calls) ? message.tool_calls : [])
        .filter(call => call?.id && (call.function?.name || call.name)).map(call => [call.id, call]));
    } else if (message?.role === 'user') {
      pending.clear();
      if (typeof message.content !== 'string' || !message.content.trim()) continue;
      lastUser = message.content;
      result = await engine.respond(lastUser, memory, { tools });
      memory = result.memory;
    } else if (message?.role === 'tool') {
      const call = pending.get(message.tool_call_id);
      if (!call) {
        if (message === messages.at(-1)) throw new Error('Resultado de Tool sem chamada correspondente.');
        continue;
      }
      pending.delete(call.id);
      const toolResult = parseToolResult(call, message);
      const resultFallback = renderToolResult(engine.definition, toolResult, memory);
      result = await engine.respond(lastUser || toolResult.name, memory, { tools, toolResult, resultFallback });
      memory = result.memory;
    }
  }
  return result;
}

/**
 * @register_router openai/v1/models
 * @method GET
 * @public true
 */
export function openAiModels() {
  const catalog = withExtensions(store.read());
  return { object: 'list', data: [...builtInBots, ...catalog.definitions].map(definition => ({ id: definition.id, object: 'model', created: 0, owned_by: 'both' })) };
}

/**
 * @register_router openai/v1/chat/completions
 * @method POST
 * @public true
 */
export async function openAiChatCompletions(req, res) {
  try {
    const { model, messages = [], tools = [], stream = false, tool_choice } = req.body || {};
    const builtIn = builtInModel(model);
    const definition = builtIn || store.read().definitions.find(item => item.id === model);
    if (!definition) return { status: 404, error: `Modelo Both não encontrado: ${model}` };
    if (!Array.isArray(messages) || !messages.length) return { status: 400, error: 'messages deve conter ao menos uma mensagem.' };
    if (builtIn) {
      const { contexts, bots } = routingResources();
      const fallback = {
        resolveFallback: async () => {
          const [{ getSessionSettings }, { getFreshModelCatalog }, { getElmMembers }] = await Promise.all([import('../agent/core/session_settings.js'), import('../agent/llm/model_registry.js'), import('../agent/llm/elm.js')]);
          const { defaultModel } = getSessionSettings();
          return { defaultModel, defaultModels: defaultModel ? getElmMembers(defaultModel).map(member => member.id) : [], accesses: (await getFreshModelCatalog()).accesses };
        },
        callModel: payload => dispatchEvent('llm:call', payload),
      };
      const message = model === bothBot.id
        ? await respondBoth(messages, contexts, bots, fallback)
        : await respondGrace(messages, contexts, fallback);
      if (!message) return { status: 400, error: 'Nenhuma mensagem de usuário utilizável.' };
      const response = completion(model, message);
      return stream ? streamingCompletion(response, res) : response;
    }
    const result = await respondToTranscript(new BotEngine(definition, registry), messages, tool_choice === 'none' ? [] : offeredTools(tools));
    if (!result) return { status: 400, error: 'Nenhuma mensagem de usuário utilizável.' };
    const response = completion(model, result.message, result.message.tool_calls?.length ? 'tool_calls' : 'stop');
    return stream ? streamingCompletion(response, res) : response;
  } catch (error) { return { status: error.status || 400, error: error.message }; }
}

/** @register_router api/recipes @method GET */
export function listRecipes() { return projectRecipes.describe(); }

/** @register_router api/recipes/run @method POST */
export function runRecipe(req) { return projectRecipes.run(req); }
