// Small fetch wrapper. Base URL is empty because the frontend is served
// by the same Express app as the API (see backend/server.js). If you split
// the frontend onto a different host/port, set window.API_BASE accordingly.
const API_BASE = "https://task-management-application-ru3k.onrender.com";

const Api = {
  token: localStorage.getItem('taskflow_token') || null,

  setToken(token) {
    this.token = token;
    if (token) localStorage.setItem('taskflow_token', token);
    else localStorage.removeItem('taskflow_token');
  },

  async request(path, { method = 'GET', body } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;

    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    let data = null;
    try { data = await res.json(); } catch (_) { /* no body */ }

    if (!res.ok) {
      const message = (data && data.error) || `Request failed (${res.status})`;
      throw new Error(message);
    }
    return data;
  },

  register(name, email, phone, password) {
    return this.request('/api/auth/register', { method: 'POST', body: { name, email, phone, password } });
  },
  login(email, password) {
    return this.request('/api/auth/login', { method: 'POST', body: { email, password } });
  },
  verifyReset(email, phone) {
    return this.request('/api/auth/verify-reset', { method: 'POST', body: { email, phone } });
  },
  resetPassword(resetToken, password) {
    return this.request('/api/auth/reset-password', { method: 'POST', body: { resetToken, password } });
  },
  getTasks(params = {}) {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
    const suffix = qs.toString() ? `?${qs}` : '';
    return this.request(`/api/tasks${suffix}`);
  },
  createTask(task) {
    return this.request('/api/tasks', { method: 'POST', body: task });
  },
  updateTask(id, task) {
    return this.request(`/api/tasks/${id}`, { method: 'PUT', body: task });
  },
  deleteTask(id) {
    return this.request(`/api/tasks/${id}`, { method: 'DELETE' });
  },
};
