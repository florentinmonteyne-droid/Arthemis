# AI Orchestrator

Application de bureau (Electron) qui fait travailler **Claude** et **Codex** ensemble sur tes projets, gratuitement avec tes abonnements existants (aucune clé API requise).

## Prérequis

1. **Node.js 18+** : https://nodejs.org
2. **Claude Code** (CLI d'Anthropic) :
   ```bash
   npm install -g @anthropic-ai/claude-code
   claude
   ```
   Connecte-toi une première fois avec ton abonnement Claude.
3. **Codex** (CLI d'OpenAI) :
   ```bash
   npm install -g @openai/codex
   codex
   ```
   Connecte-toi une première fois avec ton abonnement ChatGPT.

## Lancer l'application

```bash
npm install
npm start
```

## Créer un installateur (.exe / .dmg / .AppImage)

```bash
npm run dist
```
L'installateur est généré dans le dossier `dist/`.

## Utilisation

1. Décris ton projet dans le champ prévu.
2. Choisis le dossier où le projet doit être créé.
3. Lance : l'application demande à Claude de décomposer le projet en tâches,
   puis les distribue (analyse et relecture → Claude, code et tests → Codex).
4. Si « Valider chaque tâche » est coché, tu approuves chaque étape avant exécution.
5. Après chaque tâche de code, Claude relit le travail de Codex et corrige si besoin.

## Mémoire projet (technologie Obsidian)

Chaque projet possède un coffre de connaissances dans `.arthemis/memory/` : des notes
Markdown reliées entre elles par des liens `[[wiki]]`, exactement comme un coffre Obsidian.

- Types de notes : `project` (la description), `task` (une tâche du plan), `result`
  (ce que l'IA a fait), `review` (relectures de Claude), `decision` (décisions notées par les IA).
- Les IA sont invitées à y consigner leurs décisions importantes, liées aux notes concernées.
- L'interface affiche le graphe de ces notes (nœuds colorés par type, liens dessinés).
- Tu peux ouvrir le dossier `.arthemis/memory/` directement dans Obsidian : les liens
  `[[...]]` et le frontmatter YAML sont nativement compatibles.

Chaque note a un frontmatter YAML :

```yaml
---
id: 003-choix-de-sqlite
type: decision
title: Choix de SQLite pour le stockage
created: 2025-01-01T12:00:00.000Z
---
```

## Sécurité

- Le **mode autonome** ajoute `--dangerously-skip-permissions` (Claude) et `--full-auto` (Codex) :
  les IA écrivent des fichiers sans confirmation. À activer uniquement sur des dossiers de projet dédiés.
- Tout reste en local : aucune donnée ne transite par l'application elle-même.
