// MongoDB Database Seed Script
// Run this file with: node seed.js

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();

// Import models
const { User, Document } = require('./models');

// MongoDB connection
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/collaborative_workspace';

async function seedDatabase() {
  try {
    // Connect to MongoDB
    await mongoose.connect(MONGODB_URI);
    
    console.log('Connected to MongoDB');
    
    // Clear existing data (optional - remove in production)
    await User.deleteMany({});
    await Document.deleteMany({});
    console.log('Cleared existing data');
    
    // Create users
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash('password123', salt);
    
    const adminUser = new User({
      username: 'admin',
      email: 'admin@example.com',
      password: hashedPassword,
      role: 'admin'
    });
    await adminUser.save();
    console.log('Created admin user');
    
    const testUser = new User({
      username: 'testuser',
      email: 'test@example.com',
      password: hashedPassword,
      role: 'user'
    });
    await testUser.save();
    console.log('Created test user');
    
    const user2 = new User({
      username: 'john_doe',
      email: 'john@example.com',
      password: hashedPassword,
      role: 'user'
    });
    await user2.save();
    console.log('Created john_doe user');
    
    // Create sample documents
    const publicDoc = new Document({
      title: 'Welcome to Collaborative Workspace',
      content: 'This is a public document that everyone can read. Try editing it in real-time with other users!',
      owner: adminUser._id,
      isPublic: true,
      version: 0
    });
    await publicDoc.save();
    console.log('Created public document');
    
    const privateDoc = new Document({
      title: 'Admin\'s Private Notes',
      content: 'These are private notes only accessible to the owner.',
      owner: adminUser._id,
      isPublic: false,
      version: 0
    });
    await privateDoc.save();
    console.log('Created private document');
    
    const sharedDoc = new Document({
      title: 'Shared Project Documentation',
      content: 'This document is shared with specific collaborators.',
      owner: adminUser._id,
      isPublic: false,
      version: 0,
      permissions: [
        {
          user: testUser._id,
          level: 'write',
          grantedAt: new Date()
        },
        {
          user: user2._id,
          level: 'read',
          grantedAt: new Date()
        }
      ]
    });
    await sharedDoc.save();
    console.log('Created shared document');
    
    console.log('\n=== Database seeded successfully! ===\n');
    console.log('Test credentials:');
    console.log('Email: admin@example.com | Password: password123 (Admin)');
    console.log('Email: test@example.com | Password: password123 (User)');
    console.log('Email: john@example.com | Password: password123 (User)');
    console.log('\n');
    
    // Close connection
    await mongoose.connection.close();
    console.log('Database connection closed');
    
  } catch (err) {
    console.error('Seed error:', err);
    process.exit(1);
  }
}

// Run seed
seedDatabase();