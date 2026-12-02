import { createRecipeLab } from './recipe-lab.js';

export function createStructuredBot(definition, example, compile) {
  function compileForBot(recipe) {
    const run = compile(recipe);
    return (input, outputs) => ({ ...run(input, outputs), bot: definition.id });
  }
  return createRecipeLab({ ...example, bot: definition }, compileForBot);
}
