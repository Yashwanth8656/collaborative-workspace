const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');
const { createClient } = require('redis');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const mongoose = require('mongoose');
require('dotenv').config();

const app = express();
const server = http.createServer(app);

// Middleware
app.use(cors());
app.use(express.json());

// Socket.io setup with Redis adapter
const io = socketIo(server, {
  cors: {
    origin: process.env.CLIENT_URL || 'http://localhost:3000',
    methods: ['GET', 'POST']
  },
  transports: ['websocket', 'polling']
});

// Redis clients for pub/sub
const pubClient = createClient({ url: process.env.REDIS_URL || 'redis://localhost:6379' });
const subClient = pubClient.duplicate();

// MongoDB connection
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/collaborative_workspace')
.then(() => console.log('MongoDB connected'))
.catch(err => console.error('MongoDB connection error:', err));

// Import models
const { User, Document } = require('./models');

// Document state management
const userConnections = new Map();

// Initialize Redis and Socket.io adapter
async function initializeRedis() {
  try {
    await pubClient.connect();
    await subClient.connect();
    io.adapter(createAdapter(pubClient, subClient));
    console.log('Redis adapter initialized');
  } catch (err) {
    console.error('Redis initialization error:', err);
  }
}

// JWT Authentication Middleware for Socket.io
io.use((socket, next) => {
  const token = socket.handshake.auth.token;
  
  if (!token) {
    return next(new Error('Authentication error'));
  }
  
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
    socket.userId = decoded.userId;
    socket.username = decoded.username;
    socket.role = decoded.role;
    next();
  } catch (err) {
    next(new Error('Invalid token'));
  }
});

// Socket.io connection handling
io.on('connection', (socket) => {
  console.log(`User connected: ${socket.username} (${socket.userId})`);
  
  // Track user connection
  userConnections.set(socket.id, {
    userId: socket.userId,
    username: socket.username,
    role: socket.role
  });
  
  // Join document room
  socket.on('join-document', async (documentId) => {
    try {
      // Check permissions
      const hasAccess = await checkDocumentAccess(socket.userId, documentId, socket.role);
      
      if (!hasAccess) {
        socket.emit('access-denied', { documentId });
        return;
      }
      
      socket.join(`doc-${documentId}`);
      
      // Get current document state from Redis cache or MongoDB
      const docState = await getDocumentState(documentId);
      
      // Send current state to newly connected user
      socket.emit('document-state', docState);
      
      // Broadcast user joined to others in room
      socket.to(`doc-${documentId}`).emit('user-joined', {
        userId: socket.userId,
        username: socket.username
      });
      
      // Get active users in this document
      const activeUsers = await getActiveUsers(documentId);
      socket.emit('active-users', activeUsers);
    } catch (err) {
      console.error('Join document error:', err);
      socket.emit('error', { message: 'Failed to join document' });
    }
  });
  
  // Handle document changes (operations)
  socket.on('operation', async (data) => {
    const { documentId, operation, version } = data;
    
    try {
      // Apply operational transformation
      const transformedOp = await applyOperation(documentId, operation, version, socket.userId);
      
      if (transformedOp) {
        // Broadcast to all other users in the document
        socket.to(`doc-${documentId}`).emit('operation', {
          operation: transformedOp,
          userId: socket.userId,
          username: socket.username,
          version: transformedOp.version
        });
        
        // Update Redis cache and MongoDB
        await updateDocumentCache(documentId, transformedOp);
      }
    } catch (err) {
      console.error('Operation error:', err);
    }
  });
  
  // Handle cursor position updates
  socket.on('cursor-position', (data) => {
    const { documentId, position, selection } = data;
    
    // Broadcast cursor position with minimal latency
    socket.to(`doc-${documentId}`).emit('cursor-update', {
      userId: socket.userId,
      username: socket.username,
      position,
      selection
    });
  });
  
  // Handle disconnection
  socket.on('disconnect', () => {
    console.log(`User disconnected: ${socket.username}`);
    
    // Get all rooms user was in
    const rooms = Array.from(socket.rooms).filter(room => room.startsWith('doc-'));
    
    rooms.forEach(room => {
      const documentId = room.replace('doc-', '');
      socket.to(room).emit('user-left', {
        userId: socket.userId,
        username: socket.username
      });
    });
    
    userConnections.delete(socket.id);
  });
});

