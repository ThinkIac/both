export const defaultDefinition = {
  id: 'thinkiac-base', name: 'ThinkIac Base',
  description: 'Exemplo inicial: conversa, memória, conhecimento e respostas por código.',
  topics: { thinkiac: ['thinkiac', 'logos', 'lógos'], pedidos: ['pedido', 'entrega'] },
  synonyms: { oi: 'ola', olá: 'ola' },
  knowledge: { architecture: 'Eu combino entendimento, memória, conhecimento, propostas de módulos, árbitro e composição. Você pode criar novos comportamentos sem chamar uma LLM.' },
  rules: [
    { id: 'greeting', when: { equals: 'ola' }, priority: 100, response: ['Olá! Como posso ajudar?', 'Olá! Podemos testar um comportamento.'] },
    { id: 'identity', when: { any: [{ includes: ['meu nome e', 'me chamo'] }, { includes: ['qual meu nome', 'qual e meu nome', 'como me chamo'] }] }, priority: 7000, handler: 'conversation.name' },
    { id: 'architecture', when: { includes: ['como funciona', 'arquitetura'] }, answers: ['thinkiac'], priority: 500, knowledge: 'architecture' },
    { id: 'sum', when: { includes: ['+'] }, priority: 1000, handler: 'arithmetic.sum' },
    { id: 'order', when: { includes: ['pedido'] }, priority: 500, answers: ['pedidos'], topic: 'pedidos', slots: [{ name: 'orderId', type: 'number', prompt: 'Qual é o número do pedido?' }], response: 'Recebi o pedido {{facts.orderId}}. Este exemplo apenas captura o número; conecte uma tool para consultar dados reais.' },
  ],
  fallback: 'Ainda não tenho uma resposta para isso. Adicione uma regra ou associe um handler registrado no estúdio.',
};
