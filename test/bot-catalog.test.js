import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consumer, listResources } from '../lib/bot-catalog.js';
import { garry } from '../../chess/bot.js';

test('package declarations publish, replace, roll back and retire independently', async () => {
  const bots = consumer('bot');
  const contexts = consumer('bot-context');
  const initial = await bots.prepare([{ handler: garry }], { package: 'chess' });
  const context = await contexts.prepare([{ handler: () => ({ id: 'shell-guide', botId: 'grace', text: 'Guia' }) }], { package: 'shell' });
  await initial.commit(); await context.commit();
  assert.equal(listResources('bot')[0].name, 'Garry');
  assert.equal(listResources('bot-context')[0].botId, 'grace');
  const replacement = await bots.prepare([{ handler: () => ({ id: 'chess', name: 'novo' }) }], { package: 'chess' });
  await replacement.commit(); await replacement.rollback();
  assert.equal(listResources('bot')[0].name, 'Garry');
  await initial.dispose(); await context.dispose();
  assert.deepEqual(listResources('bot'), []);
});
