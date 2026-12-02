<script>
  import { onMount } from 'svelte';

  const presets = { both: 'Bloqueios de projeto', chess: 'Revisão de xadrez' };
  export let botId = '';
  let preset = botId || 'both';
  let baselineRecipe = '';
  let recipe = '', input = '', components = {}, selected = {};
  let result = null, busy = false, ready = false, error = '';
  $: outputNames = declaredOutputs(recipe);

  function declaredOutputs(source) {
    try { return Object.keys(JSON.parse(source)?.outputs ?? {}); }
    catch { return []; }
  }

  async function request(path, body) {
    const response = await fetch(`/${preset}/api/recipes${path}`, body === undefined ? { cache: 'no-store' } : {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok || data.error) throw new Error(data.error || 'O laboratório está indisponível.');
    return data;
  }

  async function load() {
    busy = true;
    ready = false;
    error = '';
    result = null;
    try {
      const data = await request('');
      baselineRecipe = recipe = JSON.stringify(data.recipe, null, 2);
      input = JSON.stringify(data.input, null, 2);
      components = data.components;
      selected = {};
      ready = true;
    } catch (failure) { error = failure.message; }
    finally { busy = false; }
  }

  async function run() {
    busy = true;
    error = '';
    result = null;
    try {
      result = await request('/run', {
        ...(recipe !== baselineRecipe && { recipe: JSON.parse(recipe) }), input: JSON.parse(input),
        outputs: outputNames.filter(id => !Object.hasOwn(selected, id) || selected[id]),
      });
    } catch (failure) { error = failure.message; }
    finally { busy = false; }
  }

  onMount(() => { load(); });
</script>

<section aria-label="Laboratório de receitas" aria-busy={busy}>
  <div class="controls">
    {#if !botId}<label>Preset
      <select bind:value={preset} on:change={load} disabled={busy}>
        {#each Object.entries(presets) as [id, label]}<option value={id}>{label}</option>{/each}
      </select>
    </label>{/if}
    <button type="button" on:click={load} disabled={busy}>Restaurar exemplo</button>
  </div>
  {#if busy}<p role="status">Processando…</p>{/if}
  {#if error}<p role="alert">{error}</p>{/if}
  {#if ready}
    <form on:submit|preventDefault={run}>
      <div class="editors">
        <label>Receita JSON<textarea bind:value={recipe} rows="18" spellcheck="false" disabled={busy}></textarea></label>
        <label>Entrada JSON<textarea bind:value={input} rows="18" spellcheck="false" disabled={busy}></textarea></label>
      </div>
      <details><summary>Componentes disponíveis</summary><pre>{JSON.stringify(components, null, 2)}</pre></details>
      <fieldset>
        <legend>Saídas solicitadas</legend>
        {#each outputNames as id (id)}
          <label><input type="checkbox" disabled={busy} checked={!Object.hasOwn(selected, id) || selected[id]}
            on:change={event => selected = { ...selected, [id]: event.currentTarget.checked }} /> {id}</label>
        {/each}
      </fieldset>
      <button type="submit" disabled={busy}>Executar receita</button>
    </form>
  {/if}
  {#if result}
    <section class="result" aria-live="polite">
      <h2>Saídas</h2>
      {#if botId && typeof result.outputs.comment === 'string'}
        <p class="comment">{result.outputs.comment}</p>
        <details><summary>Saídas em JSON</summary><pre>{JSON.stringify(result.outputs, null, 2)}</pre></details>
      {:else}
        <pre>{JSON.stringify(result.outputs, null, 2)}</pre>
      {/if}
      <details><summary>Rastro de execução</summary><pre>{JSON.stringify(result.trace, null, 2)}</pre></details>
    </section>
  {/if}
</section>

<style>
  section { min-width: 0; padding: clamp(1rem, 3vw, 2rem); }
  .result { padding-inline: 0; }
  .comment { font-size: 1.1rem; line-height: 1.55; overflow-wrap: anywhere; }
  .controls, fieldset { display: flex; flex-wrap: wrap; align-items: end; gap: .75rem; }
  .editors { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr)); gap: 1rem; margin-block: 1rem; }
  .editors label { display: grid; min-width: 0; gap: .5rem; }
  textarea, pre { font-family: var(--tk-mono); background: var(--tk-surface); }
  textarea, select, button, fieldset, pre { border: 1px solid var(--tk-border-hi); border-radius: var(--tk-radius-md); padding: .65rem .8rem; }
  textarea, select, button { box-sizing: border-box; color: var(--tk-text); }
  textarea { width: 100%; resize: vertical; }
  select, button { font: inherit; background: var(--tk-surface-2); }
  fieldset { margin: 1rem 0; min-width: 0; }
  button[type='submit'] { background: var(--tk-accent); color: var(--tk-on-accent); }
  button:disabled { opacity: .5; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; }
  summary, button { cursor: pointer; }
</style>
