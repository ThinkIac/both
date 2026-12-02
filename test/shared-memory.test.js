import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemory, rememberFact, keepFact, rememberOther, forget, recent, lastUser, lastBot, lastModule } from '../lib/memory.js';
import { withoutFiller, withoutTheEndShrug, withoutTheShrug } from '../lib/filler.js';
import { withName, doubted, saidAgain } from '../lib/composer.js';
import { understand } from '../lib/understanding.js';
test('history readers work with standalone ModuleRuntime turns and legacy chat history', () => {
  const memory = { turns: [{ user: 'one', bot: 'first', module: 'a' }, { user: 'two', bot: 'second', module: 'b' }] };
  assert.equal(lastUser(memory), 'two'); assert.deepEqual(lastUser(memory, 2), ['one', 'two']);
  assert.equal(lastBot(memory), 'second'); assert.equal(lastModule(memory), 'b');
  assert.deepEqual(recent(null), []);
  assert.equal(lastUser({ history: [{ role: 'user', content: 'legacy' }] }), 'legacy');
});
test('facts accumulate lists, replace scalars, correct tastes and merge owned things', () => {
  const m = createMemory();
  keepFact(m, 'allergies', ['nuts', 'milk']); keepFact(m, 'allergies', ['nuts', 'eggs']);
  assert.deepEqual(m.user.allergies, ['nuts', 'milk', 'eggs']);
  keepFact(m, 'owns', { car: 'fiesta' }); keepFact(m, 'owns', { phone: 'pixel' });
  assert.deepEqual(m.user.owns, { car: 'fiesta', phone: 'pixel' });
  keepFact(m, 'tastes', { thing: 'cats', how: 'yes' }); keepFact(m, 'tastes', { thing: 'Cats', how: 'no' });
  assert.deepEqual(m.user.tastes, [{ thing: 'cats', how: 'no' }]);
  assert.deepEqual(forget(m, 'allergies', 'NUTS'), ['nuts']);
  assert.deepEqual(m.user.allergies, ['milk', 'eggs']);
});
test('another person and a future birthday do not overwrite the current age', () => {
  const m = createMemory();
  rememberOther(m, { who: 'son', name: 'Sam', age: 7 });
  rememberOther(m, { who: 'son', name: 'Sam', age: 8, turns: 'june' });
  rememberOther(m, { who: 'son', name: 'Jess', age: 4 });
  assert.equal(m.others.length, 2); assert.equal(m.others[0].age, 7); assert.equal(m.others[0].to_come, 8);
  rememberOther(m, { name: 'Jess', age: 5 }); assert.equal(m.others[1].age, 5);
  assert.deepEqual(m.user, {});
});
test('plans correct dates and do not store an asked question as a plan', () => {
  const m = createMemory();
  keepFact(m, 'plans', 'my brother is coming in june lol');
  keepFact(m, 'plans', 'my brother is coming in july');
  keepFact(m, 'plans', 'know about saving', 'what do i need to know about saving?');
  assert.deepEqual(m.user.plans, ['my brother is coming in july']);
});
test('pet retraction keeps the reason and only removes the named animal', () => {
  const m = createMemory();
  m.user.pets = [{ animal: 'cat', name: 'Milly' }, { animal: 'dog', name: 'Rex' }];
  forget(m, 'pets', 'rex', 'died');
  assert.deepEqual(m.user.pets, [{ animal: 'cat', name: 'Milly' }]);
  assert.equal(m.user.pets_gone[0].gone, 'died');
});
test('filler readers preserve meaningful tails and remove only their designated fillers', () => {
  assert.equal(withoutFiller('im veggie tho'), 'im veggie');
  assert.equal(withoutFiller('my knee is bad as well'), 'my knee is bad as well');
  assert.equal(withoutTheEndShrug('how old is my son by the way?'), 'how old is my son');
  assert.equal(withoutTheShrug('what can i actually do'), 'what can i do');
});
test('a name only decorates an answer on the turn it was given', () => {
  const m = createMemory(); rememberFact(m, 'name', 'sam');
  assert.equal(withName('Bristol — nice.', m), 'Hi Sam. Bristol — nice.');
  m.turns.push({ user: 'hello', bot: 'hi' });
  assert.equal(withName('Bristol — nice.', m), 'Bristol — nice.');
  assert.equal(doubted('i dont think i passed'), true);
  assert.equal(doubted('i cant believe i passed'), false);
  assert.equal(saidAgain('Stay with him'), saidAgain('Stay with her'));
});
test('new subject before a pronoun stops inherited references, while a tool acting on it does not', () => {
  const definition = { topics: { job: ['job'], cleaning: ['vinegar'] }, entities: { thing: ['sofa'], person: ['mum'] } };
  const m = createMemory(); m.topic = 'cleaning'; m.understood = understand('sofa', definition, m);
  const own = understand('i bought a new job and hate it', definition, m);
  assert.equal(own.refs.it, null); assert.equal(own.followup, false);
  const on = understand('my mum spilled wine on it', definition, m);
  assert.equal(on.refs.it, 'sofa'); assert.equal(on.followup, true);
});
test('placeholder it does not refer to the old thing but an object in the clause does', () => {
  const m = createMemory(); m.topic = 'sleep'; m.understood = { entities: [{ type: 'thing', text: 'bed', at: 0 }] };
  assert.equal(understand('is it ok to run every day', {}, m).refs.it, null);
  assert.equal(understand('is it ok to use it in the rain', {}, m).refs.it, 'bed');
});
