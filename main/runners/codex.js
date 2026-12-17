const { runCli } = require('./cli');

/**
 * Runner pour Codex (CLI officielle d'OpenAI).
 * Authentification par abonnement : `codex` puis se connecter une première fois.
 */
function codexRunner(onChunk) {
  return {
    name: 'codex',
    label: 'Codex',
    async run({ prompt, cwd, fullAuto }) {
      const args = ['exec', prompt];
      if (fullAuto) args.push('--full-auto');
      const { output } = await runCli('codex', args, cwd, onChunk);
      return output;
    },
  };
}

module.exports = { codexRunner };
