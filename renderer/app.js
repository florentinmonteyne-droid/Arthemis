const el = (id) => document.getElementById(id);

let running = false;
let currentProjectDir = '';

const typeColors = {
  project: '#6c8cff',
  task: '#e0a83a',
  result: '#3fb96f',
  review: '#b06cd9',
  decision: '#e05252',
};

const statusLabels = {
  todo: 'À faire',
  in_progress: 'En cours',
  done: 'Terminée',
  failed: 'Échec',
  skipped: 'Ignorée',
};

function logLine(agent, line) {
  const pre = el('logOutput');
  const span = document.createElement('span');
  span.className = `log-${agent}`;
  span.textContent = `[${agent}] ${line}\n`;
  pre.appendChild(span);
  pre.scrollTop = pre.scrollHeight;
}

function renderTasks(tasks) {
  const ul = el('taskList');
  ul.innerHTML = '';
  tasks.forEach((task) => {
    const li = document.createElement('li');
    li.id = `task-${task.id}`;
    li.className = `status-${task.status}`;

    const agent = document.createElement('span');
    agent.className = 'task-agent';
    agent.textContent = task.agent === 'claude' ? 'Claude' : 'Codex';

    const title = document.createElement('span');
    title.textContent = `${task.title} (${statusLabels[task.status] || task.status})`;

    li.appendChild(agent);
    li.appendChild(title);
    ul.appendChild(li);
  });
}

function updateTask(id, status) {
  const li = el(`task-${id}`);
  if (!li) return;
  li.className = `status-${status}`;
  const title = li.querySelector('span:last-child');
  if (title) {
    title.textContent = title.textContent.replace(/\(.*\)$/, `(${statusLabels[status] || status})`);
  }
}

function setRunning(state) {
  running = state;
  el('start').disabled = state;
  el('cancel').disabled = !state;
  el('description').disabled = state;
  el('pickDir').disabled = state;
}

el('pickDir').addEventListener('click', async () => {
  const dir = await window.orchestrator.pickProjectDir();
  if (dir) el('projectDir').value = dir;
});

el('start').addEventListener('click', async () => {
  const description = el('description').value.trim();
  const projectDir = el('projectDir').value.trim();
  if (!description) return alert('Décris ton projet d’abord.');
  if (!projectDir) return alert('Choisis un dossier pour le projet.');

  currentProjectDir = projectDir;
  el('logOutput').textContent = '';
  el('taskList').innerHTML = '';
  setRunning(true);

  const result = await window.orchestrator.start({
    projectDir,
    description,
    fullAuto: el('fullAuto').checked,
    requireApproval: el('requireApproval').checked,
    maxReviewLoops: 2,
  });

  if (!result.ok) {
    alert(result.error);
    setRunning(false);
  }
});

el('cancel').addEventListener('click', () => window.orchestrator.cancel());

el('approveYes').addEventListener('click', () => window.orchestrator.approve(true));
el('approveNo').addEventListener('click', () => window.orchestrator.approve(false));

el('refreshMemory').addEventListener('click', loadMemory);

async function loadMemory() {
  if (!currentProjectDir) return;
  const res = await window.orchestrator.getMemory(currentProjectDir);
  if (!res.ok) return;
  renderMemoryGraph(res.graph);
  renderNoteList(res.notes);
}

function renderMemoryGraph(graph) {
  const canvas = el('memoryGraph');
  canvas.width = canvas.clientWidth || 1000;
  canvas.height = 340;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!graph.nodes.length) return;

  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  const radius = Math.min(cx, cy) - 60;
  const positions = new Map();

  graph.nodes.forEach((node, i) => {
    if (node.type === 'project') {
      positions.set(node.id, { x: cx, y: cy });
    } else {
      const angle = (2 * Math.PI * i) / graph.nodes.length;
      positions.set(node.id, {
        x: cx + radius * Math.cos(angle),
        y: cy + radius * Math.sin(angle),
      });
    }
  });

  ctx.strokeStyle = '#2a2e3d';
  ctx.lineWidth = 1.5;
  for (const edge of graph.edges) {
    const a = positions.get(edge.source);
    const b = positions.get(edge.target);
    if (!a || !b) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  ctx.font = '12px system-ui';
  ctx.textAlign = 'center';
  for (const node of graph.nodes) {
    const pos = positions.get(node.id);
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, node.type === 'project' ? 30 : 22, 0, 2 * Math.PI);
    ctx.fillStyle = typeColors[node.type] || '#8b90a0';
    ctx.fill();
    ctx.fillStyle = '#e6e8ef';
    ctx.fillText(node.label.slice(0, 22), pos.x, pos.y + (node.type === 'project' ? 46 : 38));
  }
}

function renderNoteList(notes) {
  const ul = el('noteList');
  ul.innerHTML = '';
  notes.forEach((note) => {
    const li = document.createElement('li');
    li.className = `note-${note.type}`;
    li.textContent = `[${note.type}] ${note.title} — ${note.links.length} lien(s)`;
    li.title = note.excerpt;
    ul.appendChild(li);
  });
}

window.orchestrator.onEvent((event) => {
  switch (event.type) {
    case 'plan':
      renderTasks(event.tasks);
      break;
    case 'task-status':
      updateTask(event.id, event.status);
      loadMemory();
      break;
    case 'log':
      logLine(event.agent, event.line);
      break;
    case 'approval-requested':
      el('approval').classList.remove('hidden');
      el('approvalText').textContent = `Approuver la tâche : ${event.title} ?`;
      break;
    case 'approval-resolved':
      el('approval').classList.add('hidden');
      break;
    case 'done':
      logLine('system', '✅ Projet terminé.');
      setRunning(false);
      break;
    case 'error':
      logLine('system', `❌ ${event.message}`);
      setRunning(false);
      break;
    default:
      break;
  }
});
