// Thin wrapper around the Socket.io client. Connects only once a JWT is
// available, and re-emits task events to a single callback registry the
// app.js file subscribes to. This is what powers real-time updates: if the
// same account is open in two tabs (or two devices), both stay in sync
// without a page refresh.
const RealTime = {
  socket: null,
  handlers: {},

  connect(token) {
    if (this.socket) this.disconnect();

    this.socket = io(window.location.origin, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    this.socket.on('connect', () => this._emitLocal('connection:change', true));
    this.socket.on('disconnect', () => this._emitLocal('connection:change', false));
    this.socket.on('connect_error', () => this._emitLocal('connection:change', false));

    ['task:created', 'task:updated', 'task:deleted'].forEach((evt) => {
      this.socket.on(evt, (payload) => this._emitLocal(evt, payload));
    });
  },

  disconnect() {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
  },

  on(event, cb) {
    if (!this.handlers[event]) this.handlers[event] = [];
    this.handlers[event].push(cb);
  },

  _emitLocal(event, payload) {
    (this.handlers[event] || []).forEach((cb) => cb(payload));
  },
};
