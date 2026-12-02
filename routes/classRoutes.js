const express = require('express');
const router = express.Router();
const {
  getMyClasses,
  createClass,
  getClass,
  deleteClass,
  getClassStudents,
  getStudentClasses,
  sendJoinRequest,
  getJoinRequests,
  approveJoinRequest,
  rejectJoinRequest,
} = require('../controllers/classController');
const { getActivities, createActivity } = require('../controllers/activityController');
const { protect, teacherOnly } = require('../middleware/auth');

// Classes CRUD
router.get('/', protect, getMyClasses);
router.post('/', protect, teacherOnly, createClass);
router.get('/student/mine', protect, getStudentClasses);
router.get('/:id', protect, getClass);
router.delete('/:id', protect, teacherOnly, deleteClass);
router.get('/:id/students', protect, getClassStudents);

// Activities inside a class
router.get('/:classId/activities', protect, getActivities);
router.post('/:classId/activities', protect, teacherOnly, createActivity);

// Join requests
router.post('/join', protect, sendJoinRequest);
router.post('/request-join', protect, sendJoinRequest);
router.post('/:id/join-request', protect, sendJoinRequest);
router.get('/:id/join-requests', protect, teacherOnly, getJoinRequests);
router.post('/:id/join-requests/:reqId/approve', protect, teacherOnly, approveJoinRequest);
router.delete('/:id/join-requests/:reqId', protect, teacherOnly, rejectJoinRequest);

module.exports = router;
