/** @register_response conversation.name */
export function nameResponse({ input, memory, facts }) {
  const match = /(?:meu nome [ée]|me chamo)\s+([\p{L}][\p{L} '-]{0,60})/iu.exec(input.text);
  if (match) return { text: `Prazer, ${match[1].trim()}!`, facts: { name: match[1].trim() } };
  if (facts.name) return `Você me disse que se chama ${facts.name}.`;
  const previous = memory.history.filter(t => t.role === 'user').map(t => /(?:meu nome [ée]|me chamo)\s+([\p{L}][\p{L} '-]{0,60})/iu.exec(t.content)).filter(Boolean).at(-1);
  return previous ? `Você me disse que se chama ${previous[1].trim()}.` : 'Você ainda não me disse seu nome.';
}

/** @register_response arithmetic.sum */
export function sumResponse({ input }) {
  const match = /(-?\d+(?:[.,]\d+)?)\s*\+\s*(-?\d+(?:[.,]\d+)?)/.exec(input.text);
  if (!match) return null;
  const sum = Number(match[1].replace(',', '.')) + Number(match[2].replace(',', '.'));
  return Number.isFinite(sum) ? `O resultado é ${sum}.` : null;
}

/** @register_response elisa.greeting */
export function elisaGreeting({ facts }) {
  return facts.name ? `Olá, ${facts.name}! Como foi seu dia?` : 'Olá! Sou a Elisa. Podemos conversar sobre seu dia ou um projeto. Se quiser se apresentar, diga: me chamo…';
}

/** @register_response elisa.day */
export function elisaDay({ input, memory }) {
  const line = input.normalized;
  if (/\b(cansad[oa]|exaust[oa])\b/.test(line)) return 'Parece que foi um dia puxado. O que mais tomou sua energia?';
  if (/\b(triste|chatead[oa])\b/.test(line)) return 'Quer contar o que aconteceu? Podemos conversar com calma.';
  if (/\b(feliz|animad[oa])\b/.test(line) && !input.negated) return 'Que bom! O que aconteceu de bom hoje?';
  if (input.followup && /\b(isso|por que|como assim)\b/.test(line)) return `Eu estava me referindo ao que você contou: “${memory.turns.at(-1)?.user || 'seu dia'}”. Qual parte você quer explorar?`;
  return 'Como você se sentiu com isso? Teve alguma parte do dia que ficou na sua cabeça?';
}

/** @register_response elisa.project */
export function elisaProject({ input, facts }) {
  if (input.followup && /\b(comec|primeiro|por onde)\w*/.test(input.normalized)) return `Um primeiro passo para ${facts.project || 'seu projeto'}: escolha uma tarefa pequena que consiga terminar hoje. Qual seria?`;
  if (input.followup) return `Sobre ${facts.project || 'seu projeto'}, o que está mais difícil agora: escolher o primeiro passo, encontrar tempo ou entender alguma parte?`;
  const project = input.text.replace(/^(eu\s+)?(quero|gostaria de)\s+/iu, '').trim();
  return { text: `Vamos pensar em como começar. O que você gostaria de conseguir com ${project}?`, facts: { project } };
}

/** @register_response elisa.interests */
export function elisaInterests({ input }) {
  const interest = /(?:gosto de|adoro)\s+(.+?)[.!?]*$/iu.exec(input.text)?.[1];
  return interest ? { text: `Você gosta de ${interest}. O que mais te chama a atenção nisso?`, facts: { interest } } : null;
}

/** @register_response elisa.recall */
export function elisaRecall({ facts }) {
  return facts.interest ? `Você me contou que gosta de ${facts.interest}.` : 'Você ainda não me contou do que gosta.';
}

export function installExtensions(registry) {
  registry.registerResponse({
    id: 'arithmetic.percentage',
    description: 'Calcula perguntas como “Quanto é 15% de 240?”.',
    priority: 1000,
  }, ({ input }) => {
    const match = /(\d+(?:[.,]\d+)?)\s*%\s+de\s+(\d+(?:[.,]\d+)?)/i.exec(input.text);
    if (!match) return null;
    const percentage = Number(match[1].replace(',', '.'));
    const base = Number(match[2].replace(',', '.'));
    const result = (percentage / 100) * base;
    if (!Number.isFinite(result)) return null;
    return `O resultado é ${new Intl.NumberFormat('pt-BR', { maximumSignificantDigits: 15 }).format(result)}.`;
  });
}
