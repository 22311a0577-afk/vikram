// Team Task Manager - frontend
const API = '/api';

const state = {
  token: localStorage.getItem('token') || null,
  user: JSON.parse(localStorage.getItem('user') || 'null'),
  view: 'dashboard',
  currentProjectId: null,
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(API + path, { ...opts, headers });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const msg = typeof data.error === 'string' ? data.error : JSON.stringify(data.error || data);
    throw new Error(msg);
  }
  return data;
}

function saveAuth(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem('token', token);
  localStorage.setItem('user', JSON.stringify(user));
}

function logout() {
  state.token = null;
  state.user = null;
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  render();
}

function escapeHtml(s) {
  if (s == null) return '';
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtDate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString();
}

function isOverdue(task) {
  return task.dueDate && task.status !== 'DONE' && new Date(task.dueDate) < new Date();
}

// ---------------- Modal helper ----------------
function openModal(html) {
  closeModal();
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal">${html}</div>`;
  bg.addEventListener('click', (e) => { if (e.target === bg) closeModal(); });
  document.body.appendChild(bg);
  return bg;
}
function closeModal() {
  const bg = $('.modal-bg');
  if (bg) bg.remove();
}

// ---------------- Auth view ----------------
function renderAuth() {
  $('#appHeader').classList.add('hidden');
  const tpl = $('#tpl-auth').content.cloneNode(true);
  const main = $('#app');
  main.innerHTML = '';
  main.appendChild(tpl);

  const loginForm = $('#loginForm');
  const signupForm = $('#signupForm');
  const errEl = $('#authError');

  $$('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('.tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.tab;
      loginForm.classList.toggle('hidden', tab !== 'login');
      signupForm.classList.toggle('hidden', tab !== 'signup');
      errEl.textContent = '';
    });
  });

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.textContent = '';
    const fd = new FormData(loginForm);
    try {
      const { token, user } = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: fd.get('email'), password: fd.get('password') }),
      });
      saveAuth(token, user);
      render();
    } catch (err) { errEl.textContent = err.message; }
  });

  signupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.textContent = '';
    const fd = new FormData(signupForm);
    try {
      const { token, user } = await api('/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          name: fd.get('name'),
          email: fd.get('email'),
          password: fd.get('password'),
        }),
      });
      saveAuth(token, user);
      render();
    } catch (err) { errEl.textContent = err.message; }
  });
}

// ---------------- Header ----------------
function renderHeader() {
  const header = $('#appHeader');
  header.classList.remove('hidden');
  $('#userBadge').innerHTML = `${escapeHtml(state.user.name)} <span class="badge role-${state.user.role}">${state.user.role}</span>`;
  $$('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === state.view);
    if (btn.classList.contains('admin-only')) {
      btn.classList.toggle('hidden', state.user.role !== 'ADMIN');
    }
    btn.onclick = () => { state.view = btn.dataset.view; state.currentProjectId = null; render(); };
  });
  $('#logoutBtn').onclick = logout;
}

// ---------------- Dashboard ----------------
async function renderDashboard() {
  const main = $('#app');
  main.innerHTML = '<h2>Dashboard</h2><p>Loading...</p>';
  try {
    const [{ summary }, { tasks }] = await Promise.all([
      api('/tasks/dashboard/summary'),
      api('/tasks?overdue=true'),
    ]);
    const myTasks = (await api('/tasks?mine=true')).tasks;

    main.innerHTML = `
      <h2>Dashboard</h2>
      <div class="grid cols-4">
        <div class="stat-card"><div class="label">Projects</div><div class="value">${summary.projects}</div></div>
        <div class="stat-card todo"><div class="label">To Do</div><div class="value">${summary.todo}</div></div>
        <div class="stat-card progress"><div class="label">In Progress</div><div class="value">${summary.inProgress}</div></div>
        <div class="stat-card done"><div class="label">Done</div><div class="value">${summary.done}</div></div>
      </div>
      <div class="grid cols-3" style="margin-top:16px">
        <div class="stat-card overdue"><div class="label">Overdue</div><div class="value">${summary.overdue}</div></div>
        <div class="stat-card"><div class="label">Assigned to me</div><div class="value">${summary.assignedToMe}</div></div>
        <div class="stat-card"><div class="label">Total tasks</div><div class="value">${summary.total}</div></div>
      </div>

      <h3 style="margin-top:32px">Overdue Tasks</h3>
      ${tasks.length === 0 ? '<p>No overdue tasks 🎉</p>' : renderTaskList(tasks)}

      <h3 style="margin-top:32px">My Tasks</h3>
      ${myTasks.length === 0 ? '<p>No tasks assigned to you.</p>' : renderTaskList(myTasks)}
    `;
    bindTaskRowEvents();
  } catch (err) {
    main.innerHTML = `<p class="error">${escapeHtml(err.message)}</p>`;
  }
}

