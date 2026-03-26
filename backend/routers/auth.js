const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const User = require('../models/User');
// const PendingTenant = require('../models/PendingTenant'); ❌ not needed
const authMiddleware = require('../middleware/auth');

const router = express.Router();

/* =========================
   SIGNUP ROUTE
========================= */
router.post('/signup', async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ message: 'Database not connected' });
    }

    const {
      name,
      email,
      password,
      role,
      phone,
      address,
      age,
      occupation,
      idType,
      idNumber,
      emergencyContactName,
      emergencyContactPhone,
      emergencyContactRelation
    } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email and password are required' });
    }

    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }

    const normalizedEmail = email.toLowerCase().trim();

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(400).json({ message: 'User already exists' });
    }

    const normalizeIdNumber = (type, value) => {
      const v = (value || '').trim();
      if (!v) return '';
      if ((type || '').toLowerCase() === 'aadhaar') {
        if (/\s/.test(v)) return v;
        const digits = v.replace(/\D/g, '');
        return digits.replace(/(.{4})/g, '$1 ').trim();
      }
      return v;
    };

    const formattedIdNumber = normalizeIdNumber(idType, idNumber);

    // ✅ AUTO APPROVED USER
    const user = new User({
      name: name.trim(),
      email: normalizedEmail,
      password,
      role: role || 'tenant',
      approved: true, // 🔥 changed here
      phone: phone ? phone.trim() : '',
      address: address ? address.trim() : '',
      age: age ? parseInt(age) : undefined,
      occupation: occupation ? occupation.trim() : '',
      idType: idType || undefined,
      idNumber: formattedIdNumber,
      emergencyContact: {
        name: emergencyContactName ? emergencyContactName.trim() : '',
        phone: emergencyContactPhone ? emergencyContactPhone.trim() : '',
        relation: emergencyContactRelation ? emergencyContactRelation.trim() : ''
      }
    });

    await user.save();

    const token = jwt.sign(
      { userId: user._id },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.status(201).json({
      message: 'User created successfully',
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role
      }
    });

  } catch (error) {
    console.error('❌ Signup error:', error.message);
    res.status(500).json({
      message: 'Server error',
      error: error.message
    });
  }
});

/* =========================
   LOGIN ROUTE
========================= */
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password required' });
    }

    const normalizedEmail = email.toLowerCase().trim();

    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    // ❌ REMOVED approval check

    if (user.status === 'moved-out') {
      return res.status(403).json({ 
        message: 'Your account has been deactivated. Please contact the PG owner.',
        status: 'moved-out',
        moveOutDate: user.moveOutDate
      });
    }

    user.lastLogin = new Date();
    await user.save();

    const token = jwt.sign(
      { userId: user._id },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status,
        moveOutDate: user.moveOutDate,
        approved: user.approved
      }
    });

  } catch (error) {
    console.error('❌ Login error:', error.message);
    res.status(500).json({ message: 'Server error' });
  }
});
module.exports=router;