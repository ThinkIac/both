<script>
  import { onMount, tick } from 'svelte';
  import RecipeLab from './RecipeLab.svelte';
  import { readTheme, startThemeSync, THEME_UPDATED } from '../../shell/views/lib/workspace-theme.js';

  let theme = 'dark', showLab = false;
  let definitions = [], structuredBots = [], responses = [], extensions = [], revision = 0;
  let selected = '', editor = '', text = '', messages = [], trace = null, memory = null;
  let conversationId = null, busy = false, loading = true, error = '', notice = '', showEditor = false, showTrainer = false, thread;
  let trainingGoal = '', trainingModel = '', trainingModels = [], training = null;
  $: bots = [...definitions, ...structuredBots.map(bot => ({ ...bot, id: 'structured:' + bot.id, botId: bot.id }))];
  $: active = bots.find(d => d.id === selected);
  $: draft = parseDraft(editor);

  function parseDraft(value) {
    try { return JSON.parse(value); } catch { return null; }
  }
  function toggleExtension(id, enabled) {
    if (!draft || typeof draft !== 'object' || Array.isArray(draft)) return;
    const selectedExtensions = { ...draft.extensions };
    if (enabled) selectedExtensions[id] = {};
    else delete selectedExtensions[id];
    editor = JSON.stringify({ ...draft, extensions: selectedExtensions }, null, 2);
  }

  async function api(path, body) {
    const response = await fetch(`/both/api/${path}`, body === undefined ? { cache: 'no-store' } : {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok || data.error || data.status >= 400) throw new Error(data.error || 'Falha na operação.');
    return data;
  }
  function choose(id) {
    selected = id; editor = JSON.stringify(definitions.find(d => d.id === id) ?? structuredBots.find(d => 'structured:' + d.id === id), null, 2);
    messages = []; trace = memory = conversationId = null; error = notice = '';
  }
  async function load() {
    loading = true; error = '';
    try {
      const data = await api('definitions');
      definitions = data.definitions; responses = data.responses; extensions = data.extensions || []; revision = data.revision;
      structuredBots = data.structuredBots || [];
      choose(definitions.some(d => d.id === selected) || structuredBots.some(d => 'structured:' + d.id === selected) ? selected : definitions[0]?.id);
    } catch (e) { error = e.message; }
    finally { loading = false; }
  }
  async function loadTrainingModels() {
    try {
      const response = await fetch('/agent/models', { cache: 'no-store' });
      const payload = await response.json();
      if (response.ok) trainingModels = (payload.data || payload || []).filter(item => item?.model && item?.enabled !== false && item?.available !== false && item?.authenticated !== false);
    } catch { trainingModels = []; }
  }
  async function train() {
    if (!trainingGoal.trim() || busy) return;
    busy = true; error = ''; notice = ''; training = null;
    try {
      training = await api('training/generate', { goal: trainingGoal.trim(), model: trainingModel || null });
      notice = training.passed ? 'Proposta criada: os testes passaram no motor local.' : 'Proposta criada, mas há testes que não passaram. Revise antes de aplicar.';
    } catch (e) { error = e.message; }
    finally { busy = false; }
  }
  function applyTraining() {
    if (!training?.definition) return;
    editor = JSON.stringify(training.definition, null, 2); showTrainer = false; showEditor = true;
    notice = 'Proposta aplicada ao editor. Revise e salve para publicá-la como comportamento.';
  }
  function newBot() {
    if (active?.engine === 'recipe') choose(definitions[0]?.id);
    editor = JSON.stringify({ id: 'novo-comportamento', name: 'Novo comportamento', rules: [{ id: 'ola', when: { includes: ['ola', 'oi'] }, priority: 100, response: 'Olá! Vamos começar.' }], knowledge: {}, topics: {}, synonyms: {}, fallback: 'Pode explicar melhor?' }, null, 2);
    showEditor = true; notice = 'Escolha um id único e salve para testar.';
  }
  async function save() {
    busy = true; error = ''; notice = '';
    try {
      const definition = JSON.parse(editor);
      const data = await api('definitions', { definition, revision });
      definitions = data.definitions; revision = data.revision; responses = data.responses; extensions = data.extensions || [];
      choose(definition.id); notice = 'Comportamento salvo. A próxima mensagem inicia uma nova conversa.';
    } catch (e) { error = e.message; }
    finally { busy = false; }
  }
  async function send() {
    if (!text.trim() || busy || !selected) return;
    const content = text.trim(); busy = true; error = ''; text = '';
    messages = [...messages, { role: 'user', content }];
    try {
      const data = await api('chat', { botId: selected, text: content, conversationId });
      conversationId = data.conversationId; trace = data.trace; memory = data.memory;
      messages = [...messages, data.message];
    } catch (e) { error = e.message; text = content; messages = messages.slice(0, -1); }
    finally { busy = false; await tick(); if (thread) thread.scrollTop = thread.scrollHeight; }
  }
  async function reset() {
    busy = true; error = '';
    try { await api('reset', { conversationId }); messages = []; conversationId = memory = trace = null; }
    catch (e) { error = e.message; }
    finally { busy = false; }
  }
  onMount(() => {
    startThemeSync(); theme = readTheme();
    const sync = () => { theme = readTheme(); };
    window.addEventListener('storage', sync); window.addEventListener(THEME_UPDATED, sync);
    load(); loadTrainingModels();
    return () => { window.removeEventListener('storage', sync); window.removeEventListener(THEME_UPDATED, sync); };
  });
</script>

<svelte:head><title>Both · ThinkIac</title></svelte:head>
<main data-theme={theme}>
  <header>
    <div class="brand"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="4" y="7" width="16" height="14" rx="4"/><path d="M12 3v4M8 13h1m6 0h1M9 17h6M1 12v5m22-5v5"/></svg><div><h1>Both</h1><p>Comportamentos JavaScript. Respostas rastreáveis.</p></div></div>
    <div class="header-actions">
    <button aria-pressed={showLab} on:click={() => showLab = !showLab}>{showLab ? 'Voltar ao chat' : 'Laboratório de receitas'}</button>
    {#if !showLab && !['recipe', 'grace', 'both'].includes(active?.engine)}<button disabled={busy || loading} on:click={() => { showTrainer = !showTrainer; showEditor = false; }}>{showTrainer ? 'Fechar treino' : 'Treinar com LLM'}</button><button disabled={busy || loading} on:click={() => { showEditor = !showEditor; showTrainer = false; }}>{showEditor ? 'Fechar editor' : 'Editar comportamento'}</button>{/if}
    </div>
  </header>
  {#if showLab}
    <RecipeLab />
  {:else}
  {#if error}<div class="alert" role="alert">{error} <button disabled={busy} on:click={load}>Recarregar catálogo</button></div>{/if}
  {#if notice}<div class="alert" role="status">{notice}</div>{/if}
  <div class="workspace" class:structured-workspace={active?.engine === 'recipe'}>
    <aside>
      <div class="section-heading"><h2>Comportamentos</h2><button aria-label="Criar comportamento" disabled={busy || loading} on:click={newBot}>+</button></div>
      {#if loading}<p>Carregando catálogo…</p>{/if}
      {#each bots as bot (bot.id)}
        <button class:chosen={bot.id === selected} class="bot" disabled={busy} on:click={() => choose(bot.id)}><strong>{bot.name}</strong><small>{bot.engine === 'recipe' ? 'Bot estruturado' : bot.engine === 'both' ? 'Combina contribuições dos bots' : bot.engine === 'grace' ? 'Guia do Shell' : `${bot.rules.length} regras · ${bot.id}`}</small></button>
      {/each}
      <div class="architecture"><h2>Motor modular</h2><ol><li>Entendimento</li><li>Memória e contexto</li><li>Conhecimento</li><li>Propostas dos módulos</li><li>Árbitro</li><li>Composição</li></ol><p>Sem treinamento de pesos. Cada comportamento evolui por regras, conhecimento e código.</p></div>
    </aside>
    {#if active?.engine === 'recipe'}
      <div class="structured">
        <h2>{active.name}</h2>
        <p>{active.description}</p>
        {#key active.botId}<RecipeLab botId={active.botId} />{/key}
      </div>
    {:else}
    <section class="chat" aria-label="Chat de teste">
      <div class="chat-heading"><div><h2>{active?.name || 'Chat de teste'}</h2><p>{active?.description || 'Teste o comportamento salvo.'}</p></div><button disabled={busy || !messages.length} on:click={reset}>Nova conversa</button></div>
      <div class="thread" bind:this={thread} aria-live="polite">
        {#if !messages.length}<div class="empty"><h2>Experimente uma conversa</h2><div class="suggestions">{#each (active?.engine === 'both' ? ['O que é Lógos e o que é ThinkIac?', 'O que é um recurso?'] : active?.engine === 'grace' ? ['O que é ThinkIac?', 'O que é Lógos?', 'O que é um recurso?'] : active?.engine === 'python' ? ['Hello!', 'My name is Alex.', 'Tell me a joke.'] : ['Olá!', 'Me chamo Gabriel', 'Quero criar um projeto', 'Hoje estou cansado']) as suggestion}<button disabled={busy || loading} on:click={() => { text = suggestion; send(); }}>{suggestion}</button>{/each}</div></div>{/if}
        {#each messages as message}<article class:user={message.role === 'user'}><small>{message.role === 'user' ? 'Você' : active?.name}</small><div>{message.content || 'Proposta de chamada de ferramenta'}</div>{#if message.tool_calls}<pre>{JSON.stringify(message.tool_calls, null, 2)}</pre>{/if}</article>{/each}
        {#if busy}<p role="status">Processando…</p>{/if}
      </div>
      <form on:submit|preventDefault={send}><label class="sr-only" for="message">Mensagem</label><input id="message" bind:value={text} maxlength="8000" placeholder="Escreva uma mensagem para testar…" disabled={busy || loading}/><button class="primary" disabled={busy || loading || !text.trim()}>Enviar</button></form>
      <p class="footnote">O chat usa a versão salva. Ferramentas externas não são executadas neste teste.</p>
    </section>
    <section class="inspector" aria-label="Inspeção do motor">
      {#if showTrainer}
        <h2>Treino guiado por LLM</h2>
        <p>Primeiro a LLM cria testes de aceitação estruturados. Depois gera a definição e o Both executa esses testes localmente antes de você aplicar qualquer mudança.</p>
        <label for="training-model">Modelo</label>
        <select id="training-model" bind:value={trainingModel} disabled={busy}>
          <option value="">Modelo ativo do Runtime</option>
          {#each trainingModels as model (model.id)}<option value={model.model}>{model.name || model.model}{model.provider ? ` · ${model.provider}` : ''}</option>{/each}
        </select>
        {#if !trainingModels.length}<p class="footnote">Não foi possível carregar o catálogo. Você ainda pode usar o modelo ativo do Runtime.</p>{/if}
        <label for="training-goal">O que este comportamento deve fazer?</label>
        <textarea id="training-goal" class="training-goal" bind:value={trainingGoal} maxlength="6000" placeholder="Ex.: atender dúvidas sobre entregas, pedir o número do pedido quando faltar e responder com linguagem objetiva." disabled={busy}></textarea>
        <div class="actions"><button class="primary" disabled={busy || !trainingGoal.trim()} on:click={train}>{busy ? 'Gerando…' : 'Criar testes e proposta'}</button></div>
        {#if training}
          <section class="training-result"><h3>Testes gerados {training.passed ? '· aprovados' : '· com falhas'}</h3>
          {#each training.tests as item}<div class:failed={!item.passed} class="test-case"><code>Você: {item.input}</code><span>Espera: “{item.expect.includes}”</span><span>Recebeu: “{item.actual}”</span></div>{/each}
          <p>Modelo usado: <code>{training.model || 'Runtime'}</code></p><button class="primary" disabled={!training.passed || busy} on:click={applyTraining}>Aplicar proposta ao editor</button></section>
        {/if}
      {:else if showEditor}
        <h2>Definição do comportamento</h2><p>Edite regras, condições, campos, tópicos e conhecimento. Salvar um novo id cria outro comportamento.</p>
        <label for="definition">Definição JSON</label><textarea id="definition" bind:value={editor} spellcheck="false" disabled={busy}></textarea>
        <div class="actions"><button class="primary" disabled={busy || loading} on:click={save}>Salvar comportamento</button><button disabled={busy} on:click={() => { editor = JSON.stringify(active, null, 2); }}>Restaurar editor</button></div>
        <details>
          <summary>Extensões JavaScript instaladas</summary>
          <p>Ative extensões para este bot. Edite os parâmetros de cada extensão em <code>extensions</code> no JSON.</p>
          {#if !extensions.length}<p>Nenhuma extensão instalada.</p>{/if}
          {#each extensions as extension (extension.id)}
            <label class="extension">
              <input type="checkbox" checked={Object.hasOwn(draft?.extensions || {}, extension.id)} disabled={busy || !draft || typeof draft !== 'object' || Array.isArray(draft)}
                on:change={event => toggleExtension(extension.id, event.currentTarget.checked)} />
              <span><code>{extension.id}</code>{#if extension.description}<small>{extension.description}</small>{/if}</span>
            </label>
          {/each}
        </details>
        <details><summary>Respostas JavaScript registradas</summary><p>{responses.join(', ')}</p><p>Associe uma regra com <code>"handler": "arithmetic.sum"</code>. Novos handlers são código local confiável, registrado via API ou anotação @register_response.</p></details>
      {:else}
        <h2>Por que respondeu assim?</h2>
        {#if trace}<div class="winner"><small>Proposta escolhida</small><strong>{trace.selected}</strong><span>{trace.elapsedMs} ms</span></div><h3>Candidatos</h3>{#each trace.candidates as candidate}<div class="candidate"><code>{candidate.id}</code><span>{candidate.score}</span></div>{/each}
          {#if trace.errors.length}<h3>Falhas dos módulos</h3><pre>{JSON.stringify(trace.errors, null, 2)}</pre>{/if}
          <details><summary>Entendimento</summary><pre>{JSON.stringify(trace.input, null, 2)}</pre></details><details open><summary>Memória</summary><pre>{JSON.stringify({ facts: memory.facts, topic: memory.topic, pending: memory.pending, turn: memory.turn, user: memory.user, facts_log: memory.facts_log, turns: memory.turns }, null, 2)}</pre></details>
        {:else}<p>Envie uma mensagem para inspecionar entendimento, propostas, escolha do árbitro e memória.</p>{/if}
      {/if}
    </section>
    {/if}
  </div>
  {/if}
</main>

<style>
  .workspace.structured-workspace { grid-template-columns: minmax(160px, 230px) minmax(0, 1fr); }
  .structured { grid-column: 2; min-width: 0; overflow: auto; padding: 1rem; }
  .structured h2, .structured p { margin: 0 0 .5rem; }
  .header-actions { display: flex; flex-wrap: wrap; gap: .5rem; }
  .extension{display:flex;align-items:center;gap:10px;color:var(--tk-text);overflow-wrap:anywhere}.training-goal{min-height:160px}.training-result{margin-top:24px;border-top:1px solid var(--tk-border);padding-top:4px}.test-case{display:flex;flex-direction:column;gap:5px;margin:10px 0;padding:10px;background:var(--tk-surface-2);border-left:3px solid #579c70;border-radius:var(--tk-radius-md);font-size:12px}.test-case.failed{border-left-color:#ca5c5c}.test-case span{color:var(--tk-muted)}select{width:100%;background:var(--tk-bg);border:1px solid var(--tk-border-hi);border-radius:var(--tk-radius-md);color:var(--tk-text);padding:12px}
  .extension input{width:auto;accent-color:var(--tk-accent)}
  .extension small{display:block;margin-top:4px}
  main[data-theme="dark"]{--tk-bg:#111111;--tk-surface:#181818;--tk-surface-2:#1f1f1f;--tk-border:rgba(255,255,255,.09);--tk-border-hi:rgba(255,255,255,.16);--tk-text:#f5f5f5;--tk-muted:#888888;--tk-muted-2:rgba(136,136,136,.5);--tk-accent:#f5f5f5;--tk-on-accent:#111111}
  main[data-theme="light"]{--tk-bg:#ffffff;--tk-surface:#f5f5f5;--tk-surface-2:#ececec;--tk-border:rgba(0,0,0,.10);--tk-border-hi:rgba(0,0,0,.18);--tk-text:#1a1a1a;--tk-muted:#666666;--tk-muted-2:rgba(0,0,0,.4);--tk-accent:#111111;--tk-on-accent:#ffffff}
  main{--tk-radius-md:8px;--tk-radius-lg:14px;--tk-font:'Ubuntu',system-ui,sans-serif;--tk-mono:'Ubuntu Mono',monospace}
  :global(body){margin:0}main{min-height:100dvh;background:var(--tk-bg);color:var(--tk-text);font-family:var(--tk-font);font-size:14px;box-sizing:border-box}header{display:flex;align-items:center;justify-content:space-between;padding:24px 28px;border-bottom:1px solid var(--tk-border);gap:16px}.brand{display:flex;align-items:center;gap:14px}h1{font-size:20px;margin:0;letter-spacing:-.4px}h2{font-size:15px;margin:0 0 12px}h3{font-size:13px;margin:24px 0 12px}p{color:var(--tk-muted);line-height:1.6;margin:6px 0}button,input,textarea{font:inherit;box-sizing:border-box}button{background:var(--tk-surface);border:1px solid var(--tk-border-hi);color:var(--tk-text);border-radius:var(--tk-radius-md);padding:9px 12px;cursor:pointer}button:hover{background:var(--tk-surface-2)}button:disabled{opacity:.45;cursor:default}button.primary{background:var(--tk-accent);color:var(--tk-on-accent)}button:focus-visible,input:focus-visible,textarea:focus-visible{outline:2px solid var(--tk-accent);outline-offset:3px}.workspace{display:grid;grid-template-columns:230px minmax(300px,1fr) 340px;min-height:calc(100dvh - 100px)}aside{padding:24px 16px;border-right:1px solid var(--tk-border)}.section-heading{display:flex;align-items:center;justify-content:space-between;margin-bottom:20px}.section-heading h2{margin:0}.bot{display:flex;flex-direction:column;gap:8px;width:100%;text-align:left;margin-bottom:10px;padding:14px}.chosen{border-color:var(--tk-accent);background:var(--tk-surface-2)}small{font-size:12px;color:var(--tk-muted)}.architecture{margin-top:36px;padding:12px 0;border-top:1px solid var(--tk-border)}.architecture h2{margin-top:16px}.architecture ol{padding-left:20px;line-height:2;color:var(--tk-muted)}.chat{display:flex;flex-direction:column;min-width:0;height:calc(100dvh - 102px);min-height:530px}.chat-heading{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:24px;border-bottom:1px solid var(--tk-border)}.chat-heading h2{margin-bottom:4px}.chat-heading button{flex-shrink:0}.thread{flex:1;overflow:auto;padding:24px;display:flex;flex-direction:column;gap:18px}.empty{margin:auto;text-align:center;max-width:410px;padding:20px 0}.empty h2{font-size:24px}.suggestions{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:24px}article{align-self:flex-start;max-width:90%;white-space:pre-wrap;line-height:1.65}article small{display:block;margin-bottom:7px}article.user{align-self:flex-end;background:var(--tk-surface-2);border:1px solid var(--tk-border);border-radius:var(--tk-radius-lg);padding:12px 16px}form{display:flex;gap:10px;padding:16px 24px 4px}input{width:100%;min-width:0;background:var(--tk-surface);border:1px solid var(--tk-border-hi);border-radius:var(--tk-radius-md);color:var(--tk-text);padding:14px}.footnote{font-size:11px;padding:5px 24px 15px}.inspector{padding:24px;border-left:1px solid var(--tk-border);background:var(--tk-surface);min-width:0}.winner{display:flex;flex-direction:column;gap:8px;padding:18px;background:var(--tk-surface-2);border-radius:var(--tk-radius-lg);margin-top:24px}.winner strong{font-family:var(--tk-mono);font-size:18px}.winner span{color:var(--tk-muted);font-size:12px}.candidate{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--tk-border)}code,pre,textarea{font-family:var(--tk-mono)}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;line-height:1.6}details{margin-top:24px}summary{cursor:pointer}label{display:block;margin:18px 0 8px;color:var(--tk-muted)}textarea{width:100%;min-height:420px;resize:vertical;border:1px solid var(--tk-border-hi);border-radius:var(--tk-radius-md);background:var(--tk-bg);color:var(--tk-text);font-size:12px;line-height:1.5;padding:12px}.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.alert{padding:12px 28px;background:var(--tk-surface-2);border-bottom:1px solid var(--tk-border);overflow-wrap:anywhere}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}@media(max-width:1150px){.workspace{grid-template-columns:190px minmax(280px,1fr)}.inspector{grid-column:1/-1;border-top:1px solid var(--tk-border)}.chat{height:75dvh}.inspector textarea{min-height:300px}}@media(max-width:640px){header{padding:18px;flex-wrap:wrap}.workspace{display:flex;flex-direction:column}aside{border-right:0;border-bottom:1px solid var(--tk-border);padding:16px}.architecture{display:none}.bot{padding:10px}.chat{height:75dvh}.chat-heading{padding:18px}.thread{padding:18px}.inspector{padding:18px}form{padding:12px 18px}.footnote{padding-left:18px}.brand p{font-size:12px}}
</style>
