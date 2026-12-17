const fs = require('fs');
const path = require('path');

const NOTE_TYPES = ['project', 'task', 'result', 'review', 'decision'];

function slugify(text) {
  return (
    String(text)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'note'
  );
}

function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { meta: {}, body: raw };
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx > 0) meta[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return { meta, body: raw.slice(match[0].length) };
}

class Vault {
  constructor(projectDir) {
    this.dir = path.join(projectDir, '.arthemis', 'memory');
  }

  ensure() {
    fs.mkdirSync(this.dir, { recursive: true });
  }

  reserveId(title) {
    const count = fs.existsSync(this.dir)
      ? fs.readdirSync(this.dir).filter((f) => f.endsWith('.md')).length
      : 0;
    return `${String(count + 1).padStart(3, '0')}-${slugify(title)}`;
  }

  createNote({ type, title, content = '', links = [] }) {
    this.ensure();
    const id = this.reserveId(title);
    const wikiLinks = links.map((l) => `[[${l}]]`).join(' ');
    const body = [content.trim(), wikiLinks].filter(Boolean).join('\n\n');
    const frontmatter = [
      '---',
      `id: ${id}`,
      `type: ${type}`,
      `title: ${title.replace(/\r?\n/g, ' ')}`,
      `created: ${new Date().toISOString()}`,
      '---',
      '',
    ].join('\n');
    fs.writeFileSync(path.join(this.dir, `${id}.md`), frontmatter + body + '\n', 'utf8');
    return id;
  }

  appendToNote(id, text) {
    const file = path.join(this.dir, `${id}.md`);
    if (!fs.existsSync(file)) return false;
    fs.appendFileSync(file, `\n\n${text.trim()}\n`, 'utf8');
    return true;
  }

  listNotes() {
    if (!fs.existsSync(this.dir)) return [];
    const notes = [];
    for (const file of fs.readdirSync(this.dir)) {
      if (!file.endsWith('.md')) continue;
      const raw = fs.readFileSync(path.join(this.dir, file), 'utf8');
      const { meta, body } = parseFrontmatter(raw);
      const links = [...body.matchAll(/\[\[([^\]\[\n|#]+)\]\]/g)].map((m) => m[1].trim());
      notes.push({
        id: meta.id || file.replace(/\.md$/, ''),
        type: NOTE_TYPES.includes(meta.type) ? meta.type : 'decision',
        title: meta.title || file.replace(/\.md$/, ''),
        created: meta.created || '',
        excerpt: body.replace(/\[\[([^\]]+)\]\]/g, '$1').trim().slice(0, 200),
        links,
      });
    }
    return notes.sort((a, b) => a.id.localeCompare(b.id));
  }

  graph() {
    const notes = this.listNotes();
    const byId = new Map();
    const byTitle = new Map();
    for (const note of notes) {
      byId.set(note.id, note);
      byTitle.set(note.title.toLowerCase(), note);
    }
    const resolve = (link) => byId.get(link) || byTitle.get(link.toLowerCase());

    const nodes = notes.map((n) => ({ id: n.id, label: n.title, type: n.type }));
    const seen = new Set();
    const edges = [];
    for (const note of notes) {
      for (const link of note.links) {
        const target = resolve(link);
        if (!target || target.id === note.id) continue;
        const key = [note.id, target.id].sort().join('::');
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push({ source: note.id, target: target.id });
      }
    }
    return { nodes, edges };
  }

  export() {
    return { notes: this.listNotes(), graph: this.graph() };
  }
}

module.exports = { Vault, NOTE_TYPES };
