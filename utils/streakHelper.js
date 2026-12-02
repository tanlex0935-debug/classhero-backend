const User = require('../models/User');

/**
 * Updates a student's daily streak, lastActivityDate, and optional counter increments
 * whenever they complete an activity or game attempt.
 *
 * @param {string|import('mongoose').Types.ObjectId} studentId
 * @param {Object} [increments]
 * @param {number} [increments.points=0]
 * @param {number} [increments.completed=0]
 * @param {number} [increments.weeklyCompleted=0]
 * @returns {Promise<number>} Updated streak count
 */
async function updateStudentStreak(
  studentId,
  { points = 0, completed = 0, weeklyCompleted = 0 } = {}
) {
  const user = await User.findById(studentId);
  if (!user) return 0;

  const now = new Date();
  const todayStart = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

  if (!user.lastActivityDate) {
    user.streak = 1;
  } else {
    const last = new Date(user.lastActivityDate);
    if (isNaN(last.getTime())) {
      user.streak = 1;
    } else {
      const lastStart = Date.UTC(last.getFullYear(), last.getMonth(), last.getDate());
      const diffDays = Math.round((todayStart - lastStart) / (1000 * 60 * 60 * 24));

      if (diffDays > 1 || diffDays < 0) {
        user.streak = 1;
      } else if (diffDays === 1) {
        user.streak = (user.streak || 0) + 1;
      } else if (diffDays === 0 && (user.streak || 0) === 0) {
        user.streak = 1;
      }
    }
  }

  user.lastActivityDate = now;
  if (points > 0) user.points = (user.points || 0) + points;
  if (completed > 0) user.completed = (user.completed || 0) + completed;
  if (weeklyCompleted > 0) {
    user.weeklyCompleted = (user.weeklyCompleted || 0) + weeklyCompleted;
  }

  await user.save();
  return user.streak || 0;
}

module.exports = { updateStudentStreak };
