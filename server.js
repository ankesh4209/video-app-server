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

// Store active users and meeting state
const users = {};
let meetingState = {
  locked: false,
  recording: false,
  startTime: null
};

// Socket.io Events
io.on('connection', (socket) => {
  console.log('New user connected:', socket.id);

  // User joins the meeting
  socket.on('user-join', (data) => {
    if (meetingState.locked && Object.keys(users).length > 0) {
      socket.emit('room-locked', { message: 'Meeting room is locked' });
      socket.disconnect();
      return;
    }

    users[socket.id] = {
      userId: data.userId,
      userName: data.userName,
      socketId: socket.id,
      isMuted: data.isMuted || false,
      isVideoOff: data.isVideoOff || false,
      joinTime: new Date().toISOString()
    };

    // Start meeting timer
    if (!meetingState.startTime) {
      meetingState.startTime = new Date();
    }

    // Broadcast to all users that a new user joined
    socket.broadcast.emit('user-joined', {
      userId: data.userId,
      userName: data.userName,
      socketId: socket.id,
      isMuted: data.isMuted,
      isVideoOff: data.isVideoOff
    });

    // Send current users to new user
    socket.emit('current-users', Object.values(users).filter(u => u.socketId !== socket.id));

    console.log(`${data.userName} joined. Total users: ${Object.keys(users).length}`);
  });

  // Handle signal for WebRTC
  socket.on('signal', (data) => {
    io.to(data.to).emit('signal', {
      from: socket.id,
      signal: data.signal
    });
  });

  // Handle chat messages
  socket.on('send-message', (data) => {
    socket.broadcast.emit('receive-message', {
      userName: data.userName,
      text: data.text,
      timestamp: data.timestamp
    });
  });

  // Handle file sharing
  socket.on('share-file', (data) => {
    socket.broadcast.emit('file-shared', {
      fileName: data.fileName,
      fileSize: data.fileSize,
      userName: data.userName
    });
  });

  // Handle screen sharing started
  socket.on('screen-share-started', (data) => {
    socket.broadcast.emit('screen-share-started', {
      userName: data.userName,
      timestamp: data.timestamp
    });
  });

  // Handle screen sharing stopped
  socket.on('screen-share-stopped', (data) => {
    socket.broadcast.emit('screen-share-stopped', {
      userName: data.userName
    });
  });

  // Handle raise hand
  socket.on('hand-raised', (data) => {
    io.emit('hand-raised', {
      userName: data.userName,
      timestamp: new Date().toISOString()
    });
  });

  // Handle lower hand
  socket.on('hand-lowered', (data) => {
    io.emit('hand-lowered', {
      userName: data.userName
    });
  });

  // Handle recording started
  socket.on('recording-started', (data) => {
    meetingState.recording = true;
    io.emit('recording-started', {
      userName: data.userName,
      timestamp: new Date().toISOString()
    });
  });

  // Handle recording stopped
  socket.on('recording-stopped', (data) => {
    meetingState.recording = false;
    io.emit('recording-stopped', {
      userName: data.userName
    });
  });

  // Handle mute all
  socket.on('mute-all', (data) => {
    io.emit('all-muted', {
      byUser: data.byUser
    });
  });

  // Handle room lock
  socket.on('room-locked', (data) => {
    meetingState.locked = data.locked;
    io.emit('room-lock-changed', {
      locked: data.locked
    });
  });

  // Handle remove user
  socket.on('remove-user', (data) => {
    io.to(data.socketId).emit('removed-from-meeting', {
      reason: 'Admin removed you'
    });
    io.to(data.socketId).disconnect();
  });

  // Handle user mute status
  socket.on('user-muted', (data) => {
    socket.broadcast.emit('user-status-changed', {
      userName: data.userName,
      isMuted: data.isMuted
    });
  });

  // Handle user video status
  socket.on('user-video-status', (data) => {
    socket.broadcast.emit('user-status-changed', {
      userName: data.userName,
      isVideoOff: data.isVideoOff
    });
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    const user = users[socket.id];
    if (user) {
      delete users[socket.id];
      socket.broadcast.emit('user-left', { socketId: socket.id, userName: user.userName });
      console.log(`${user.userName} disconnected. Total users: ${Object.keys(users).length}`);
    }

    // Reset meeting if no users left
    if (Object.keys(users).length === 0) {
      meetingState = {
        locked: false,
        recording: false,
        startTime: null
      };
    }
  });

  // Handle call offer (legacy)
  socket.on('call-user', (data) => {
    io.to(data.to).emit('incoming-call', {
      from: socket.id,
      fromName: data.fromName,
      signal: data.signal
    });
  });

  // Handle call answer (legacy)
  socket.on('answer-call', (data) => {
    io.to(data.to).emit('call-answered', {
      signal: data.signal
    });
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📡 Socket.io ready for connections`);
  console.log(`🌍 CORS enabled for: ${process.env.CLIENT_URL || 'http://localhost:3000'}`);
});
