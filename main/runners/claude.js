const { runCli } = require('./cli');

/**
 * Runner pour Claude Code (CLI officielle d'Anthropic).
 * Authentification par abonnement : `claude` puis se connecter une première fois.
 */
function claudeRunner(onChunk) {
  return {
    name: 'claude',
    label: 'Claude',
    async run({ prompt, cwd, fullAuto }) {
      const args = ['-p', prompt];
      if (fullAuto) args.push('--dangerously-skip-permissions');
      const { output } = await runCli('claude', args, cwd, onChunk);
      return output;
    },
  };
}

module.exports = { claudeRunner };
