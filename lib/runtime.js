import { readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const priority = value => typeof value === 'number' && Number.isFinite(value) ? value : 0;
// Installed modules are trusted code. Definitions never import paths or evaluate code.
export async function loadModules(directory) {
  const modules = [], errors = [];
  for (const file of (await readdir(directory)).filter(file => /\.(mjs|js)$/.test(file)).sort()) {
    try { modules.push({ name: file.replace(/\.(mjs|js)$/, ''), ...await import(pathToFileURL(join(directory, file)).href) }); }
    catch (error) { errors.push({ module: file, phase: 'load', error: error.message }); }
  }
  return { modules, errors };
}

/** JavaScript implementation of the observe/respond/choose/after runtime contract. */
export class ModuleRuntime {
  constructor(modules = [], { fallback = 'Olá!', choose } = {}) {
    const names = new Set();
    this.modules = modules.map(module => {
      if (!module.name || names.has(module.name)) throw new Error('Módulos precisam de nomes únicos.');
      names.add(module.name);
      return { ...module, priority: priority(module.PRIORITY ?? module.priority) };
    }).sort((a, b) => b.priority - a.priority || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    this.choose = choose || this.modules.find(module => module.name === 'arbiter')?.choose;
    this.fallback = fallback;
  }
  async turn(text, memory = {}, context = {}) {
    const state = structuredClone(memory), errors = [], candidates = [], copies = [], deferrals = [];
    const turns = structuredClone(Array.isArray(state.turns) ? state.turns : []);
    const call = async (module, phase, args) => {
      try { return await module[phase](...args); }
      catch (error) { errors.push({ module: module.name, phase, error: error.message }); }
    };
    for (const module of this.modules) if (typeof module.observe === 'function') {
      await call(module, 'observe', [text, state, context]);
      state.turns = structuredClone(turns);
    }
    for (const module of this.modules) if (typeof module.respond === 'function') {
      const mine = structuredClone(state);
      const answer = await call(module, 'respond', [text, mine, context]);
      const proposal = typeof answer === 'string' ? { text: answer } : answer;
      if (!proposal || typeof proposal !== 'object' || !(typeof proposal.text === 'string' && proposal.text.trim() || proposal.tool)) continue;
      const { ANSWERS = [], ANSWERS_INSTEAD = [], TAKES_AS_IT_COMES } = module;
      let takesAsItComes = false;
      const declarations = {};
      for (const hook of ["CLAIMS_INSTEAD", "ASKS_ABOUT_THE_CHAT"]) {
        if (typeof module[hook] === "function") declarations[hook] = Boolean(await call(module, hook, [text, structuredClone(state)]));
      }
      const defersTo = [];
      if (typeof module.DEFERS_TO === "function") {
        // Reply-dependent tests run after all proposals exist. Functions stay outside candidates.
        declarations.defer = module.DEFERS_TO;
      }
      if (typeof TAKES_AS_IT_COMES === 'function') {
        try { takesAsItComes = Boolean(await TAKES_AS_IT_COMES(text, structuredClone(mine))); }
        catch (error) { errors.push({ module: module.name, phase: 'takes', error: error.message }); }
      }
      candidates.push({ ...proposal, id: proposal.id || module.name, module: module.name, priority: module.priority, answers: proposal.answers || ANSWERS, takesAsItComes, answersInstead: ANSWERS_INSTEAD, claimsInstead: declarations.CLAIMS_INSTEAD || false, asksAboutChat: declarations.ASKS_ABOUT_THE_CHAT || false, defersTo, reply: proposal.text || null });
      mine.turns = structuredClone(turns);
      copies.push(mine);
      if (declarations.defer) deferrals.push({ index: candidates.length - 1, module, test: declarations.defer });
    }
    for (const { index, module, test } of deferrals) {
      for (const candidate of candidates) {
        if (candidate === candidates[index] || candidate.priority < 0 || candidate.answersInstead?.length) continue;
        try { if (await test(candidate.reply || '', text)) candidates[index].defersTo.push(candidate.module); }
        catch (error) { errors.push({ module: module.name, phase: 'DEFERS_TO', error: error.message }); }
      }
    }
    let index = 0;
    if (candidates.length > 1 && typeof this.choose === 'function') {
      try {
        const picked = await this.choose(text, structuredClone(state), structuredClone(candidates), context);
        if (Number.isInteger(picked) && picked >= 0 && picked < candidates.length) index = picked;
        else if (picked && typeof picked === 'object') {
          const found = candidates.findIndex(candidate => candidate.module === picked.module);
          if (found >= 0) index = found;
        }
      } catch (error) { errors.push({ module: 'arbiter', phase: 'choose', error: error.message }); }
    }
    const winner = candidates[index] || { id: 'fallback', module: null, text: this.fallback, reply: this.fallback, kind: 'fallback' };
    const committed = candidates.length ? copies[index] : state;
    for (const module of this.modules) if (typeof module.after === 'function') {
      await call(module, 'after', [text, winner.text || '', committed, context]);
      committed.turns = structuredClone(turns);
    }
    committed.turns = [...turns, { user: text, bot: winner.text || null, module: winner.module }];
    return { reply: winner.text || null, module: winner.module, winner, candidates, memory: committed, errors };
  }
  async reply(text, memory, context) { return (await this.turn(text, memory, context)).reply; }
}
