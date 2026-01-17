const mongoose = require('mongoose');

// User Schema
const userSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    minlength: 3,
    maxlength: 50
  },
  email: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true
  },
  password: {
    type: String,
    required: true,
    minlength: 6
  },
  role: {
    type: String,
    enum: ['user', 'admin'],
    default: 'user'
  },
  lastLogin: {
    type: Date
  }
}, {
  timestamps: true
});

// Document Schema
const documentSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
    default: 'Untitled Document'
  },
  content: {
    type: String,
    default: ''
  },
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  isPublic: {
    type: Boolean,
    default: false
  },
  version: {
    type: Number,
    default: 0
  },
  permissions: [{
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    level: {
      type: String,
      enum: ['read', 'write', 'admin'],
      default: 'read'
    },
    grantedAt: {
      type: Date,
      default: Date.now
    }
  }]
}, {
  timestamps: true
});

// Document Operation Schema (for OT)
const operationSchema = new mongoose.Schema({
  document: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Document',
    required: true
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  operationType: {
    type: String,
    enum: ['insert', 'delete', 'replace'],
    required: true
  },
  operationData: {
    type: mongoose.Schema.Types.Mixed,
    required: true
  },
  version: {
    type: Number,
    required: true
  }
}, {
  timestamps: true
});

// Indexes for better performance
documentSchema.index({ owner: 1, updatedAt: -1 });
documentSchema.index({ 'permissions.user': 1 });
operationSchema.index({ document: 1, version: 1 });

// Models
const User = mongoose.model('User', userSchema);
const Document = mongoose.model('Document', documentSchema);
const Operation = mongoose.model('Operation', operationSchema);

module.exports = {
  User,
  Document,
  Operation
};