function renderTaskList(tasks) {
  return `<div class="task-list">${tasks.map(taskRowHtml).join('')}</div>`;
}

function taskRowHtml(t) {
  const overdue = isOverdue(t);
  return `
    <div class="task-row" data-task-id="${t.id}">
      <div class="title">
        <strong>${escapeHtml(t.title)}</strong>
        <small>
          ${t.project ? `<a href="#" class="open-project" data-pid="${t.project.id}">${escapeHtml(t.project.name)}</a> · ` : ''}
          ${t.assignee ? 'Assignee: ' + escapeHtml(t.assignee.name) : 'Unassigned'}
          ${t.dueDate ? ` · Due ${fmtDate(t.dueDate)}` : ''}
        </small>
      </div>
      <span class="badge priority-${t.priority}">${t.priority}</span>
      ${overdue ? '<span class="badge overdue">OVERDUE</span>' : ''}
      <select class="status-select" data-task-id="${t.id}">
        <option ${t.status==='TODO'?'selected':''}>TODO</option>
        <option ${t.status==='IN_PROGRESS'?'selected':''}>IN_PROGRESS</option>
        <option ${t.status==='DONE'?'selected':''}>DONE</option>
      </select>
    </div>`;
}

function bindTaskRowEvents() {
  $$('.status-select').forEach((sel) => {
    sel.onchange = async () => {
      try {
        await api('/tasks/' + sel.dataset.taskId, {
          method: 'PATCH', body: JSON.stringify({ status: sel.value }),
        });
        render();
      } catch (err) { alert(err.message); }
    };
  });
  $$('.open-project').forEach((a) => {
    a.onclick = (e) => {
      e.preventDefault();
      state.view = 'projects';
      state.currentProjectId = a.dataset.pid;
      render();
    };
  });
}

// ---------------- Projects ----------------
async function renderProjects() {
  if (state.currentProjectId) return renderProjectDetail(state.currentProjectId);
  const main = $('#app');
  main.innerHTML = '<h2>Projects</h2><p>Loading...</p>';
  try {
    const { projects } = await api('/projects');
    main.innerHTML = `
      <div class="section-header">
        <h2>Projects</h2>
        <button class="primary" id="newProjectBtn">+ New Project</button>
      </div>
      ${projects.length === 0 ? '<p>No projects yet. Create one!</p>' : `
        <div class="grid cols-3">
          ${projects.map(p => `
            <div class="card">
              <h3><a href="#" class="open-project" data-pid="${p.id}">${escapeHtml(p.name)}</a></h3>
              <div class="meta">${escapeHtml(p.description || '')}</div>
              <div class="meta" style="margin-top:8px">
                Owner: ${escapeHtml(p.owner.name)} ·
                ${p._count.tasks} tasks · ${p._count.members} members
              </div>
              <div style="margin-top:10px; display:flex; gap:8px">
                <button class="ghost open-project-btn" data-pid="${p.id}">Open</button>
                <button class="primary quick-task-btn" data-pid="${p.id}">+ Add Task</button>
              </div>
            </div>
          `).join('')}
        </div>
      `}
    `;
    $('#newProjectBtn').onclick = openCreateProjectModal;
    $$('.open-project, .open-project-btn').forEach((a) => {
      a.onclick = (e) => {
        e.preventDefault();
        state.currentProjectId = a.dataset.pid;
        render();
      };
    });
    $$('.quick-task-btn').forEach((b) => {
      b.onclick = async (e) => {
        e.preventDefault();
        try {
          const { project } = await api('/projects/' + b.dataset.pid);
          openCreateTaskModal(project);
        } catch (err) { alert(err.message); }
      };
    });
  } catch (err) {
    main.innerHTML = `<p class="error">${escapeHtml(err.message)}</p>`;
  }
}

function openCreateProjectModal() {
  openModal(`
    <h3>New Project</h3>
    <form id="createProjectForm">
      <label>Name <input name="name" required /></label>
      <label>Description <textarea name="description" rows="3"></textarea></label>
      <div class="modal-actions">
        <button type="button" class="ghost" onclick="document.querySelector('.modal-bg').remove()">Cancel</button>
        <button type="submit" class="primary">Create</button>
      </div>
    </form>
  `);
  $('#createProjectForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api('/projects', {
        method: 'POST',
        body: JSON.stringify({ name: fd.get('name'), description: fd.get('description') || null }),
      });
      closeModal(); render();
    } catch (err) { alert(err.message); }
  };
}

