const express = require('express');
const router = express.Router();
const {
  getActivity,
  getStudentActivities,
  updateActivity,
  deleteActivity,
} = require('../controllers/activityController');
const { protect, teacherOnly } = require('../middleware/auth');

router.get('/student/all', protect, getStudentActivities);
router.get('/student', protect, getStudentActivities);
router.get('/:activityId', protect, getActivity);
router.put('/:activityId', protect, teacherOnly, updateActivity);
router.delete('/:activityId', protect, teacherOnly, deleteActivity);

module.exports = router;
