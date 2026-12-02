const path = require('path');
const fs = require('fs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { sendNotificationEmail } = require('../utils/emailService');

// Helper: Generate JWT token
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: '30d',
  });
};

// Helper: Format user object
const formatUser = (user) => {
  const image = user.profileImage || user.avatar || '';
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    classIds: user.classIds || [],
    points: user.points || 0,
    streak: user.streak || 0,
    completed: user.completed || 0,
    weeklyCompleted: user.weeklyCompleted || 0,
    weeklyTarget: user.weeklyTarget || 20,
    school: user.school,
    gradeSection: user.gradeSection,
    phone: user.phone || '',
    profileImage: image,
    profilePicture: image,
    avatar: image,
    emailNotifications: user.emailNotifications !== false,
    totalStudents: user.totalStudents || 0,
    totalPointsGiven: user.totalPointsGiven || 0,
  };
};

// @desc   Register a new user
// @route  POST /api/auth/register
// @access Public
const register = async (req, res) => {
  try {
    const { name, email, password, role, school, gradeSection } = req.body;
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const trimmedName = typeof name === 'string' ? name.trim() : '';

    if (!trimmedName || !normalizedEmail || !password) {
      return res.status(400).json({ message: 'Please provide name, email, and password' });
    }

    const userExists = await User.findOne({ email: normalizedEmail });
    if (userExists) {
      return res.status(400).json({ message: 'User with this email already exists' });
    }

    const userData = {
      name: trimmedName,
      email: normalizedEmail,
      password,
      role: role || 'student',
    };

    if (role === 'teacher') {
      userData.school = school || null;
      userData.totalStudents = 0;
      userData.totalPointsGiven = 0;
    } else {
      userData.gradeSection = gradeSection || 'Unassigned';
      userData.points = 0;
      userData.streak = 0;
      userData.completed = 0;
      userData.weeklyCompleted = 0;
      userData.weeklyTarget = 20;
      userData.classIds = [];
    }

    const user = await User.create(userData);

    res.status(201).json({
      message: `${role === 'teacher' ? 'Teacher' : 'Student'} account created!`,
      token: generateToken(user._id),
      user: formatUser(user),
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ message: 'Server error during registration', error: error.message });
  }
};

// @desc   Login user
// @route  POST /api/auth/login
// @access Public
const login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    if (!normalizedEmail || !password) {
      return res.status(400).json({ message: 'Please provide email and password' });
    }

    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    res.json({
      message: 'Signed in successfully!',
      token: generateToken(user._id),
      user: formatUser(user),
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Server error during login', error: error.message });
  }
};

// @desc   Get current user profile
// @route  GET /api/auth/me
// @access Private
const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json(formatUser(user));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Update current user profile
// @route  PUT /api/auth/profile or PUT /api/auth/me
// @access Private
const updateProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const { name, email, school, gradeSection, phone, profileImage, avatar, profilePicture } = req.body;

    if (name && name.trim()) {
      user.name = name.trim();
    }

    if (email && email.trim().toLowerCase() !== user.email) {
      const emailLower = email.trim().toLowerCase();
      const existing = await User.findOne({ email: emailLower });
      if (existing && existing._id.toString() !== user._id.toString()) {
        return res.status(400).json({ message: 'Email is already in use by another account' });
      }
      user.email = emailLower;
    }

    if (user.role === 'teacher') {
      if (school !== undefined) user.school = school.trim();
    } else {
      if (gradeSection !== undefined) user.gradeSection = gradeSection.trim();
    }

    if (phone !== undefined) {
      user.phone = phone.trim();
    }

    const incomingImage =
      profileImage !== undefined
        ? profileImage
        : avatar !== undefined
        ? avatar
        : profilePicture;

    if (incomingImage !== undefined) {
      user.profileImage = incomingImage;
      user.avatar = incomingImage;
    }

    if (req.body.emailNotifications !== undefined) {
      user.emailNotifications = Boolean(req.body.emailNotifications);
    }

    await user.save();

    res.json({
      message: 'Profile updated successfully',
      user: formatUser(user),
    });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ message: 'Server error updating profile', error: error.message });
  }
};

// @desc   Upload profile photo
// @route  POST /api/auth/profile/photo
// @access Private
const uploadProfilePhoto = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No image file uploaded' });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Delete previous local photo if exists
    if (user.profileImage && user.profileImage.startsWith('/uploads/profiles/')) {
      const oldPath = path.join(__dirname, '..', user.profileImage);
      if (fs.existsSync(oldPath)) {
        try { fs.unlinkSync(oldPath); } catch (_) {}
      }
    }

    const photoUrl = `/uploads/profiles/${req.file.filename}`;
    user.profileImage = photoUrl;
    user.avatar = photoUrl;
    await user.save();

    res.json({
      success: true,
      message: 'Profile photo uploaded successfully',
      profileImage: photoUrl,
      avatar: photoUrl,
      user: formatUser(user),
    });
  } catch (error) {
    console.error('Upload profile photo error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to upload profile photo',
      error: error.message,
    });
  }
};

// @desc   Remove profile photo
// @route  DELETE /api/auth/profile/photo
// @access Private
const removeProfilePhoto = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (user.profileImage && user.profileImage.startsWith('/uploads/profiles/')) {
      const oldPath = path.join(__dirname, '..', user.profileImage);
      if (fs.existsSync(oldPath)) {
        try { fs.unlinkSync(oldPath); } catch (_) {}
      }
    }

    user.profileImage = '';
    user.avatar = '';
    await user.save();

    res.json({
      success: true,
      message: 'Profile photo removed successfully',
      profileImage: '',
      user: formatUser(user),
    });
  } catch (error) {
    console.error('Remove profile photo error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to remove profile photo',
      error: error.message,
    });
  }
};

// @desc   Change password
// @route  PUT /api/auth/change-password
// @access Private
const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: 'Please provide both current and new password' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters long' });
    }

    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const isMatch = await user.matchPassword(currentPassword);
    if (!isMatch) {
      return res.status(400).json({ message: 'Current password is incorrect' });
    }

    user.password = newPassword;
    await user.save();

    res.json({ message: 'Password changed successfully' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ message: 'Server error changing password', error: error.message });
  }
};

// @desc   Update email notification preference
// @route  PUT /api/auth/notifications (or PUT /api/users/notifications)
// @access Private
const updateNotificationPreferences = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const { emailNotifications } = req.body;
    user.emailNotifications =
      emailNotifications !== undefined ? Boolean(emailNotifications) : !user.emailNotifications;
    await user.save();

    if (user.emailNotifications && user.email) {
      sendNotificationEmail({
        to: user.email,
        subject: 'ClassHero Email Notifications Enabled',
        title: 'Email Notifications Enabled! 🔔',
        message: `<p>Hi <strong>${user.name || 'ClassHero User'}</strong>,</p>
          <p>You have enabled Gmail notifications for your <strong>ClassHero</strong> account.</p>
          <p>You will now receive instant updates whenever new activities are posted or participation points are awarded!</p>`,
      });
    }

    res.json({
      success: true,
      message: `Email notifications ${user.emailNotifications ? 'enabled' : 'disabled'}`,
      emailNotifications: user.emailNotifications,
      user: formatUser(user),
    });
  } catch (error) {
    console.error('Update notifications error:', error);
    res.status(500).json({ message: 'Server error updating notifications', error: error.message });
  }
};

const updateNotifications = updateNotificationPreferences;

module.exports = {
  register,
  login,
  getMe,
  updateProfile,
  uploadProfilePhoto,
  removeProfilePhoto,
  changePassword,
  updateNotificationPreferences,
  updateNotifications,
};
