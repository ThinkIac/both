import { consumer } from './lib/bot-catalog.js';
import { selectActivationContext } from './lib/activation-context.js';

/** @register_hook both:activation-context */
export function activationContext({ intent } = {}) {
  return { botContext: selectActivationContext(intent) };
}

/** @register module both */
export function bothModule() {
  return { resources: { bot: consumer('bot'), 'bot-context': consumer('bot-context') } };
}
