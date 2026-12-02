const Activity = require('../models/Activity');
const LearningGame = require('../models/LearningGame');
const Class = require('../models/Class');
const User = require('../models/User');
const JoinRequest = require('../models/JoinRequest');
const CompletedActivity = require('../models/CompletedActivity');
const GameAttempt = require('../models/GameAttempt');
const { sendNotificationEmail } = require('../utils/emailService');

// @desc   Get all activities for a class
// @route  GET /api/classes/:classId/activities
// @access Private
const getActivities = async (req, res) => {
  try {
    const classId = String(req.params.classId || '');
    const filter = { classId };
    if (req.user && req.user.role === 'student') {
      const studentIdStr = req.user._id.toString();
      const cls = await Class.findById(classId).select('students');
      const isEnrolled =
        cls &&
        Array.isArray(cls.students) &&
        cls.students.map(String).includes(studentIdStr);
      if (!isEnrolled) {
        return res.json([]);
      }
      filter.status = { $ne: 'draft' };
    }
    const activities = await Activity.find(filter).sort({ createdAt: 1 });
    res.json(activities);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Create a new activity
// @route  POST /api/classes/:classId/activities
// @access Private (teacher)
const createActivity = async (req, res) => {
  try {
    const {
      title,
      type,
      subject,
      description,
      instructions,
      points,
      pointsPerWord,
      duration,
      timeLimit,
      timeLimitSeconds,
      questionTimeSeconds,
      bossName,
      bossHp,
      status,
      questions,
      subActivities,
      sentences,
      answers,
      pairs,
      leftShuffled,
      rightShuffled,
      words,
      scrambledWords,
      games,
    } = req.body;

    if (!title || !type) {
      return res.status(400).json({ message: 'Title and type are required' });
    }

    const resolvedMinutes =
      timeLimit !== undefined
        ? Number(timeLimit)
        : duration !== undefined
          ? Number(duration)
          : 2;
    const validMinutes = resolvedMinutes > 0 ? resolvedMinutes : 2;

    const normalizedSentences = Array.isArray(sentences)
      ? sentences.map((s) => String(s).replace(/_+/g, '___'))
      : [];

    const normalizedQuestions = Array.isArray(questions)
      ? questions.map((q) => {
          if (type === 'fill_blanks' && q && typeof q === 'object') {
            return {
              ...q,
              questionText: q.questionText
                ? String(q.questionText).replace(/_+/g, '___')
                : q.questionText,
              sentence: q.sentence
                ? String(q.sentence).replace(/_+/g, '___')
                : q.sentence,
            };
          }
          return q;
        })
      : [];

    const activity = await Activity.create({
      classId: req.params.classId,
      teacherId: req.user._id.toString(),
      title,
      type,
      subject: subject || '',
      description: description || '',
      instructions: instructions || '',
      points: points !== undefined ? Number(points) : 50,
      pointsPerWord:
        pointsPerWord !== undefined && Number(pointsPerWord) > 0
          ? Number(pointsPerWord)
          : 20,
      timeLimit: validMinutes,
      duration: validMinutes,
      timeLimitSeconds:
        timeLimitSeconds !== undefined && Number(timeLimitSeconds) > 0
          ? Number(timeLimitSeconds)
          : validMinutes * 60,
      questionTimeSeconds:
        questionTimeSeconds !== undefined && Number(questionTimeSeconds) > 0
          ? Number(questionTimeSeconds)
          : 10,
      bossName: bossName ? String(bossName).trim() : '',
      bossHp:
        bossHp !== undefined && Number(bossHp) > 0
          ? Number(bossHp)
          : Math.max(100, normalizedQuestions.length * 25),
      status: status || 'published',
      questions: normalizedQuestions,
      subActivities: subActivities || games || [],
      sentences: normalizedSentences,
      answers: answers || [],
      pairs: pairs || [],
      leftShuffled: leftShuffled || [],
      rightShuffled: rightShuffled || [],
      words: words || [],
      scrambledWords: scrambledWords || [],
      games: games || subActivities || [],
    });

    // Update activityCount in class
    const cls = await Class.findById(req.params.classId);
    if (cls) {
      const count = await Activity.countDocuments({ classId: req.params.classId });
      await Class.findByIdAndUpdate(req.params.classId, { activityCount: count });
    }

    // Send Gmail notification to enrolled students with emailNotifications !== false
    try {
      const classIdStr = String(req.params.classId || '');
      const classStudentIds = cls && Array.isArray(cls.students)
        ? cls.students.map((id) => id.toString())
        : [];
      const enrolledStudents = await User.find({
        role: 'student',
        emailNotifications: { $ne: false },
        $or: [
          { classIds: classIdStr },
          ...(classStudentIds.length > 0 ? [{ _id: { $in: classStudentIds } }] : []),
        ],
      }).select('name email emailNotifications');

      const classNameLabel = cls && cls.className ? cls.className : 'your class';
      const pointsLabel = activity.points || 50;

      for (const student of enrolledStudents) {
        if (student.email && student.emailNotifications !== false) {
          sendNotificationEmail({
            to: student.email,
            subject: `New Activity in ${classNameLabel}: ${activity.title}`,
            title: `New Activity Posted! 🎯`,
            message: `<p>Hi <strong>${student.name || 'Student'}</strong>,</p>
              <p>A new activity <strong>"${activity.title}"</strong> has been posted in <strong>${classNameLabel}</strong>.</p>
              <p><strong>Type:</strong> ${activity.type} &nbsp;|&nbsp; <strong>Points:</strong> ${pointsLabel} pts</p>
              <p>Log in to ClassHero to complete it and boost your leaderboard rank!</p>`,
          });
        }
      }
    } catch (emailErr) {
      console.error('Error sending new activity notification emails:', emailErr.message);
    }

    res.status(201).json({ message: 'Activity created!', activity });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get a single activity
// @route  GET /api/activities/:activityId
// @access Private
const getActivity = async (req, res) => {
  try {
    let activity = await Activity.findById(req.params.activityId);
    if (!activity) {
      // Check if it's a LearningGame
      const game = await LearningGame.findById(req.params.activityId);
      if (game) {
        // Notify teacher if a student joins/starts the game
        if (req.user && req.user.role === 'student') {
          try {
            const cls = game.classId
              ? await Class.findById(game.classId)
                  .populate('teacherId', 'name email emailNotifications')
                  .catch(() => null)
              : null;
            let teacher =
              cls && cls.teacherId && typeof cls.teacherId === 'object' && cls.teacherId.email
                ? cls.teacherId
                : game.teacherId
                ? await User.findById(game.teacherId).select('name email emailNotifications')
                : null;
            if (teacher && teacher.email && teacher.emailNotifications !== false) {
              const classNameLabel = cls && cls.className ? cls.className : 'your class';
              sendNotificationEmail({
                to: teacher.email,
                subject: `Student Joined Activity: ${game.title} - ClassHero`,
                title: `Student Joined Activity`,
                message: `<p>Hi <strong>${teacher.name || 'Teacher'}</strong>,</p>
                  <p><strong>${req.user.name || 'A student'}</strong> has joined the activity <strong>'${game.title}'</strong> in <strong>${classNameLabel}</strong>.</p>`,
              });
            }
          } catch (emailErr) {
            console.error('Error sending student join game email:', emailErr.message);
          }
        }

        const obj = game.toObject();
        obj.activityId = obj._id.toString();
        obj.type = obj.type || 'multiple_choice';
        return res.json(obj);
      }
      return res.status(404).json({ message: 'Activity not found' });
    }

    // Notify teacher if a student joins/starts the activity
    if (req.user && req.user.role === 'student') {
      try {
        const cls = activity.classId
          ? await Class.findById(activity.classId)
              .populate('teacherId', 'name email emailNotifications')
              .catch(() => null)
          : null;
        let teacher =
          cls && cls.teacherId && typeof cls.teacherId === 'object' && cls.teacherId.email
            ? cls.teacherId
            : activity.teacherId
            ? await User.findById(activity.teacherId).select('name email emailNotifications')
            : null;
        if (teacher && teacher.email && teacher.emailNotifications !== false) {
          const classNameLabel = cls && cls.className ? cls.className : 'your class';
          sendNotificationEmail({
            to: teacher.email,
            subject: `Student Joined Activity: ${activity.title} - ClassHero`,
            title: `Student Joined Activity`,
            message: `<p>Hi <strong>${teacher.name || 'Teacher'}</strong>,</p>
              <p><strong>${req.user.name || 'A student'}</strong> has joined the activity <strong>'${activity.title}'</strong> in <strong>${classNameLabel}</strong>.</p>`,
          });
        }
      } catch (emailErr) {
        console.error('Error sending student join activity email:', emailErr.message);
      }
    }

    res.json(activity);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Update an activity
// @route  PUT /api/activities/:activityId
// @access Private (teacher)
const updateActivity = async (req, res) => {
  try {
    const activity = await Activity.findById(req.params.activityId);
    if (!activity) return res.status(404).json({ message: 'Activity not found' });

    if (activity.teacherId.toString() !== req.user._id.toString() && req.user.role !== 'teacher') {
      return res.status(403).json({ message: 'Not authorized to update this activity' });
    }

    const updatePayload = {
      ...req.body,
      games: req.body.games || req.body.subActivities || activity.games,
      subActivities: req.body.subActivities || req.body.games || activity.subActivities,
    };
    if (req.body.timeLimit !== undefined || req.body.duration !== undefined) {
      const m = Number(req.body.timeLimit ?? req.body.duration ?? 2);
      updatePayload.timeLimit = m > 0 ? m : 2;
      updatePayload.duration = m > 0 ? m : 2;
    }

    const updated = await Activity.findByIdAndUpdate(
      req.params.activityId,
      updatePayload,
      { new: true }
    );

    res.json({ message: 'Activity updated successfully', activity: updated });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Delete an activity
// @route  DELETE /api/activities/:activityId
// @access Private (teacher)
const deleteActivity = async (req, res) => {
  try {
    const activity = await Activity.findById(req.params.activityId);
    if (!activity) return res.status(404).json({ message: 'Activity not found' });

    if (activity.teacherId.toString() !== req.user._id.toString() && req.user.role !== 'teacher') {
      return res.status(403).json({ message: 'Not authorized to delete this activity' });
    }

    const classId = activity.classId;
    await Activity.findByIdAndDelete(req.params.activityId);

    if (classId) {
      const count = await Activity.countDocuments({ classId });
      await Class.findByIdAndUpdate(classId, { activityCount: count });
    }

    res.json({ message: 'Activity deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get activities for the authenticated student (classified into pending and completed)
// @route  GET /api/activities/student/all
// @access Private (student)
const getStudentActivities = async (req, res) => {
  try {
    const studentId = req.user._id.toString();

    // 1. Resolve student's officially approved/enrolled classes strictly from Class.students
    const enrolledClasses = await Class.find({
      students: { $in: [studentId, req.user._id] },
    }).select('_id className');

    const classIds = Array.from(
      new Set(enrolledClasses.map((c) => c._id.toString()).filter(Boolean))
    );

    if (classIds.length === 0) {
      return res.json({
        success: true,
        pending: [],
        completed: [],
        all: [],
        activities: [],
        totalPending: 0,
        totalCompleted: 0,
      });
    }

    // 2. Class lookup map for displaying class names
    const classMap = {};
    enrolledClasses.forEach((c) => {
      classMap[c._id.toString()] = c.className;
    });

    // 3. Build filter strictly for approved classes
    const activityFilter = {
      classId: { $in: classIds },
      status: { $ne: 'draft' },
    };
    const activities = await Activity.find(activityFilter).sort({ createdAt: -1 });

    // Also fetch standalone LearningGames that are published for approved classes
    const gameFilter = {
      classId: { $in: classIds },
      status: 'published',
    };
    const learningGames = await LearningGame.find(gameFilter).sort({ createdAt: -1 });

    // Combine activities & games
    const combined = [];
    const seenIds = new Set();

    for (const a of activities) {
      const id = a._id.toString();
      if (!seenIds.has(id)) {
        seenIds.add(id);
        const obj = a.toObject();
        obj._id = id;
        obj.activityId = id;
        obj.id = id;
        obj.timeLimit = obj.timeLimit || obj.duration || 2;
        obj.duration = obj.duration || obj.timeLimit || 2;
        obj.className = classMap[a.classId] || 'General';
        combined.push(obj);
      }
    }

    for (const g of learningGames) {
      const id = g._id.toString();
      if (!seenIds.has(id)) {
        seenIds.add(id);
        const obj = g.toObject();
        obj._id = id;
        obj.activityId = id;
        obj.id = id;
        obj.type = obj.type || 'multiple_choice';
        obj.timeLimit = obj.timeLimit || obj.duration || 2;
        obj.duration = obj.duration || obj.timeLimit || 2;
        obj.className = classMap[g.classId] || 'Learning Game';
        combined.push(obj);
      }
    }

    // 4. Fetch completions for THIS SPECIFIC student
    const completions = await CompletedActivity.find({
      studentId: { $in: [studentId, req.user._id] },
    });

    const attempts = await GameAttempt.find({
      studentId: { $in: [studentId, req.user._id] },
    });

    // Build completion lookup map
    const completionMap = {};
    for (const c of completions) {
      const aId = c.activityId ? c.activityId.toString() : '';
      if (aId) {
        completionMap[aId] = {
          score: c.correct !== undefined ? c.correct : 0,
          totalItems: c.totalItems !== undefined ? c.totalItems : 0,
          percent: c.percent !== undefined ? c.percent : 0,
          pointsEarned: c.percent ? Math.round((c.percent / 100) * 50) : 0,
          timeSpent: c.timeSpent || 0,
          timedOut: Boolean(c.timedOut),
          completionStatus: c.completionStatus || (c.timedOut ? 'timeout' : 'completed'),
          completedAt: c.completedAt || c.createdAt || new Date(),
        };
      }
    }

    for (const att of attempts) {
      const gId = att.gameId ? att.gameId.toString() : '';
      if (gId && !completionMap[gId]) {
        completionMap[gId] = {
          score: att.score !== undefined ? att.score : 0,
          totalItems: att.answers ? Object.keys(att.answers).length : 0,
          percent: att.score > 0 ? 100 : 0,
          pointsEarned: att.pointsEarned !== undefined ? att.pointsEarned : 0,
          timeSpent: att.timeSpent || 0,
          timedOut: Boolean(att.timedOut),
          completionStatus: att.completionStatus || (att.timedOut ? 'timeout' : 'completed'),
          completedAt: att.createdAt || att.date || new Date(),
        };
      }
    }

    // 5. Categorize into Pending and Completed
    const pending = [];
    const completed = [];

    for (const act of combined) {
      const id = act._id;
      if (completionMap[id]) {
        act.isCompleted = true;
        act.score = completionMap[id].score;
        act.totalItems = completionMap[id].totalItems;
        act.percent = completionMap[id].percent;
        act.pointsEarned = completionMap[id].pointsEarned;
        act.timeSpent = completionMap[id].timeSpent;
        act.timedOut = completionMap[id].timedOut;
        act.completionStatus = completionMap[id].completionStatus;
        act.completedAt = completionMap[id].completedAt;
        completed.push(act);
      } else {
        act.isCompleted = false;
        pending.push(act);
      }
    }

    const allCombined = [...pending, ...completed];
    res.json({
      success: true,
      pending,
      completed,
      all: allCombined,
      activities: allCombined,
      totalPending: pending.length,
      totalCompleted: completed.length,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

module.exports = {
  getActivities,
  createActivity,
  getActivity,
  updateActivity,
  deleteActivity,
  getStudentActivities,
};
