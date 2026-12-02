export function createRecipeLab(example, compile) {
  const baseline = compile(example.recipe);
  return {
    execute: baseline,
    describe: () => structuredClone(example),
    run(req) {
      const { recipe, input, outputs } = req.body ?? {};
      try {
        return (recipe === undefined ? baseline : compile(recipe))(input, outputs);
      } catch (error) {
        if (!(error instanceof TypeError)) throw error;
        return { status: 400, error: error.message };
      }
    },
  };
}
