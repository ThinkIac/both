# Both

**Resolva o que puder com regras locais e encaminhe ao modelo de linguagem só o que ficar em aberto.**

Both é um orquestrador conversacional em JavaScript para o ThinkIac. Você pode usar regras para tratar perguntas recorrentes, coletar dados ao longo da conversa e acionar respostas especializadas. O bot Both também reúne respostas de bots registrados e pode encaminhar a parte ainda sem resposta ao modelo configurado na sessão.

## O que você pode fazer

- **Criar comportamentos declarativos.** Defina condições, prioridades, respostas e campos a coletar. O motor normaliza a entrada, escolhe uma resposta e devolve a memória atualizada e o rastro da decisão.
- **Conectar bots e extensões.** Registre respostas, observadores, fontes de conhecimento e handlers. No Shell, o autocompletar usa os casos de entrada aceitos pelos bots registrados.
- **Experimentar no Studio.** Edite comportamentos e converse com eles na página Both. Use o Laboratório de receitas para testar fluxos sobre eventos estruturados e acompanhar as saídas produzidas.
- **Integrar clientes de chat.** O ThinkIac expõe rotas de listagem de modelos e de chat no formato da API da OpenAI, com suporte a respostas via SSE.

## Primeiro comportamento

Execute na raiz do pacote Both, em um ambiente Node.js. O exemplo usa o motor local diretamente e guarda um fato para o turno seguinte.

```bash
node --input-type=module <<'JS'
import { BotEngine } from './lib/engine.js';
import { ResponseRegistry } from './lib/registry.js';

const bot = new BotEngine({
  id: 'atendimento',
  name: 'Atendimento',
  rules: [
    {
      id: 'preferencia',
      when: { equals: 'prefiro email' },
      response: 'Anotei sua preferência.',
      set: { canal: 'e-mail' },
    },
    {
      id: 'consulta',
      when: { equals: 'qual canal' },
      response: 'Seu canal preferido é {{facts.canal}}.',
    },
  ],
}, new ResponseRegistry());

const primeiroTurno = await bot.respond('Prefiro email');
const segundoTurno = await bot.respond('Qual canal', primeiroTurno.memory);
console.log(segundoTurno.message.content);
JS
```

Saída esperada: `Seu canal preferido é e-mail.`

## Integração com o ThinkIac

No ThinkIac, habilite o módulo `both` com as dependências `shell` e `tema` declaradas no pacote. Abra a página **Both** para acessar o Studio. O encaminhamento a um modelo de linguagem usa a configuração de Sessões do ThinkIac.

| Rota do módulo | Uso |
| --- | --- |
| `GET openai/v1/models` | Lista os modelos que o Both oferece. |
| `POST openai/v1/chat/completions` | Envia mensagens ao modelo indicado em `model`. Use `stream: true` para receber a resposta via SSE. |
| `GET api/definitions` | Consulta os comportamentos, bots e extensões disponíveis. |
| `GET api/recipes` e `POST api/recipes/run` | Consultam e executam as receitas expostas pelo laboratório. |

## Testes

No checkout do ThinkIac, com os pacotes vizinhos disponíveis, execute na raiz do pacote Both:

```bash
npm test
```
