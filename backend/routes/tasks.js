const express = require('express');
const db = require('../db/database');
const authenticate = require('../middleware/auth');

const VALID_STATUS = ['todo', 'in_progress', 'done'];
const VALID_PRIORITY = ['low', 'medium', 'high'];

// This module is a factory so server.js can hand it the shared Socket.io instance.
module.exports = function (io) {
  const router = express.Router();
  router.use(authenticate);

  function roomFor(userId) {
    return `user:${userId}`;
  }

  // GET /api/tasks  (supports ?status=&priority=&search=)
  router.get('/', (req, res) => {
    const { status, priority, search } = req.query;
    let query = 'SELECT * FROM tasks WHERE user_id = ?';
    const params = [req.user.id];

    if (status && VALID_STATUS.includes(status)) {
      query += ' AND status = ?';
      params.push(status);
    }
    if (priority && VALID_PRIORITY.includes(priority)) {
      query += ' AND priority = ?';
      params.push(priority);
    }
    if (search) {
      query += ' AND (title LIKE ? OR description LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    query += ' ORDER BY created_at DESC';

    const tasks = db.prepare(query).all(...params);
    res.json({ tasks });
  });

  // GET /api/tasks/:id
  router.get('/:id', (req, res) => {
    const task = db
      .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user.id);
    if (!task) return res.status(404).json({ error: 'Task not found.' });
    res.json({ task });
  });

  // POST /api/tasks
  router.post('/', (req, res) => {
    const { title, description = '', status = 'todo', priority = 'medium', due_date = null } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ error: 'Task title is required.' });
    }
    if (!VALID_STATUS.includes(status)) {
      return res.status(400).json({ error: `Status must be one of: ${VALID_STATUS.join(', ')}` });
    }
    if (!VALID_PRIORITY.includes(priority)) {
      return res.status(400).json({ error: `Priority must be one of: ${VALID_PRIORITY.join(', ')}` });
    }

    const info = db
      .prepare(
        `INSERT INTO tasks (user_id, title, description, status, priority, due_date)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(req.user.id, title.trim(), description, status, priority, due_date);

    const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid);

    io.to(roomFor(req.user.id)).emit('task:created', task);
    res.status(201).json({ task });
  });

  // PUT /api/tasks/:id
  router.put('/:id', (req, res) => {
    const existing = db
      .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user.id);
    if (!existing) return res.status(404).json({ error: 'Task not found.' });

    const {
      title = existing.title,
      description = existing.description,
      status = existing.status,
      priority = existing.priority,
      due_date = existing.due_date,
    } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ error: 'Task title is required.' });
    }
    if (!VALID_STATUS.includes(status)) {
      return res.status(400).json({ error: `Status must be one of: ${VALID_STATUS.join(', ')}` });
    }
    if (!VALID_PRIORITY.includes(priority)) {
      return res.status(400).json({ error: `Priority must be one of: ${VALID_PRIORITY.join(', ')}` });
    }

    db.prepare(
      `UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, due_date = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    ).run(title.trim(), description, status, priority, due_date, req.params.id, req.user.id);

    const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(req.params.id);
    io.to(roomFor(req.user.id)).emit('task:updated', task);
    res.json({ task });
  });

  // DELETE /api/tasks/:id
  router.delete('/:id', (req, res) => {
    const existing = db
      .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user.id);
    if (!existing) return res.status(404).json({ error: 'Task not found.' });

    db.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);

    io.to(roomFor(req.user.id)).emit('task:deleted', { id: Number(req.params.id) });
    res.json({ success: true });
  });

  return router;
};
