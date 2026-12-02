const express = require('express');
const router = express.Router();
const {
  markCompleted,
  addPoints,
  getMyCompletions,
  getCompletionsByClass,
  getRecentCompletions,
  getCompletionsByActivity,
  getCompletionsByClassAll,
  getCompletionsForStudent,
} = require('../controllers/completionController');
const { protect } = require('../middleware/auth');

router.post('/', protect, markCompleted);
router.post('/points/add', protect, addPoints);
router.get('/mine', protect, getMyCompletions);
router.get('/recent', protect, getRecentCompletions);
router.get('/class/:classId', protect, getCompletionsByClass);
router.get('/class-all/:classId', protect, getCompletionsByClassAll);
router.get('/activity/:activityId', protect, getCompletionsByActivity);
router.get('/class/:classId/student/:studentId', protect, getCompletionsForStudent);

module.exports = router;
