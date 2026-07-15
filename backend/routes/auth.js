const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db/database');

const router = express.Router();

function normalisePhone(phone) {
  return String(phone || '').trim().replace(/[\s()-]/g, '');
}

function isValidPhone(phone) {
  return /^\+?[1-9]\d{7,14}$/.test(phone);
}

function signToken(user) {
  return jwt.sign(
    { id: user.id, name: user.name, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;
    const normalisedPhone = normalisePhone(phone);

    if (!name || !email || !phone || !password) {
      return res.status(400).json({ error: 'Name, email, mobile number and password are all required.' });
    }
    if (!isValidPhone(normalisedPhone)) {
      return res.status(400).json({ error: 'Enter a valid mobile number.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE email = ? OR phone = ?')
      .get(email.toLowerCase().trim(), normalisedPhone);
    if (existing) {
      return res.status(409).json({ error: 'An account already exists with this email or mobile number.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const info = db
      .prepare('INSERT INTO users (name, email, phone, password_hash) VALUES (?, ?, ?, ?)')
      .run(name.trim(), email.toLowerCase().trim(), normalisedPhone, passwordHash);

    const user = { id: info.lastInsertRowid, name: name.trim(), email: email.toLowerCase().trim() };
    const token = signToken(user);

    res.status(201).json({ token, user });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Something went wrong while creating your account.' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase().trim());
    if (!row) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const match = await bcrypt.compare(password, row.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = { id: row.id, name: row.name, email: row.email };
    const token = signToken(user);

    res.json({ token, user });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Something went wrong while logging you in.' });
  }
});

// POST /api/auth/verify-reset
// Local reset flow: matching email + mobile number earns a short-lived reset token.
// Use an OTP or emailed reset link before enabling this in a public production app.
router.post('/verify-reset', (req, res) => {
  const { email, phone } = req.body;
  const normalisedPhone = normalisePhone(phone);

  if (!email || !phone) {
    return res.status(400).json({ error: 'Email and mobile number are required.' });
  }
  if (!isValidPhone(normalisedPhone)) {
    return res.status(400).json({ error: 'Enter a valid mobile number.' });
  }

  const user = db
    .prepare('SELECT id FROM users WHERE email = ? AND phone = ?')
    .get(email.toLowerCase().trim(), normalisedPhone);
  if (!user) {
    return res.status(404).json({ error: 'No account matches those details.' });
  }

  const resetToken = jwt.sign(
    { id: user.id, purpose: 'password-reset' },
    process.env.JWT_SECRET,
    { expiresIn: '10m' }
  );
  res.json({ resetToken });
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req, res) => {
  try {
    const { resetToken, password } = req.body;
    if (!resetToken || !password) {
      return res.status(400).json({ error: 'A reset token and new password are required.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const payload = jwt.verify(resetToken, process.env.JWT_SECRET);
    if (payload.purpose !== 'password-reset') {
      return res.status(401).json({ error: 'This password reset request is invalid.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, payload.id);
    if (!result.changes) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    res.json({ success: true });
  } catch (err) {
    res.status(401).json({ error: 'This password reset request has expired. Verify your details again.' });
  }
});

module.exports = router;
