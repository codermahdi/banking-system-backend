const { Server } = require('socket.io');

let io;

const initSocket = (server) => {
  io = new Server(server, {
    cors: {
      origin: process.env.FRONTEND_URL || 'http://localhost:3000',
      methods: ['GET', 'POST'],
      credentials: true
    },
    pingTimeout: 60000,
    pingInterval: 25000
  });

  io.on('connection', (socket) => {
    console.log(`🔌 Client connected: ${socket.id}`);

    // Allow clients to subscribe to a specific account room
    socket.on('subscribe:account', (accountId) => {
      socket.join(`account:${accountId}`);
      console.log(`📥 Socket ${socket.id} subscribed to account:${accountId}`);
    });

    socket.on('unsubscribe:account', (accountId) => {
      socket.leave(`account:${accountId}`);
    });

    socket.on('disconnect', () => {
      console.log(`🔌 Client disconnected: ${socket.id}`);
    });
  });

  console.log('✅ Socket.io initialized');
  return io;
};

/**
 * Emit event globally or to a specific account room
 */
const emitEvent = (event, data) => {
  if (!io) return;

  // Broadcast globally
  io.emit(event, { ...data, timestamp: new Date().toISOString() });

  // Also emit to account-specific rooms
  const accountId = data.accountId || data.fromAccount || data.toAccount;
  if (accountId) {
    io.to(`account:${accountId}`).emit(event, { ...data, timestamp: new Date().toISOString() });
  }
};

const getIO = () => io;

module.exports = { initSocket, emitEvent, getIO };
