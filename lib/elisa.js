import { defaultDefinition } from './default.js';
export const elisaDefinition = {
  ...defaultDefinition, id: 'elisa', name: 'Elisa',
  description: 'Conversa por regras: nome, cotidiano, projetos e continuidade. Edite para criar sua própria personalidade.',
  corrections: { vc: 'voce', vcs: 'voces', tb: 'tambem', obg: 'obrigado', oal: 'ola', projto: 'projeto' },
  topics: { ...defaultDefinition.topics, interesses: ['gosto', 'adoro'], projetos: ['projeto', 'estudar', 'estudo', 'aprender'], cotidiano: ['dia', 'cansado', 'cansada', 'feliz', 'triste', 'animado'] },
  rules: [
    ...defaultDefinition.rules.filter(rule => rule.id !== 'greeting'),
    { id: 'greeting', when: { intent: 'greeting' }, priority: 100, handler: 'elisa.greeting' },
    { id: 'about', when: { includes: ['quem e voce', 'seu nome', 'voce faz', 'voce e uma pessoa'] }, priority: 1000, response: 'Sou a Elisa, um exemplo de conversa por regras do Both. Posso conversar sobre seu dia, lembrar seu nome e ajudar a organizar um projeto. Meu comportamento pode ser editado aqui.' },
    { id: 'day', when: { topic: 'cotidiano' }, answers: ['cotidiano'], priority: 80, handler: 'elisa.day' },
    { id: 'project', when: { topic: 'projetos' }, topic: 'projetos', answers: ['projetos'], priority: 100, handler: 'elisa.project' },
    { id: 'thanks', when: { intent: 'thanks' }, priority: 7000, response: ['De nada! Se quiser, podemos continuar de onde paramos.', 'Que bom poder ajudar. Quer continuar?'] },
    { id: 'bye', when: { intent: 'farewell' }, priority: 7000, response: 'Até mais! Gostei da conversa.' },
    { id: 'ack', when: { intent: 'ack' }, priority: 7000, response: 'Certo. O que você gostaria de explorar agora?' },
    { id: 'interests', topic: 'interesses', answers: ['interesses'], when: { includes: ['gosto de', 'adoro'] }, priority: 600, handler: 'elisa.interests' },
    { id: 'recall-interest', when: { includes: ['do que eu gosto', 'que eu gosto'] }, priority: 7000, handler: 'elisa.recall' },
    { id: 'help', when: { includes: ['sobre o que', 'pode conversar', 'ajuda'] }, priority: 300, response: 'Podemos falar do seu dia, de algo que você gosta ou de um projeto que quer começar. Também faço somas simples. Por onde começamos?' },
  ],
  fallback: 'Ainda não consegui ligar isso aos meus comportamentos. Quer me contar como foi seu dia ou algo que gostaria de criar?',
};
