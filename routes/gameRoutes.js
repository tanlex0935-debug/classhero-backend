const express = require('express');
const router = express.Router();
const {
  createGame,
  getGames,
  getGameById,
  updateGame,
  deleteGame,
  attemptGame,
  getGameAttempts,
} = require('../controllers/gameController');
const { getStudentActivities } = require('../controllers/activityController');
const { protect, teacherOnly } = require('../middleware/auth');

router.get('/student', protect, getStudentActivities);
router.post('/', protect, teacherOnly, createGame);
router.get('/', protect, getGames);
router.get('/:id', protect, getGameById);
router.put('/:id', protect, teacherOnly, updateGame);
router.delete('/:id', protect, teacherOnly, deleteGame);

router.post('/:id/attempt', protect, attemptGame);
router.get('/:id/attempts', protect, getGameAttempts);

module.exports = router;
