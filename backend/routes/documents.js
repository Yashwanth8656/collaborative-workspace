const express = require('express');
const { Document, User } = require('../models');
const { verifyToken } = require('./auth');

const router = express.Router();

// Get all documents accessible to user
router.get('/', verifyToken, async (req, res) => {
  try {
    const documents = await Document.find({
      $or: [
        { isPublic: true },
        { owner: req.user.userId },
        { 'permissions.user': req.user.userId }
      ]
    })
    .populate('owner', 'username')
    .sort({ updatedAt: -1 })
    .select('-permissions');
    
    res.json({ documents });
  } catch (err) {
    console.error('Get documents error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get single document
router.get('/:id', verifyToken, async (req, res) => {
  const { id } = req.params;
  
  try {
    const doc = await Document.findById(id)
      .populate('owner', 'username')
      .populate('permissions.user', 'username');
    
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }
    
    // Check access
    const isOwner = doc.owner._id.toString() === req.user.userId;
    const isPublic = doc.isPublic;
    const hasPermission = doc.permissions.some(p => p.user._id.toString() === req.user.userId);
    const isAdmin = req.user.role === 'admin';
    
    if (!isOwner && !isPublic && !hasPermission && !isAdmin) {
      return res.status(403).json({ error: 'Access denied' });
    }
    
    // Determine user permission level
    let userPermission = 'read';
    if (isOwner) {
      userPermission = 'owner';
    } else if (hasPermission) {
      const perm = doc.permissions.find(p => p.user._id.toString() === req.user.userId);
      userPermission = perm.level;
    }
    
    res.json({ 
      document: {
        ...doc.toObject(),
        userPermission
      }
    });
  } catch (err) {
    console.error('Get document error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Create new document
router.post('/', verifyToken, async (req, res) => {
  const { title, content, isPublic } = req.body;
  
  try {
    const document = new Document({
      title: title || 'Untitled Document',
      content: content || '',
      owner: req.user.userId,
      isPublic: isPublic || false,
      version: 0
    });
    
    await document.save();
    await document.populate('owner', 'username');
    
    res.status(201).json({ 
      message: 'Document created',
      document 
    });
  } catch (err) {
    console.error('Create document error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Update document
router.put('/:id', verifyToken, async (req, res) => {
  const { id } = req.params;
  const { title, content, isPublic } = req.body;
  
  try {
    const doc = await Document.findById(id);
    
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }
    
    // Check write permission
    const isOwner = doc.owner.toString() === req.user.userId;
    const permission = doc.permissions.find(p => p.user.toString() === req.user.userId);
    const canWrite = isOwner || (permission && ['write', 'admin'].includes(permission.level));
    
    if (!canWrite) {
      return res.status(403).json({ error: 'Access denied' });
    }
    
    // Update fields
    if (title !== undefined) doc.title = title;
    if (content !== undefined) doc.content = content;
    if (isPublic !== undefined && isOwner) doc.isPublic = isPublic;
    
    await doc.save();
    await doc.populate('owner', 'username');
    
    res.json({ 
      message: 'Document updated',
      document: doc 
    });
  } catch (err) {
    console.error('Update document error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Delete document
router.delete('/:id', verifyToken, async (req, res) => {
  const { id } = req.params;
  
  try {
    const doc = await Document.findOneAndDelete({
      _id: id,
      owner: req.user.userId
    });
    
    if (!doc) {
      return res.status(403).json({ error: 'Access denied or document not found' });
    }
    
    res.json({ message: 'Document deleted' });
  } catch (err) {
    console.error('Delete document error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Share document with user
router.post('/:id/share', verifyToken, async (req, res) => {
  const { id } = req.params;
  const { userId, permissionLevel } = req.body;
  
  try {
    const doc = await Document.findById(id);
    
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }
    
    // Only owner can share
    if (doc.owner.toString() !== req.user.userId) {
      return res.status(403).json({ error: 'Only owner can share documents' });
    }
    
    // Check if user exists
    const targetUser = await User.findById(userId);
    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    // Check if permission already exists
    const existingPermIndex = doc.permissions.findIndex(
      p => p.user.toString() === userId
    );
    
    if (existingPermIndex > -1) {
      // Update existing permission
      doc.permissions[existingPermIndex].level = permissionLevel || 'read';
    } else {
      // Add new permission
      doc.permissions.push({
        user: userId,
        level: permissionLevel || 'read',
        grantedAt: new Date()
      });
    }
    
    await doc.save();
    
    res.json({ message: 'Document shared successfully' });
  } catch (err) {
    console.error('Share document error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Remove user access
router.delete('/:id/share/:userId', verifyToken, async (req, res) => {
  const { id, userId } = req.params;
  
  try {
    const doc = await Document.findById(id);
    
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }
    
    // Only owner can remove access
    if (doc.owner.toString() !== req.user.userId) {
      return res.status(403).json({ error: 'Only owner can remove access' });
    }
    
    // Remove permission
    doc.permissions = doc.permissions.filter(
      p => p.user.toString() !== userId
    );
    
    await doc.save();
    
    res.json({ message: 'Access removed' });
  } catch (err) {
    console.error('Remove access error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get document collaborators
router.get('/:id/collaborators', verifyToken, async (req, res) => {
  const { id } = req.params;
  
  try {
    const doc = await Document.findById(id)
      .populate('owner', 'username email')
      .populate('permissions.user', 'username email');
    
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }
    
    // Check access
    const isOwner = doc.owner._id.toString() === req.user.userId;
    if (!isOwner && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied' });
    }
    
    res.json({ 
      owner: doc.owner,
      collaborators: doc.permissions 
    });
  } catch (err) {
    console.error('Get collaborators error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;