import test from 'node:test';
import assert from 'node:assert/strict';
import { BotEngine } from '../lib/engine.js';
import { ResponseRegistry } from '../lib/registry.js';
import { pick } from '../lib/composer.js';
import { anEarlierTurn, aPastThatIsNotThere } from '../lib/conversation-history.js';
import { arbitrate } from '../lib/arbiter.js';

test('dynamic response pools avoid adjacent repeats across a long conversation', async () => {
  const bot = new BotEngine({id:'pool',name:'Pool',rules:[{id:'answer',response:['Primeira resposta.', 'Segunda resposta.']} ]},new ResponseRegistry());
  let memory, previous;
  for (let i = 0; i < 30; i++) {
    const result = await bot.respond('Continue', memory);
    assert.notEqual(result.message.content, previous);
    previous = result.message.content; memory = result.memory;
  }
});
test('pool retains a valid opening and never invents an earlier conversation', () => {
  assert.equal(pick(['Welcome back.', 'Long one? Rest now.', 'Hello.'], {turns:[]}, 'hello'), 'Hello.');
  assert.equal(pick(['Only option'], {turns:[]}), 'Only option');
  assert.equal(anEarlierTurn({turns:[null,{user:'same'}]}, 'same'), false);
  assert.equal(aPastThatIsNotThere('Walk before you are back.',{turns:[]}), false);
  assert.equal(aPastThatIsNotThere('Good to hear.',{turns:[]},'carry on'), true);
  assert.equal(aPastThatIsNotThere('Good to hear.',{turns:[]},'we booked a holiday'), false);
});
test('pronoun changes cannot hide a pool reply already said', () => {
  assert.equal(pick(['Stay with her.', 'Try a different option.'], {turns:[{user:'news',bot:'Stay with him.'}]},'news'), 'Try a different option.');
});
test('arbitration rejects an invented past after a claim but preserves safety', () => {
  const candidates=[{id:'return',priority:1000,text:'Welcome back.',takesAsItComes:true},{id:'open',priority:100,text:'Hello.'}];
  const input={text:'hello',normalized:'hello',tokens:['hello'],topics:[]};
  assert.equal(arbitrate(candidates,input,{turns:[]}).winner.id,'open');
  candidates[0].priority=9000;
  assert.equal(arbitrate(candidates,input,{turns:[]}).winner.id,'return');
  candidates[0].priority=1000;
  assert.equal(arbitrate(candidates,input,{turns:[{user:'earlier',bot:'Hello.'}]}).winner.id,'return');
});

test('history decorator declines opening turns and forwards reader arguments afterwards', async () => {
  const { onlyWithAnEarlierTurn, theEarlierLinesThat, theLinesBefore } = await import('../lib/conversation-history.js');
  let calls = 0;
  const guarded = onlyWithAnEarlierTurn((memory, value) => { calls++; return value; });
  assert.equal(guarded({turns:[null]}, 'value'), null);
  assert.equal(calls, 0);
  const memory = {turns:[{user:'the job'}, {user:'another job'}]};
  assert.equal(guarded(memory, 'value'), 'value');
  assert.equal(calls, 1);
  assert.deepEqual(theEarlierLinesThat(memory, /job/g), ['the job', 'another job']);
  assert.deepEqual(theLinesBefore(memory, 0), ['the job', 'another job']);
});
