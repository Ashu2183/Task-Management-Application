require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const http = require('http');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');

const authRoutes = require('./routes/auth');
const buildTaskRoutes = require('./routes/tasks');

const app = express();
const server = http.createServer(app);

const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || '*';

const io = new Server(server, {
  cors: { origin: CLIENT_ORIGIN, methods: ['GET', 'POST', 'PUT', 'DELETE'] },
});

app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json());

// Serve the frontend as static files so the whole app can run from one port.
app.use(express.static(path.join(__dirname, '..', 'frontend')));

app.get('/api/health', (req, res) => res.json({ ok: true, service: 'TaskFlow API' }));

app.use('/api/auth', authRoutes);
app.use('/api/tasks', buildTaskRoutes(io));

// Fallback so client-side routing (login/dashboard) always resolves to index.html
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(__dirname, '..', 'frontend', 'index.html'));
});

// --- Real-time layer ----------------------------------------------------
// Every socket must present the same JWT used for the REST API. Once verified
// it joins a private room keyed by user id, so task events only reach the
// devices/tabs belonging to that account (real-time multi-tab sync).
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('Authentication required'));
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    socket.user = payload;
    next();
  } catch (err) {
    next(new Error('Invalid or expired token'));
  }
});

io.on('connection', (socket) => {
  const room = `user:${socket.user.id}`;
  socket.join(room);

  socket.on('disconnect', () => {
    socket.leave(room);
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`TaskFlow server running at http://localhost:${PORT}`);
});
