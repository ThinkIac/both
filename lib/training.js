import { BotEngine } from './engine.js';
import { validateDefinition } from './definition.js';

const MAX_GOAL = 6000;
const parseJson = (text, label) => {
  if (typeof text !== 'string') throw new Error(`${label} não devolveu texto.`);
  const source = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(source); } catch { throw new Error(`${label} devolveu JSON inválido.`); }
};

function validateTests(value) {
  if (!value || typeof value !== 'object' || !Array.isArray(value.tests) || !value.tests.length || value.tests.length > 20) throw new Error('A LLM deve criar entre 1 e 20 testes.');
  return value.tests.map((item, index) => {
    if (!item || typeof item !== 'object' || typeof item.input !== 'string' || !item.input.trim() || item.input.length > 8000 || !item.expect || typeof item.expect !== 'object' || Object.keys(item.expect).length !== 1 || typeof item.expect.includes !== 'string' || !item.expect.includes.trim() || item.expect.includes.length > 1000) throw new Error(`Teste ${index + 1} inválido.`);
    return { input: item.input.trim(), expect: { includes: item.expect.includes.trim() } };
  });
}

async function runTests(definition, tests, registry) {
  const engine = new BotEngine(definition, registry);
  const results = [];
  for (const item of tests) {
    const reply = (await engine.respond(item.input)).message.content || '';
    results.push({ ...item, actual: reply, passed: reply.toLocaleLowerCase().includes(item.expect.includes.toLocaleLowerCase()) });
  }
  return results;
}

const testSystem = `Você cria testes de aceitação para um bot declarativo. Responda SOMENTE JSON, sem Markdown, no formato {"tests":[{"input":"mensagem do usuário","expect":{"includes":"trecho obrigatório"}}]}. Crie de 3 a 8 testes em português, concretos e verificáveis. Cada expect deve ser um trecho literal curto que a resposta precisa conter.`;
const definitionSystem = `Você implementa bots declarativos Both. Responda SOMENTE JSON, sem Markdown, no formato {"definition":{...}}. A definição deve conter id, name, rules e opcionalmente description, knowledge, topics, synonyms e fallback. Regras aceitam id, when (equals/includes/any/all/not/topic/intent/followup/fact), priority e exatamente response ou knowledge. Não use handlers, tools, JavaScript, regex, campos extras ou promessas. Faça cada teste fornecido passar.`;

export function createTrainingService({ registry, callModel }) {
  if (!registry || typeof callModel !== 'function') throw new Error('Serviço de treinamento indisponível.');
  return {
    async generate({ goal, model = null }) {
      if (typeof goal !== 'string' || !goal.trim() || goal.trim().length > MAX_GOAL) throw new Error(`Objetivo deve conter entre 1 e ${MAX_GOAL} caracteres.`);
      const testAnswer = await callModel({ system: testSystem, prompt: `Objetivo do comportamento:\n${goal.trim()}`, model });
      const tests = validateTests(parseJson(testAnswer?.text, 'Etapa de testes'));
      const definitionAnswer = await callModel({ system: definitionSystem, model, prompt: `Objetivo do comportamento:\n${goal.trim()}\n\nTestes que devem guiar a implementação:\n${JSON.stringify({ tests })}` });
      const generated = parseJson(definitionAnswer?.text, 'Etapa de definição');
      if (!generated || typeof generated !== 'object' || !generated.definition || Object.keys(generated).some(key => key !== 'definition')) throw new Error('A LLM deve devolver somente uma definição estruturada.');
      const definition = validateDefinition(generated.definition, registry);
      const results = await runTests(definition, tests, registry);
      return { definition, tests: results, passed: results.every(item => item.passed), model: definitionAnswer?.model || testAnswer?.model || model || null };
    },
  };
}
