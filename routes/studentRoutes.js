const express = require('express');
const router = express.Router();
const {
  getStudents,
  getStudentById,
  getLeaderboard,
  getBadges,
  awardBadge,
  getReports,
  getTeacherDashboard,
  getStudentDashboard,
} = require('../controllers/studentController');
const { getMyJoinRequests } = require('../controllers/classController');
const { updateNotifications } = require('../controllers/authController');
const { protect, teacherOnly } = require('../middleware/auth');

router.get('/students', protect, getStudents);
router.get('/students/:id', protect, getStudentById);
router.put('/users/notifications', protect, updateNotifications);
router.post('/users/notifications', protect, updateNotifications);

router.get('/leaderboard', protect, getLeaderboard);
router.get('/badges', protect, getBadges);
router.post('/badges', protect, teacherOnly, awardBadge);
router.get('/reports', protect, teacherOnly, getReports);

router.get('/dashboard/teacher', protect, teacherOnly, getTeacherDashboard);
router.get('/dashboard/student', protect, getStudentDashboard);

// Join requests for current student
router.get('/join-requests/mine', protect, getMyJoinRequests);

module.exports = router;
