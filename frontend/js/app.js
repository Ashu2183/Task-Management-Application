(() => {
  'use strict';

  const state = {
    user: JSON.parse(localStorage.getItem('taskflow_user') || 'null'),
    tasks: [],
    priorityFilter: '',
    search: '',
  };
  const STATUSES = ['todo', 'in_progress', 'done'];

  const authScreen = document.getElementById('auth-screen');
  const appScreen = document.getElementById('app-screen');
  const authError = document.getElementById('auth-error');
  const authHeading = document.getElementById('auth-heading');
  const authTabs = document.getElementById('auth-tabs');
  const formTabs = document.querySelectorAll('.form-tab');

  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');
  const forgotForm = document.getElementById('forgot-form');
  const resetForm = document.getElementById('reset-form');
  const forgotPasswordBtn = document.getElementById('forgot-password-btn');

  const searchInput = document.getElementById('search-input');
  const priorityFilterEl = document.getElementById('priority-filter');
  const connectionDot = document.getElementById('connection-dot');
  const userInitials = document.getElementById('user-initials');
  const userNameEl = document.getElementById('user-name');
  const dashboardName = document.getElementById('dashboard-name');
  const todayDate = document.getElementById('today-date');
  const logoutBtn = document.getElementById('logout-btn');

  const newTaskBtn = document.getElementById('new-task-btn');
  const taskModal = document.getElementById('task-modal');
  const taskForm = document.getElementById('task-form');
  const modalTitle = document.getElementById('modal-title');
  const modalClose = document.getElementById('modal-close');
  const modalCancel = document.getElementById('modal-cancel');
  const deleteTaskBtn = document.getElementById('delete-task-btn');
  const toastEl = document.getElementById('toast');

  let resetToken = null;

  function showToast(message, isError = false) {
    toastEl.textContent = message;
    toastEl.className = `toast${isError ? ' is-error' : ''}`;
    toastEl.hidden = false;
    clearTimeout(showToast._timeout);
    showToast._timeout = setTimeout(() => { toastEl.hidden = true; }, 3200);
  }

  function showAuthError(message) {
    authError.textContent = message;
    authError.hidden = false;
  }

  function initialsFor(name) {
    return name.split(' ').filter(Boolean).map((part) => part[0]).slice(0, 2).join('').toUpperCase();
  }

  function escapeHtml(value) {
    const div = document.createElement('div');
    div.textContent = value || '';
    return div.innerHTML;
  }

  function formatDue(dateStr) {
    if (!dateStr) return '';
    const date = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function isOverdue(task) {
    if (!task.due_date || task.status === 'done') return false;
    return new Date(`${task.due_date}T23:59:59`).getTime() < Date.now();
  }

  // ------------------------------------------------------------------
  // Account views and authentication
  // ------------------------------------------------------------------
  function switchAuthView(view) {
    const headings = {
      login: ['WELCOME', 'Plan your best day.', 'Log in to manage everything in one place.'],
      register: ['GET STARTED', 'Create your workspace.', 'A calmer way to organise your work starts here.'],
      forgot: ['RESET PASSWORD', 'Let’s verify it’s you.', 'Enter the details you used to create your account.'],
      reset: ['NEW PASSWORD', 'Choose a new password.', 'Use at least 6 characters to protect your account.'],
    };
    const [eyebrow, title, description] = headings[view];
    authHeading.querySelector('.eyebrow').textContent = eyebrow;
    authHeading.querySelector('h2').textContent = title;
    authHeading.querySelector('p:last-child').textContent = description;

    authTabs.hidden = !['login', 'register'].includes(view);
    formTabs.forEach((tab) => tab.classList.toggle('is-active', tab.dataset.tab === view));
    loginForm.hidden = view !== 'login';
    registerForm.hidden = view !== 'register';
    forgotForm.hidden = view !== 'forgot';
    resetForm.hidden = view !== 'reset';
    authError.hidden = true;
  }

  formTabs.forEach((tab) => tab.addEventListener('click', () => switchAuthView(tab.dataset.tab)));
  document.querySelectorAll('.link-btn[data-tab]').forEach((button) => {
    button.addEventListener('click', () => switchAuthView(button.dataset.tab));
  });
  document.querySelectorAll('.link-btn[data-auth-view]').forEach((button) => {
    button.addEventListener('click', () => switchAuthView(button.dataset.authView));
  });
  forgotPasswordBtn.addEventListener('click', () => switchAuthView('forgot'));

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(loginForm);
    try {
      const { token, user } = await Api.login(data.get('email'), data.get('password'));
      await onAuthSuccess(token, user, 'Login successful — welcome back.');
    } catch (error) {
      showAuthError(error.message);
    }
  });

  registerForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(registerForm);
    try {
      const { token, user } = await Api.register(
        data.get('name'), data.get('email'), data.get('phone'), data.get('password')
      );
      await onAuthSuccess(token, user, 'Account created — welcome to TaskFlow.');
    } catch (error) {
      showAuthError(error.message);
    }
  });

  forgotForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(forgotForm);
    try {
      const response = await Api.verifyReset(data.get('email'), data.get('phone'));
      resetToken = response.resetToken;
      resetForm.reset();
      switchAuthView('reset');
      resetForm.elements.password.focus();
    } catch (error) {
      showAuthError(error.message);
    }
  });

  resetForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!resetToken) {
      switchAuthView('forgot');
      showAuthError('Verify your email and mobile number before changing your password.');
      return;
    }

    const data = new FormData(resetForm);
    const password = data.get('password');
    if (password !== data.get('confirmPassword')) {
      showAuthError('The two passwords do not match.');
      return;
    }

    try {
      await Api.resetPassword(resetToken, password);
      resetToken = null;
      resetForm.reset();
      switchAuthView('login');
      loginForm.elements.password.focus();
      showToast('Password changed. Log in with your new password.');
    } catch (error) {
      showAuthError(error.message);
    }
  });

  async function onAuthSuccess(token, user, message) {
    Api.setToken(token);
    state.user = user;
    localStorage.setItem('taskflow_user', JSON.stringify(user));
    await enterApp();
    showToast(message);
  }

  logoutBtn.addEventListener('click', () => {
    Api.setToken(null);
    localStorage.removeItem('taskflow_user');
    RealTime.disconnect();
    state.user = null;
    state.tasks = [];
    resetToken = null;
    taskModal.hidden = true;
    appScreen.hidden = true;
    authScreen.hidden = false;
    loginForm.reset();
    registerForm.reset();
    forgotForm.reset();
    resetForm.reset();
    switchAuthView('login');
    showToast('You have been logged out.');
  });

  // ------------------------------------------------------------------
  // Dashboard
  // ------------------------------------------------------------------
  async function enterApp() {
    authScreen.hidden = true;
    appScreen.hidden = false;
    taskModal.hidden = true;

    userInitials.textContent = initialsFor(state.user.name);
    userNameEl.textContent = state.user.name;
    dashboardName.textContent = state.user.name.split(' ')[0];
    todayDate.textContent = new Intl.DateTimeFormat(undefined, {
      weekday: 'short', month: 'short', day: 'numeric',
    }).format(new Date());

    RealTime.connect(Api.token);
    try {
      const { tasks } = await Api.getTasks();
      state.tasks = tasks;
      renderBoard();
    } catch (error) {
      showToast(error.message, true);
      if (/session|token/i.test(error.message)) logoutBtn.click();
    }
  }

  priorityFilterEl.addEventListener('click', (event) => {
    const button = event.target.closest('.chip');
    if (!button) return;
    priorityFilterEl.querySelectorAll('.chip').forEach((chip) => chip.classList.remove('is-active'));
    button.classList.add('is-active');
    state.priorityFilter = button.dataset.priority;
    renderBoard();
  });

  let searchDebounce;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      state.search = searchInput.value.trim().toLowerCase();
      renderBoard();
    }, 150);
  });

  function visibleTasks() {
    return state.tasks.filter((task) => {
      if (state.priorityFilter && task.priority !== state.priorityFilter) return false;
      return !state.search || `${task.title} ${task.description || ''}`.toLowerCase().includes(state.search);
    });
  }

  function renderBoard() {
    const tasks = visibleTasks();
    document.getElementById('stat-total').textContent = state.tasks.length;
    document.getElementById('stat-progress').textContent = state.tasks.filter((task) => task.status === 'in_progress').length;
    document.getElementById('stat-done').textContent = state.tasks.filter((task) => task.status === 'done').length;

    STATUSES.forEach((status) => {
      const column = document.getElementById(`col-${status}`);
      const list = tasks.filter((task) => task.status === status)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      document.getElementById(`count-${status}`).textContent = list.length;
      column.innerHTML = list.length ? list.map(cardHtml).join('') : '<p class="empty-hint">No tasks here yet.</p>';
    });
    attachCardHandlers();
  }

  function cardHtml(task) {
    const overdueClass = isOverdue(task) ? 'is-overdue' : '';
    return `
      <article class="task-card" draggable="true" data-id="${task.id}" data-status="${task.status}">
        <div class="stamp" data-stamp></div>
        <div class="task-card-top">
          <span class="task-title">${escapeHtml(task.title)}</span>
          <span class="priority-tag" data-p="${task.priority}">${task.priority}</span>
        </div>
        ${task.description ? `<p class="task-desc">${escapeHtml(task.description)}</p>` : ''}
        <div class="task-meta">
          <span class="task-due ${overdueClass}">${task.due_date ? `Due ${formatDue(task.due_date)}` : ''}</span>
          <span>#${String(task.id).padStart(4, '0')}</span>
        </div>
      </article>`;
  }

  function attachCardHandlers() {
    document.querySelectorAll('.task-card').forEach((card) => {
      card.addEventListener('click', () => openEditModal(Number(card.dataset.id)));
      card.addEventListener('dragstart', () => card.classList.add('is-dragging'));
      card.addEventListener('dragend', () => card.classList.remove('is-dragging'));
    });
  }

  document.querySelectorAll('.column').forEach((column) => {
    column.addEventListener('dragover', (event) => {
      event.preventDefault();
      column.classList.add('is-drop-target');
    });
    column.addEventListener('dragleave', () => column.classList.remove('is-drop-target'));
    column.addEventListener('drop', async (event) => {
      event.preventDefault();
      column.classList.remove('is-drop-target');
      const dragging = document.querySelector('.task-card.is-dragging');
      if (!dragging) return;
      const id = Number(dragging.dataset.id);
      const newStatus = column.dataset.status;
      const task = state.tasks.find((item) => item.id === id);
      if (!task || task.status === newStatus) return;
      try {
        const { task: updated } = await Api.updateTask(id, { status: newStatus });
        upsertTask(updated, { animateDone: newStatus === 'done' });
      } catch (error) {
        showToast(error.message, true);
      }
    });
  });

  // ------------------------------------------------------------------
  // Create, edit and delete tasks
  // ------------------------------------------------------------------
  function openCreateModal() {
    taskForm.reset();
    taskForm.elements.id.value = '';
    modalTitle.textContent = 'Add a task';
    deleteTaskBtn.hidden = true;
    taskModal.hidden = false;
    taskForm.elements.title.focus();
  }

  function openEditModal(id) {
    const task = state.tasks.find((item) => item.id === id);
    if (!task) return;
    taskForm.elements.id.value = task.id;
    taskForm.elements.title.value = task.title;
    taskForm.elements.description.value = task.description || '';
    taskForm.elements.status.value = task.status;
    taskForm.elements.priority.value = task.priority;
    taskForm.elements.due_date.value = task.due_date || '';
    modalTitle.textContent = 'Edit task';
    deleteTaskBtn.hidden = false;
    taskModal.hidden = false;
  }

  function closeModal() { taskModal.hidden = true; }

  newTaskBtn.addEventListener('click', openCreateModal);
  modalClose.addEventListener('click', closeModal);
  modalCancel.addEventListener('click', closeModal);
  taskModal.addEventListener('click', (event) => { if (event.target === taskModal) closeModal(); });

  taskForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(taskForm);
    const id = data.get('id');
    const payload = {
      title: data.get('title'),
      description: data.get('description'),
      status: data.get('status'),
      priority: data.get('priority'),
      due_date: data.get('due_date') || null,
    };
    try {
      if (id) {
        const previousStatus = state.tasks.find((task) => task.id === Number(id))?.status;
        const { task } = await Api.updateTask(id, payload);
        upsertTask(task, { animateDone: previousStatus !== 'done' && task.status === 'done' });
      } else {
        const { task } = await Api.createTask(payload);
        upsertTask(task);
      }
      closeModal();
    } catch (error) {
      showToast(error.message, true);
    }
  });

  deleteTaskBtn.addEventListener('click', async () => {
    const id = taskForm.elements.id.value;
    if (!id || !confirm('Delete this task? This cannot be undone.')) return;
    try {
      await Api.deleteTask(id);
      removeTask(Number(id));
      closeModal();
    } catch (error) {
      showToast(error.message, true);
    }
  });

  function upsertTask(task, options = {}) {
    const index = state.tasks.findIndex((item) => item.id === task.id);
    if (index >= 0) state.tasks[index] = task;
    else state.tasks.unshift(task);
    renderBoard();
    if (options.animateDone) {
      requestAnimationFrame(() => {
        const stamp = document.querySelector(`.task-card[data-id="${task.id}"] [data-stamp]`);
        if (stamp) {
          stamp.textContent = 'Done';
          stamp.classList.add('is-stamping');
        }
      });
    }
  }

  function removeTask(id) {
    state.tasks = state.tasks.filter((task) => task.id !== id);
    renderBoard();
  }

  RealTime.on('connection:change', (isLive) => {
    connectionDot.classList.toggle('is-live', isLive);
    connectionDot.title = isLive ? 'Live updates connected' : 'Reconnecting';
  });
  RealTime.on('task:created', (task) => {
    if (!state.tasks.some((item) => item.id === task.id)) upsertTask(task);
  });
  RealTime.on('task:updated', (task) => upsertTask(task));
  RealTime.on('task:deleted', ({ id }) => removeTask(id));

  if (Api.token && state.user) enterApp();
})();
