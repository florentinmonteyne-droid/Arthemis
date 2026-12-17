const { claudeRunner } = require('./runners/claude');
const { codexRunner } = require('./runners/codex');
const { Vault } = require('./memory/vault');

const ROLE_AGENTS = {
  analyse: 'claude',
  architecture: 'claude',
  code: 'codex',
  test: 'codex',
  relecture: 'claude',
  autre: 'codex',
};

const MEMORY_INSTRUCTIONS = [
  'Mémoire projet : le dossier .arthemis/memory contient des notes Markdown reliées entre elles',
  'par des liens [[id-titre]] (comme dans Obsidian). Consulte-les si besoin de contexte.',
  "Avant de terminer, enregistre tes décisions importantes dans une nouvelle note de ce dossier,",
  'avec un frontmatter identique aux notes existantes (id, type: decision, title, created) et des liens',
  '[[...]] vers les notes concernées. Une décision par note.',
].join('\n');

function agentForRole(role) {
  return ROLE_AGENTS[role] || ROLE_AGENTS.autre;
}

function extractJson(text) {
  const start = text.search(/[[{]/);
  if (start === -1) return null;
  for (let end = text.length; end > start; end--) {
    const slice = text.slice(start, end);
    try {
      return JSON.parse(slice);
    } catch (_) {
      /* on continue */
    }
  }
  return null;
}

class Orchestrator {
  constructor(emit) {
    this.emit = emit;
    this.cancelled = false;
    this.pendingApproval = null;
    this.vault = null;
    this.projectNoteId = null;
  }

  initVault(projectDir, description) {
    this.vault = new Vault(projectDir);
    this.projectNoteId = this.vault.createNote({
      type: 'project',
      title: description.trim().split(/\r?\n/)[0].slice(0, 60) || 'Projet',
      content: `# Description du projet\n\n${description.trim()}`,
    });
  }

  log(agent, line) {
    this.emit({ type: 'log', agent, line });
  }

  taskStatus(task, status) {
    task.status = status;
    this.emit({ type: 'task-status', id: task.id, status });
  }

  cancel() {
    this.cancelled = true;
    if (this.pendingApproval) {
      this.pendingApproval.resolve(false);
      this.pendingApproval = null;
    }
  }

  approve() {
    if (this.pendingApproval) {
      this.pendingApproval.resolve(true);
      this.pendingApproval = null;
    }
  }

  async askApproval(task) {
    this.emit({ type: 'approval-requested', id: task.id, title: task.title });
    const ok = await new Promise((resolve) => {
      this.pendingApproval = { resolve };
    });
    this.emit({ type: 'approval-resolved', id: task.id, approved: ok });
    return ok;
  }

  async runAgent(agent, prompt, cwd, fullAuto) {
    const runner = agent === 'claude' ? claudeRunner : codexRunner;
    const instance = runner((line) => this.log(agent, line));
    return instance.run({ prompt, cwd, fullAuto });
  }

  async plan(description, cwd, fullAuto) {
    this.emit({ type: 'phase', phase: 'plan' });
    const prompt = [
      'Tu es un chef de projet. Décompose le projet suivant en tâches ordonnées.',
      'Réponds UNIQUEMENT avec un tableau JSON, sans autre texte, au format exact :',
      '[{"id":1,"title":"...","role":"analyse|architecture|code|test|relecture|autre","details":"..."}]',
      '',
      `Projet : ${description}`,
      '',
      'Le rôle indique qui fait la tâche : analyse et relecture sont faites par Claude,',
      'code et test par Codex. Prévois 3 à 8 tâches maximum.',
    ].join('\n');

    const output = await this.runAgent('claude', prompt, cwd, fullAuto);
    const parsed = extractJson(output);
    const tasks = Array.isArray(parsed) ? parsed : parsed && parsed.tasks;
    if (!Array.isArray(tasks) || tasks.length === 0) {
      throw new Error('Impossible de récupérer un plan JSON valide depuis Claude.\n' + output.slice(-1000));
    }
    return tasks.map((t, i) => ({
      id: t.id || i + 1,
      title: t.title || `Tâche ${i + 1}`,
      role: t.role || 'autre',
      details: t.details || '',
      agent: agentForRole(t.role),
      status: 'todo',
    }));
  }

  createTaskNotes(tasks) {
    if (!this.vault) return;
    for (const task of tasks) {
      task.noteId = this.vault.createNote({
        type: 'task',
        title: task.title,
        links: [this.projectNoteId],
        content: `Rôle : ${task.role}\nAgent : ${task.agent}\n\n${task.details}`.trim(),
      });
    }
  }

  async execute(tasks, description, cwd, options) {
    const { fullAuto, requireApproval, maxReviewLoops } = options;

    for (const task of tasks) {
      if (this.cancelled) return;
      this.taskStatus(task, 'in_progress');
      this.emit({ type: 'phase', phase: 'execute', id: task.id });

      if (requireApproval && !(await this.askApproval(task))) {
        this.taskStatus(task, 'skipped');
        continue;
      }

      const prompt = [
        `Tu travailles dans le dossier : ${cwd}`,
        `Projet global : ${description}`,
        '',
        `Ta tâche (${task.role}) : ${task.title}`,
        task.details ? `Détails : ${task.details}` : '',
        '',
        'Réalise cette tâche directement dans le dossier (crée/modifie les fichiers nécessaires),',
        'puis résume en quelques lignes ce que tu as fait.',
        '',
        MEMORY_INSTRUCTIONS,
      ].join('\n');

      try {
        const output = await this.runAgent(task.agent, prompt, cwd, fullAuto);
        if (this.vault && task.noteId) {
          this.vault.createNote({
            type: 'result',
            title: `Résultat : ${task.title}`,
            links: [task.noteId],
            content: String(output).slice(0, 2000),
          });
        }
        this.taskStatus(task, 'done');
      } catch (err) {
        this.emit({ type: 'log', agent: 'system', line: String(err.message || err) });
        this.taskStatus(task, 'failed');
        continue;
      }

      if (this.cancelled) return;

      if (task.role === 'code') {
        await this.reviewLoop(task, description, cwd, fullAuto, maxReviewLoops);
      }
    }
  }

  async reviewLoop(task, description, cwd, fullAuto, maxLoops) {
    for (let i = 0; i < maxLoops; i++) {
      if (this.cancelled) return;
      this.emit({ type: 'phase', phase: 'review', id: task.id, loop: i + 1 });

      const reviewPrompt = [
        `Tu es relecteur de code. Le projet "${description}" se trouve dans : ${cwd}`,
        `La tâche de code vient d'être réalisée : "${task.title}".`,
        'Relis les fichiers concernés. Si tout est correct, réponds exactement : OK',
        'Sinon, liste les problèmes et corrige-les directement dans les fichiers,',
        'puis termine par une ligne "CORRECTIONS: <résumé>".',
        '',
        MEMORY_INSTRUCTIONS,
      ].join('\n');

      try {
        const output = await this.runAgent('claude', reviewPrompt, cwd, fullAuto);
        if (this.vault && task.noteId) {
          this.vault.createNote({
            type: 'review',
            title: `Relecture : ${task.title} (boucle ${i + 1})`,
            links: [task.noteId],
            content: String(output).slice(0, 2000),
          });
        }
        if (/^\s*OK\s*$/m.test(output) || /CORRECTIONS:/i.test(output) === false) {
          this.emit({ type: 'log', agent: 'system', line: 'Relecture : validée.' });
          return;
        }
        this.emit({ type: 'log', agent: 'system', line: 'Relecture : corrections appliquées, nouvelle itération.' });
      } catch (err) {
        this.emit({ type: 'log', agent: 'system', line: `Relecture en échec : ${err.message}` });
        return;
      }
    }
  }

  async start({ projectDir, description, fullAuto, requireApproval, maxReviewLoops }) {
    this.cancelled = false;
    try {
      this.initVault(projectDir, description);
      const tasks = await this.plan(description, projectDir, fullAuto);
      this.createTaskNotes(tasks);
      this.emit({ type: 'plan', tasks });
      await this.execute(tasks, description, projectDir, {
        fullAuto,
        requireApproval,
        maxReviewLoops: maxReviewLoops || 2,
      });
      this.emit({ type: 'done' });
    } catch (err) {
      this.emit({ type: 'error', message: String(err.message || err) });
    }
  }
}

module.exports = { Orchestrator };
