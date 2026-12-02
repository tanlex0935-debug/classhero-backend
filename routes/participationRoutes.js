const express = require('express');
const router = express.Router();
const {
  recordParticipation,
  getStudentParticipation,
  getAllParticipation,
  getParticipationDashboard,
  getParticipationAnalytics,
} = require('../controllers/participationController');
const { protect, teacherOnly } = require('../middleware/auth');

router.post('/', protect, teacherOnly, recordParticipation);
router.get('/', protect, getAllParticipation);
router.get('/dashboard', protect, getParticipationDashboard);
router.get('/analytics', protect, getParticipationAnalytics);
router.get('/student/:studentId', protect, getStudentParticipation);

module.exports = router;
