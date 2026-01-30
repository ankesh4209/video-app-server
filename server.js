const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const mongoose = require('mongoose');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: process.env.CLIENT_URL || "http://localhost:3000",
    methods: ["GET", "POST"]
  }
});

// Middleware
app.use(cors());
app.use(express.json());

// MongoDB Connection
mongoose.connect(process.env.MONGODB_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true
})
  .then(() => console.log('MongoDB connected'))
  .catch(err => console.log(err));

// Store active users
const users = {};

// Socket.io Events
io.on('connection', (socket) => {
  console.log('New user connected:', socket.id);

  // User joins the meeting
  socket.on('user-join', (data) => {
    users[socket.id] = {
      userId: data.userId,
      userName: data.userName,
      socketId: socket.id
    };

    // Broadcast to all users that a new user joined
    socket.broadcast.emit('user-joined', {
      userId: data.userId,
      userName: data.userName,
      socketId: socket.id
    });

    // Send current users to new user
    socket.emit('current-users', Object.values(users));
  });

  // Handle signal for WebRTC
  socket.on('signal', (data) => {
    io.to(data.to).emit('signal', {
      from: socket.id,
      signal: data.signal
    });
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    delete users[socket.id];
    socket.broadcast.emit('user-left', { socketId: socket.id });
    console.log('User disconnected:', socket.id);
  });

  // Handle call offer
  socket.on('call-user', (data) => {
    io.to(data.to).emit('incoming-call', {
      from: socket.id,
      fromName: data.fromName,
      signal: data.signal
    });
  });

  // Handle call answer
  socket.on('answer-call', (data) => {
    io.to(data.to).emit('call-answered', {
      signal: data.signal
    });
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
});