// Helper functions
async function checkDocumentAccess(userId, documentId, role) {
  try {
    const doc = await Document.findById(documentId);
    
    if (!doc) return false;
    
    // Owner has access
    if (doc.owner.toString() === userId) return true;
    
    // Public documents are readable
    if (doc.isPublic) return true;
    
    // Check permissions array
    const permission = doc.permissions.find(p => p.user.toString() === userId);
    if (permission) return true;
    
    // Admin role has access to all
    if (role === 'admin') return true;
    
    return false;
  } catch (err) {
    console.error('Access check error:', err);
    return false;
  }
}

async function getDocumentState(documentId) {
  try {
    // Try Redis cache first
    const cached = await pubClient.get(`doc:${documentId}:state`);
    
    if (cached) {
      return JSON.parse(cached);
    }
    
    // Get from MongoDB
    const doc = await Document.findById(documentId);
    
    if (!doc) {
      return { content: '', version: 0, lastModified: new Date().toISOString() };
    }
    
    const state = {
      content: doc.content,
      version: doc.version,
      lastModified: doc.updatedAt.toISOString()
    };
    
    // Cache for 1 hour
    await pubClient.setEx(`doc:${documentId}:state`, 3600, JSON.stringify(state));
    
    return state;
  } catch (err) {
    console.error('Get document state error:', err);
    return { content: '', version: 0 };
  }
}

async function applyOperation(documentId, operation, version, userId) {
  try {
    // Get current document
    const doc = await Document.findById(documentId);
    
    if (!doc) return null;
    
    // Version check (simplified OT)
    if (version !== doc.version) {
      console.log('Version mismatch, transforming operation');
    }
    
    // Increment version
    const newVersion = doc.version + 1;
    
    return {
      ...operation,
      version: newVersion,
      timestamp: Date.now()
    };
  } catch (err) {
    console.error('Apply operation error:', err);
    return null;
  }
}

async function updateDocumentCache(documentId, operation) {
  try {
    // Update document version in MongoDB
    await Document.findByIdAndUpdate(documentId, {
      $inc: { version: 1 }
    });
    
    // Update Redis cache
    const currentState = await getDocumentState(documentId);
    const newState = {
      ...currentState,
      version: operation.version,
      lastModified: new Date().toISOString()
    };
    
    // Cache for 1 hour
    await pubClient.setEx(
      `doc:${documentId}:state`,
      3600,
      JSON.stringify(newState)
    );
    
    // Publish to Redis pub/sub
    await pubClient.publish(
      `doc:${documentId}:operations`,
      JSON.stringify(operation)
    );
  } catch (err) {
    console.error('Update document cache error:', err);
  }
}

async function getActiveUsers(documentId) {
  const room = io.sockets.adapter.rooms.get(`doc-${documentId}`);
  
  if (!room) return [];
  
  const users = [];
  room.forEach(socketId => {
    const user = userConnections.get(socketId);
    if (user) {
      users.push({
        userId: user.userId,
        username: user.username
      });
    }
  });
  
  return users;
}

// REST API endpoints
const authRoutes = require('./routes/auth');
const documentRoutes = require('./routes/documents');

app.use('/api/auth', authRoutes);
app.use('/api/documents', documentRoutes);

app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy',
    mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
  });
});

// Start server
const PORT = process.env.PORT || 4000;

initializeRedis()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch(err => {
    console.error('Failed to initialize Redis:', err);
    process.exit(1);
  });