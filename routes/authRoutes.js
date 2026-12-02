const express = require('express');
const router = express.Router();
const {
  register,
  login,
  getMe,
  updateProfile,
  uploadProfilePhoto,
  removeProfilePhoto,
  changePassword,
  updateNotificationPreferences,
} = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const { uploadProfileImage } = require('../middleware/upload');

router.post('/register', register);
router.post('/login', login);
router.get('/me', protect, getMe);
router.put('/me', protect, updateProfile);
router.put('/profile', protect, updateProfile);
router.put('/notifications', protect, updateNotificationPreferences);
router.post('/notifications', protect, updateNotificationPreferences);
router.post('/profile/photo', protect, uploadProfileImage.single('photo'), uploadProfilePhoto);
router.delete('/profile/photo', protect, removeProfilePhoto);
router.put('/change-password', protect, changePassword);
router.post('/logout', (req, res) => res.json({ message: 'Logged out successfully' }));

module.exports = router;