async function renderProjectDetail(pid) {
  const main = $('#app');
  main.innerHTML = '<p>Loading project...</p>';
  try {
    const [{ project }, { users }] = await Promise.all([
      api('/projects/' + pid),
      api('/users'),
    ]);
    const canManage = state.user.role === 'ADMIN' || project.ownerId === state.user.id;
    const memberIds = new Set(project.members.map((m) => m.userId));
    const nonMembers = users.filter((u) => !memberIds.has(u.id));

    main.innerHTML = `
      <div class="section-header">
        <h2><a href="#" id="backToProjects">← Projects</a> / ${escapeHtml(project.name)}</h2>
        <div>
          <button class="primary" id="newTaskBtn">+ New Task</button>
          ${canManage ? '<button class="danger" id="deleteProjectBtn">Delete project</button>' : ''}
        </div>
      </div>
      <p>${escapeHtml(project.description || '')}</p>
      <p class="meta">Owner: ${escapeHtml(project.owner.name)}</p>

      <h3>Members (${project.members.length})</h3>
      <table>
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr></thead>
        <tbody>
          ${project.members.map((m) => `
            <tr>
              <td>${escapeHtml(m.user.name)}${m.userId === project.ownerId ? ' 👑' : ''}</td>
              <td>${escapeHtml(m.user.email)}</td>
              <td><span class="badge role-${m.user.role}">${m.user.role}</span></td>
              <td>${canManage && m.userId !== project.ownerId ?
                `<button class="danger remove-member" data-uid="${m.userId}">Remove</button>` : ''}
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      ${canManage && nonMembers.length ? `
        <div class="toolbar" style="margin-top:12px">
          <select id="addMemberSelect">
            ${nonMembers.map((u) => `<option value="${u.id}">${escapeHtml(u.name)} (${escapeHtml(u.email)})</option>`).join('')}
          </select>
          <button class="primary" id="addMemberBtn">Add member</button>
        </div>` : ''}

      <h3 style="margin-top:32px">Tasks (${project.tasks.length})</h3>
      ${project.tasks.length === 0 ? '<p>No tasks yet.</p>' : renderTaskList(project.tasks)}
    `;

    $('#backToProjects').onclick = (e) => { e.preventDefault(); state.currentProjectId = null; render(); };
    $('#newTaskBtn').onclick = () => openCreateTaskModal(project);
    if (canManage) {
      $('#deleteProjectBtn').onclick = async () => {
        if (!confirm('Delete this project and all its tasks?')) return;
        try { await api('/projects/' + pid, { method: 'DELETE' }); state.currentProjectId = null; render(); }
        catch (err) { alert(err.message); }
      };
      $$('.remove-member').forEach((b) => {
        b.onclick = async () => {
          if (!confirm('Remove this member?')) return;
          try { await api(`/projects/${pid}/members/${b.dataset.uid}`, { method: 'DELETE' }); render(); }
          catch (err) { alert(err.message); }
        };
      });
      const addBtn = $('#addMemberBtn');
      if (addBtn) addBtn.onclick = async () => {
        const userId = $('#addMemberSelect').value;
        try { await api(`/projects/${pid}/members`, { method: 'POST', body: JSON.stringify({ userId }) }); render(); }
        catch (err) { alert(err.message); }
      };
    }
    bindTaskRowEvents();
  } catch (err) {
    main.innerHTML = `<p class="error">${escapeHtml(err.message)}</p>`;
  }
}

function openCreateTaskModal(project) {
  const canManage = state.user.role === 'ADMIN' || project.ownerId === state.user.id;

  // Build the assignee candidate list: explicit project members + project owner +
  // any global admins (since they always have project access).
  (async () => {
    const memberIds = new Set(project.members.map((m) => m.userId));
    const candidates = project.members.map((m) => ({
      id: m.userId, name: m.user.name, email: m.user.email, tag: '',
    }));

    // Ensure owner is in the list
    if (!memberIds.has(project.ownerId) && project.owner) {
      candidates.push({ id: project.owner.id, name: project.owner.name, email: project.owner.email, tag: ' (owner)' });
      memberIds.add(project.ownerId);
    }

    // Add global admins (so an admin can assign to themselves on any project)
    try {
      const { users } = await api('/users');
      users.filter((u) => u.role === 'ADMIN' && !memberIds.has(u.id))
        .forEach((u) => candidates.push({ id: u.id, name: u.name, email: u.email, tag: ' (admin)' }));
    } catch { /* ignore */ }

    const memberOpts = candidates
      .map((u) => `<option value="${u.id}">${escapeHtml(u.name)} — ${escapeHtml(u.email)}${u.tag}</option>`)
      .join('');

    const hint = canManage
      ? `<p class="hint" style="text-align:left">Project members, the owner and admins can be assigned. Add more members from the project page.</p>`
      : `<p class="hint" style="text-align:left">Only project members can be assigned. Ask the admin/owner to add more members.</p>`;

    openModal(`
      <h3>New Task</h3>
      <form id="createTaskForm">
        <label>Title <input name="title" required /></label>
        <label>Description <textarea name="description" rows="3"></textarea></label>
        <label>Assignee
          <select name="assigneeId"><option value="">— Unassigned —</option>${memberOpts}</select>
        </label>
        ${hint}
        <label>Priority
          <select name="priority">
            <option>LOW</option><option selected>MEDIUM</option><option>HIGH</option>
          </select>
        </label>
        <label>Due date <input type="date" name="dueDate" /></label>
        <div class="modal-actions">
          <button type="button" class="ghost" onclick="document.querySelector('.modal-bg').remove()">Cancel</button>
          <button type="submit" class="primary">Create</button>
        </div>
      </form>
    `);

    // Default the assignee dropdown to the current user if they're in the list
    const sel = document.querySelector('#createTaskForm select[name="assigneeId"]');
    if (sel && Array.from(sel.options).some((o) => o.value === state.user.id)) {
      sel.value = state.user.id;
    }

    $('#createTaskForm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const due = fd.get('dueDate');
      const body = {
        projectId: project.id,
        title: fd.get('title'),
        description: fd.get('description') || null,
        priority: fd.get('priority'),
        assigneeId: fd.get('assigneeId') || null,
        dueDate: due ? new Date(due).toISOString() : null,
      };
      try {
        await api('/tasks', { method: 'POST', body: JSON.stringify(body) });
        closeModal(); render();
      } catch (err) { alert(err.message); }
    };
  })();
}

// ---------------- My Tasks ----------------
async function renderTasksView() {
  const main = $('#app');
  main.innerHTML = `
    <div class="section-header"><h2>My Tasks</h2></div>
    <div class="toolbar">
      <select id="filterStatus">
        <option value="">All statuses</option>
        <option value="TODO">TODO</option>
        <option value="IN_PROGRESS">IN_PROGRESS</option>
        <option value="DONE">DONE</option>
      </select>
      <label style="margin:0"><input type="checkbox" id="filterOverdue" /> Overdue only</label>
      <label style="margin:0"><input type="checkbox" id="filterMine" checked /> Assigned to me</label>
    </div>
    <div id="taskListContainer">Loading...</div>
  `;
  const reload = async () => {
    const params = new URLSearchParams();
    const status = $('#filterStatus').value;
    if (status) params.set('status', status);
    if ($('#filterOverdue').checked) params.set('overdue', 'true');
    if ($('#filterMine').checked) params.set('mine', 'true');
    try {
      const { tasks } = await api('/tasks?' + params.toString());
      $('#taskListContainer').innerHTML = tasks.length === 0
        ? '<p>No tasks match.</p>'
        : renderTaskList(tasks);
      bindTaskRowEvents();
    } catch (err) {
      $('#taskListContainer').innerHTML = `<p class="error">${escapeHtml(err.message)}</p>`;
    }
  };
  ['filterStatus','filterOverdue','filterMine'].forEach((id) => $('#' + id).onchange = reload);
  reload();
}

// ---------------- Users (admin) ----------------
async function renderUsers() {
  const main = $('#app');
  if (state.user.role !== 'ADMIN') { main.innerHTML = '<p>Forbidden</p>'; return; }
  main.innerHTML = '<h2>Users</h2><p>Loading...</p>';
  try {
    const { users } = await api('/users');
    main.innerHTML = `
      <h2>Users</h2>
      <table>
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th><th></th></tr></thead>
        <tbody>
          ${users.map((u) => `
            <tr>
              <td>${escapeHtml(u.name)}</td>
              <td>${escapeHtml(u.email)}</td>
              <td><span class="badge role-${u.role}">${u.role}</span></td>
              <td>${fmtDate(u.createdAt)}</td>
              <td>
                ${u.id !== state.user.id ? `
                  <select class="role-select" data-uid="${u.id}">
                    <option ${u.role==='MEMBER'?'selected':''}>MEMBER</option>
                    <option ${u.role==='ADMIN'?'selected':''}>ADMIN</option>
                  </select>` : '<em>you</em>'}
              </td>
            </tr>`).join('')}
        </tbody>
      </table>
    `;
    $$('.role-select').forEach((sel) => {
      sel.onchange = async () => {
        try { await api(`/users/${sel.dataset.uid}/role`, { method: 'PATCH', body: JSON.stringify({ role: sel.value }) }); render(); }
        catch (err) { alert(err.message); }
      };
    });
  } catch (err) {
    main.innerHTML = `<p class="error">${escapeHtml(err.message)}</p>`;
  }
}

// ---------------- Render dispatcher ----------------
function render() {
  if (!state.token || !state.user) return renderAuth();
  renderHeader();
  switch (state.view) {
    case 'dashboard': return renderDashboard();
    case 'projects':  return renderProjects();
    case 'tasks':     return renderTasksView();
    case 'users':     return renderUsers();
    default:          return renderDashboard();
  }
}

render();
