const mongoose = require('mongoose');
const CompletedActivity = require('../models/CompletedActivity');
const GameAttempt = require('../models/GameAttempt');
const ParticipationRecord = require('../models/ParticipationRecord');
const Activity = require('../models/Activity');
const Class = require('../models/Class');
const User = require('../models/User');
const { sendNotificationEmail } = require('../utils/emailService');
const { updateStudentStreak } = require('../utils/streakHelper');

// @desc   Mark an activity as completed
// @route  POST /api/completions
// @access Private (student)
const markCompleted = async (req, res) => {
  try {
    const {
      classId,
      activityId,
      activityTitle,
      correct,
      totalItems,
      answers,
      timeLimit,
      timeSpent,
      timedOut,
      completionStatus,
    } = req.body;
    const studentId = req.user._id.toString();

    if (!classId || !activityId || !activityTitle) {
      return res.status(400).json({ message: 'classId, activityId, and activityTitle are required' });
    }

    // Get student name
    const student = await User.findById(studentId);
    const studentName = student ? student.name : 'Student';

    const percent = totalItems === 0 ? 0 : (correct / totalItems) * 100;
    const isTimedOut = Boolean(timedOut) || completionStatus === 'timeout';
    const resolvedStatus = isTimedOut ? 'timeout' : 'completed';
    const resolvedTimeSpent = timeSpent !== undefined ? Math.max(0, Number(timeSpent) || 0) : 0;
    const resolvedTimeLimit = timeLimit !== undefined ? Math.max(1, Number(timeLimit) || 2) : 2;

    // Upsert completion
    const completion = await CompletedActivity.findOneAndUpdate(
      { studentId, activityId },
      {
        studentId,
        classId,
        activityId,
        activityTitle,
        studentName,
        correct: correct || 0,
        totalItems: totalItems || 0,
        percent,
        timeLimit: resolvedTimeLimit,
        timeSpent: resolvedTimeSpent,
        timedOut: isTimedOut,
        completionStatus: resolvedStatus,
        answers: answers || {},
        completedAt: new Date(),
      },
      { upsert: true, new: true }
    );

    // Also record a GameAttempt entry if activityId is a valid ObjectId
    if (mongoose.Types.ObjectId.isValid(activityId)) {
      try {
        await GameAttempt.create({
          studentId: req.user._id,
          gameId: activityId,
          score: correct || 0,
          pointsEarned: Math.round((percent / 100) * 50),
          timeSpent: resolvedTimeSpent,
          timedOut: isTimedOut,
          completionStatus: resolvedStatus,
          answers: answers || {},
        });
      } catch (_) {}
    }

    const updatedStreak = await updateStudentStreak(studentId, {
      completed: 1,
      weeklyCompleted: 1,
    });

    // Also record a ParticipationRecord so Teacher Participation Analytics reflects live completions
    let cls = null;
    try {
      cls = mongoose.Types.ObjectId.isValid(classId)
        ? await Class.findById(classId).populate('teacherId', 'name email emailNotifications')
        : null;
      const teacherRefId =
        cls && cls.teacherId
          ? cls.teacherId._id || cls.teacherId
          : undefined;
      await ParticipationRecord.create({
        studentId: req.user._id,
        teacherId: teacherRefId,
        activity: activityTitle,
        participationType: 'Activity',
        points: Math.round(percent),
        date: new Date(),
        remarks: `Score: ${correct || 0}/${totalItems || 0}`,
      });
    } catch (_) {}

    // Send Gmail notification to the Teacher & Student (non-blocking)
    try {
      const classNameLabel = cls && cls.className ? cls.className : 'your class';

      // 1. Notify Teacher if teacher.emailNotifications !== false
      let teacher =
        cls && cls.teacherId && typeof cls.teacherId === 'object' && cls.teacherId.email
          ? cls.teacherId
          : null;
      if (!teacher && cls && cls.teacherId) {
        teacher = await User.findById(cls.teacherId).select('name email emailNotifications');
      }
      if (!teacher && mongoose.Types.ObjectId.isValid(activityId)) {
        const actDoc = await Activity.findById(activityId).select('teacherId');
        if (actDoc && actDoc.teacherId) {
          teacher = await User.findById(actDoc.teacherId).select('name email emailNotifications');
        }
      }

      if (teacher && teacher.email && teacher.emailNotifications !== false) {
        sendNotificationEmail({
          to: teacher.email,
          subject: `Student Activity Submission: ${activityTitle} - ClassHero`,
          title: `Student Activity Completed`,
          message: `<p>Hi <strong>${teacher.name || 'Teacher'}</strong>,</p>
            <p><strong>${studentName}</strong> has joined/completed the activity <strong>'${activityTitle}'</strong> in <strong>${classNameLabel}</strong>.</p>
            <p><strong>Score:</strong> ${correct || 0}/${totalItems || 0} (${Math.round(percent)}%)</p>`,
        });
      }

      // 2. Notify Student if student.emailNotifications !== false
      if (student && student.email && student.emailNotifications !== false) {
        sendNotificationEmail({
          to: student.email,
          subject: `Activity Completed: ${activityTitle}`,
          title: `Activity Completed! 🌟`,
          message: `<p>Hi <strong>${studentName}</strong>,</p>
            <p>You completed <strong>"${activityTitle}"</strong> with a score of <strong>${correct || 0}/${totalItems || 0} (${Math.round(percent)}%)</strong>.</p>
            <p>Keep up the awesome streak on ClassHero!</p>`,
        });
      }
    } catch (emailErr) {
      console.error('Error sending activity completion email:', emailErr.message);
    }

    res.status(201).json({
      message: 'Activity marked as completed!',
      completion,
      streak: updatedStreak,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Add points to the current student
// @route  POST /api/points/add
// @access Private (student)
const addPoints = async (req, res) => {
  try {
    const { points } = req.body;
    if (!points || points <= 0) return res.status(400).json({ message: 'Points must be positive' });

    const user = await User.findByIdAndUpdate(
      req.user._id,
      {
        $inc: { points },
      },
      { new: true }
    );

    res.json({ message: `${points} points added!`, points: user.points });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get current student's completed activities
// @route  GET /api/completions/mine
// @access Private (student)
const getMyCompletions = async (req, res) => {
  try {
    const completions = await CompletedActivity.find({ studentId: req.user._id.toString() })
      .sort({ completedAt: -1 });
    res.json(completions);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get completions for a specific class (student)
// @route  GET /api/completions/class/:classId
// @access Private (student)
const getCompletionsByClass = async (req, res) => {
  try {
    const completions = await CompletedActivity.find({
      studentId: req.user._id.toString(),
      classId: req.params.classId,
    });
    res.json(completions);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get recent completions (homepage)
// @route  GET /api/completions/recent
// @access Private (student)
const getRecentCompletions = async (req, res) => {
  try {
    const completions = await CompletedActivity.find({ studentId: req.user._id.toString() })
      .sort({ completedAt: -1 })
      .limit(5);
    res.json(completions);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get all completions for a specific activity (teacher view)
// @route  GET /api/completions/activity/:activityId
// @access Private (teacher)
const getCompletionsByActivity = async (req, res) => {
  try {
    const completions = await CompletedActivity.find({ activityId: req.params.activityId })
      .sort({ completedAt: -1 });
    res.json(completions);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get all completions for a class (teacher view)
// @route  GET /api/completions/class-all/:classId
// @access Private (teacher)
const getCompletionsByClassAll = async (req, res) => {
  try {
    const completions = await CompletedActivity.find({ classId: req.params.classId });
    res.json(completions);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get completions for a specific student in a class
// @route  GET /api/completions/class/:classId/student/:studentId
// @access Private (teacher)
const getCompletionsForStudent = async (req, res) => {
  try {
    const completions = await CompletedActivity.find({
      classId: req.params.classId,
      studentId: req.params.studentId,
    }).sort({ completedAt: -1 });
    res.json(completions);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

module.exports = {
  markCompleted,
  addPoints,
  getMyCompletions,
  getCompletionsByClass,
  getRecentCompletions,
  getCompletionsByActivity,
  getCompletionsByClassAll,
  getCompletionsForStudent,
};
