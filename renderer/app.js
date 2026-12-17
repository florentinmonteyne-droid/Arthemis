const el = (id) => document.getElementById(id);

let running = false;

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

window.orchestrator.onEvent((event) => {
  switch (event.type) {
    case 'plan':
      renderTasks(event.tasks);
      break;
    case 'task-status':
      updateTask(event.id, event.status);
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
