import { stripMessageMetadata } from './message.js';

export const normalizeCase = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
// Definition questions also accept "oque" and a subject directly after "o que".
const definitionHead = /^o\s*que(?=\s|$)/i;

function normalizeDefinition(value) {
  return normalizeCase(value).replace(definitionHead, 'o que');
}

export function definitionCompletions(phrase) {
  const head = /^O que é /i;
  if (!head.test(phrase)) return [];
  const subject = phrase.replace(head, '');
  return ['Oque é ', 'O que ', 'Oque '].map(prefix => ({
    text: prefix + subject,
    accept(draft) {
      if (draft.length > prefix.length) return 'O que é ' + draft.slice(prefix.length);
      return draft.replace(definitionHead, 'O que');
    },
  }));
}

export const GREETINGS = ['Oi', 'Olá', 'E aí!', 'Opa', 'Bom dia', 'Boa tarde', 'Boa noite'];
export const isGreeting = input => GREETINGS.some(greeting => normalizeCase(greeting) === normalizeCase(input));
export const NO_MODEL = 'Ainda não consigo responder a isso. Para conversar com um modelo mais avançado, configure um provedor em Settings > Providers e selecione um modelo padrão em Settings > Sessions.';

// A topic mention alone must not answer troubleshooting or comparison requests.
function definitionTopic(query) {
  return query.replace(/^(?:e sobre |e |sobre |me (?:fale|conte) sobre |fale (?:me )?sobre |explica (?:o que (?:e|sao) )?|explique (?:me )?(?:o que (?:e|sao) )?|defina |o que (?:(?:e|sao|era|significa) )?)/, '')
    .replace(/^(?:o |a |os |as |um |uma )/, '').replace(/ (?:por favor|para mim|pra mim)$/, '').trim();
}

export function findLocalAnswer(input, contexts) {
  const query = normalizeDefinition(input);
  const entries = contexts.flatMap(context =>
    (Array.isArray(context.entries) ? context.entries : []).filter(entry => typeof entry?.answer === 'string').map(entry => ({ context, entry })));
  const exact = entries.filter(({ entry }) => Array.isArray(entry.questions) && entry.questions.some(question => normalizeDefinition(question) === query));
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  // An incomplete question such as "o que é" has no subject yet.
  if (/^o que(?: e| sao| era| significa)?$/.test(query)) return null;
  const topic = definitionTopic(query);
  const matches = entries.filter(({ entry }) => Array.isArray(entry.topics) && entry.topics.some(alias => normalizeCase(alias) === topic));
  return matches.length === 1 ? matches[0] : null;
}

export async function respondGrace(messages, contexts, fallback) {
  const content = messages.findLast(message => message?.role === 'user' && typeof message.content === 'string')?.content;
  const input = content && stripMessageMetadata(content);
  if (!input?.trim()) return null;
  if (isGreeting(input)) return { role: 'assistant', content: 'Olá! Sou a Grace, guia do ThinkIac. Posso explicar Lógos, pacotes, recursos e outros conceitos. Como posso ajudar?' };
  const match = findLocalAnswer(input, contexts.filter(item => item.botId === 'grace'));
  if (match) return { role: 'assistant', content: `${match.entry.answer}${match.context.source ? `\n\nFonte: ${match.context.source}` : ''}` };
  return respondWithFallback(messages, fallback);
}

export async function respondWithFallback(messages, { defaultModel, accesses = [], defaultModels = [], callModel, resolveFallback, system = 'Responda à pergunta do usuário com clareza. Não invente informações sobre o ThinkIac.' } = {}) {
  if (resolveFallback) {
    try { ({ defaultModel, defaultModels = [], accesses = [] } = await resolveFallback()); }
    catch { return { role: 'assistant', content: 'Não consegui consultar a configuração do modelo padrão agora. Tente novamente.' }; }
  }
  const external = accesses.filter(access => access.provider && access.provider !== 'both');
  const eligible = external.filter(access => access.enabled !== false && access.authenticated !== false &&
    access.available !== false && access.capabilities?.modalities?.text?.input !== false &&
    access.capabilities?.modalities?.text?.output !== false);
  const candidates = [defaultModel, ...defaultModels].filter(Boolean);
  const match = (catalog, model) => catalog.find(access => access.id === model) ||
    catalog.find(access => access.model === model);
  const target = candidates.map(model => match(eligible, model)).find(Boolean);
  if (!target || typeof callModel !== 'function') {
    if (!external.length) return { role: 'assistant', content: NO_MODEL };
    const configured = candidates.some(model => match(external, model));
    return { role: 'assistant', content: configured
      ? 'O modelo padrão está indisponível agora. Revise a configuração do provedor em Settings > Providers.'
      : 'Ainda não consigo responder a isso. Selecione um modelo externo disponível como padrão em Settings > Sessions para que eu possa encaminhar sua pergunta.' };
  }
  try {
    const history = messages.filter(m => ['user', 'assistant'].includes(m?.role) && typeof m.content === 'string').slice(-8).map(({ role, content }) => ({ role, content: content.slice(0, 8000) }));
    const result = await callModel({ model: target.model === undefined ? target.id : target.model, pool: target.metadata?.poolName ?? target.accessId, exactModel: true, remoteRequest: true, messages: history, system });
    if (!result?.success || typeof result.text !== 'string' || !result.text.trim()) throw new Error(result?.error || 'Resposta vazia');
    return { role: 'assistant', content: `Encaminhei sua pergunta ao modelo padrão configurado.\n\n${result.text}` };
  } catch {
    return { role: 'assistant', content: 'Não consegui consultar o modelo padrão agora. Tente novamente ou revise a configuração do provedor em Settings > Providers.' };
  }
}
