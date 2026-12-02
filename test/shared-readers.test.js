import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeInput, understand } from '../lib/understanding.js';
import { readFacts } from '../lib/fact-reader.js';
import { createMemory } from '../lib/memory.js';
import { arbitrate } from '../lib/arbiter.js';

test('shared normalizer expands chat speech and contractions and marks the asking clause', () => {
  const read = normalizeInput("Sooo idk, but cn u tell me whats next?");
  assert.equal(read.clean, 'soo i do not know, but can you tell me what is next?');
  assert.deepEqual(read.clauses, ['soo i do not know', 'can you tell me what is next']);
  assert.equal(read.focus, 1);
});

test('automatic fact readers store explicit user and third-person facts but not questions', () => {
  const memory = createMemory();
  for (const line of ['My name is Sam', 'I am 34 years old', 'I am allergic to nuts and milk', 'My son is 7 years old']) {
    const input = understand(line, {}, memory); readFacts(input, memory);
  }
  assert.deepEqual(memory.user, { name: 'sam', age: 34, allergies: ['nuts', 'milk'] });
  assert.deepEqual(memory.others, [{ who: 'son', age: 7 }]);
  const before = structuredClone(memory.user);
  const question = understand('Am I 35 years old?', {}, memory); readFacts(question, memory);
  assert.deepEqual(memory.user, before);
});

test('arbiter treats pronoun-only variants as an earlier repeated answer', () => {
  const candidates = [
    { id: 'same', priority: 100, text: 'Stay with her.' },
    { id: 'fresh', priority: 90, text: 'Try another option.' },
  ];
  const input = { text: 'what now', normalized: 'what now', tokens: ['what', 'now'], topics: [] };
  const memory = { turns: [{ user: 'earlier', bot: 'Stay with him.' }] };
  assert.equal(arbitrate(candidates, input, memory).winner.id, 'fresh');
});
