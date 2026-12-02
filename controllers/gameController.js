const LearningGame = require('../models/LearningGame');
const GameAttempt = require('../models/GameAttempt');
const User = require('../models/User');
const Class = require('../models/Class');
const { sendNotificationEmail } = require('../utils/emailService');
const { updateStudentStreak } = require('../utils/streakHelper');

// @desc   Create learning game
// @route  POST /api/games
// @access Private (Teacher)
const createGame = async (req, res) => {
  try {
    const {
      title,
      type,
      description,
      instructions,
      questions,
      words,
      points,
      pointsPerWord,
      totalPoints,
      timeLimit,
      timeLimitSeconds,
      questionTimeSeconds,
      bossName,
      bossHp,
      status,
      classId,
    } = req.body;
    if (!title) return res.status(400).json({ message: 'Game title is required' });

    // Format questions array to ensure consistent fields and order
    const formattedQuestions = (questions || []).map((q, idx) => ({
      questionText: q.questionText || q.question || q.statement || '',
      question: q.question || q.questionText || q.statement || '',
      choices: Array.isArray(q.choices) ? q.choices : [],
      correctAnswer: q.correctAnswer !== undefined ? String(q.correctAnswer) : '',
      isTrue: q.isTrue !== undefined ? Boolean(q.isTrue) : undefined,
      points: q.points !== undefined ? Number(q.points) : 10,
      order: q.order !== undefined ? Number(q.order) : idx + 1,
    }));

    const finalPoints = totalPoints !== undefined ? Number(totalPoints) : (points !== undefined ? Number(points) : 50);
    const resolvedTimeLimit =
      timeLimit !== undefined
        ? Number(timeLimit)
        : req.body.duration !== undefined
          ? Number(req.body.duration)
          : 2;
    const validTimeLimit = resolvedTimeLimit > 0 ? resolvedTimeLimit : 2;

    const game = await LearningGame.create({
      title,
      type: type || 'multiple_choice',
      description: description || '',
      instructions: instructions || '',
      teacherId: req.user._id,
      classId: classId || '',
      questions: formattedQuestions,
      words: Array.isArray(words) ? words.map((w) => String(w).trim().toUpperCase()).filter(Boolean) : [],
      points: finalPoints,
      pointsPerWord:
        pointsPerWord !== undefined && Number(pointsPerWord) > 0
          ? Number(pointsPerWord)
          : 20,
      totalPoints: finalPoints,
      timeLimit: validTimeLimit,
      duration: validTimeLimit,
      timeLimitSeconds:
        timeLimitSeconds !== undefined && Number(timeLimitSeconds) > 0
          ? Number(timeLimitSeconds)
          : validTimeLimit * 60,
      questionTimeSeconds:
        questionTimeSeconds !== undefined && Number(questionTimeSeconds) > 0
          ? Number(questionTimeSeconds)
          : 10,
      bossName: bossName ? String(bossName).trim() : '',
      bossHp:
        bossHp !== undefined && Number(bossHp) > 0
          ? Number(bossHp)
          : Math.max(100, formattedQuestions.length * 25),
      status: status || 'published',
    });

    // Notify enrolled students if emailNotifications !== false
    try {
      const classIdStr = String(classId || '');
      let cls = null;
      let studentQuery = { role: 'student', emailNotifications: { $ne: false } };
      if (classIdStr) {
        cls = await Class.findById(classIdStr).catch(() => null);
        const classStudentIds = cls && Array.isArray(cls.students)
          ? cls.students.map((id) => id.toString())
          : [];
        studentQuery.$or = [
          { classIds: classIdStr },
          ...(classStudentIds.length > 0 ? [{ _id: { $in: classStudentIds } }] : []),
        ];
      }
      const enrolledStudents = await User.find(studentQuery).select('name email emailNotifications');
      const classNameLabel = cls && cls.className ? cls.className : 'ClassHero';

      for (const student of enrolledStudents) {
        if (student.email && student.emailNotifications !== false) {
          sendNotificationEmail({
            to: student.email,
            subject: `New Learning Game in ${classNameLabel}: ${game.title}`,
            title: `New Learning Game Available! 🎮`,
            message: `<p>Hi <strong>${student.name || 'Student'}</strong>,</p>
              <p>A new learning game <strong>"${game.title}"</strong> is now live in <strong>${classNameLabel}</strong>.</p>
              <p><strong>Total Points:</strong> ${finalPoints} pts</p>
              <p>Jump in now and test your skills!</p>`,
          });
        }
      }
    } catch (emailErr) {
      console.error('Error sending new game notification emails:', emailErr.message);
    }

    res.status(201).json({ message: 'Game created successfully', game });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get learning games
// @route  GET /api/games
// @access Private
const getGames = async (req, res) => {
  try {
    const filter = {};
    // If student, only show published games
    if (req.user && req.user.role === 'student') {
      filter.status = 'published';
    } else if (req.user && req.user.role === 'teacher') {
      // Teachers see games they created by default, or all if specified
      if (req.query.all !== 'true') {
        filter.teacherId = req.user._id;
      }
    }

    if (req.query.classId) {
      filter.classId = req.query.classId;
    }

    const games = await LearningGame.find(filter).populate('teacherId', 'name').sort({ createdAt: -1 });
    res.json(games);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get single game by ID
// @route  GET /api/games/:id
// @access Private
const getGameById = async (req, res) => {
  try {
    const game = await LearningGame.findById(req.params.id).populate('teacherId', 'name');
    if (!game) return res.status(404).json({ message: 'Game not found' });

    // If student, ensure it is published
    if (req.user && req.user.role === 'student' && game.status === 'draft') {
      return res.status(403).json({ message: 'This activity is currently a draft and not available.' });
    }

    // Sort questions by order if order is defined
    const gameObj = game.toObject();
    if (Array.isArray(gameObj.questions)) {
      gameObj.questions.sort((a, b) => (a.order || 0) - (b.order || 0));
    }

    res.json(gameObj);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Update game
// @route  PUT /api/games/:id
// @access Private (Teacher)
const updateGame = async (req, res) => {
  try {
    const game = await LearningGame.findById(req.params.id);
    if (!game) return res.status(404).json({ message: 'Game not found' });

    if (game.teacherId.toString() !== req.user._id.toString() && req.user.role !== 'teacher') {
      return res.status(403).json({ message: 'Unauthorized to update this game' });
    }

    const updateData = { ...req.body };
    if (updateData.questions && Array.isArray(updateData.questions)) {
      updateData.questions = updateData.questions.map((q, idx) => ({
        questionText: q.questionText || q.question || '',
        question: q.question || q.questionText || '',
        choices: Array.isArray(q.choices) ? q.choices : [],
        correctAnswer: q.correctAnswer !== undefined ? String(q.correctAnswer) : '',
        points: q.points !== undefined ? Number(q.points) : 10,
        order: q.order !== undefined ? Number(q.order) : idx + 1,
      }));
    }

    const updated = await LearningGame.findByIdAndUpdate(req.params.id, updateData, { new: true });
    res.json({ message: 'Game updated', game: updated });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Delete game
// @route  DELETE /api/games/:id
// @access Private (Teacher)
const deleteGame = async (req, res) => {
  try {
    const game = await LearningGame.findById(req.params.id);
    if (!game) return res.status(404).json({ message: 'Game not found' });

    if (game.teacherId.toString() !== req.user._id.toString() && req.user.role !== 'teacher') {
      return res.status(403).json({ message: 'Unauthorized to delete this game' });
    }

    await LearningGame.findByIdAndDelete(req.params.id);
    res.json({ message: 'Game deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Submit game attempt
// @route  POST /api/games/:id/attempt
// @access Private (Student)
const attemptGame = async (req, res) => {
  try {
    const { answers } = req.body; // submitted answers: map of questionId/index -> chosen answer
    const gameId = req.params.id;
    const studentId = req.user._id;

    const game = await LearningGame.findById(gameId);
    if (!game) return res.status(404).json({ message: 'Game not found' });

    if (game.status === 'closed') {
      return res.status(400).json({ message: 'This activity is closed for submissions.' });
    }

    // SERVER-SIDE SCORING: compare student answers with stored questions
    const questions = game.questions || [];
    let calculatedScore = 0;
    let earnedPoints = 0;
    const reviewDetails = [];

    questions.forEach((q, idx) => {
      // Key can be question._id or question index
      const submitted = (answers && (answers[q._id.toString()] !== undefined ? answers[q._id.toString()] : answers[idx])) || '';
      const isCorrect = String(submitted).trim().toLowerCase() === String(q.correctAnswer).trim().toLowerCase();

      if (isCorrect) {
        calculatedScore += 1;
        earnedPoints += (q.points || 10);
      }

      reviewDetails.push({
        questionId: q._id,
        questionText: q.questionText || q.question,
        submittedAnswer: submitted,
        correctAnswer: q.correctAnswer,
        isCorrect,
      });
    });

    // If client sent score/pointsEarned override, prefer calculated score
    const finalScore = req.body.score !== undefined && questions.length === 0 ? req.body.score : calculatedScore;
    const finalPointsEarned = req.body.pointsEarned !== undefined && questions.length === 0 ? req.body.pointsEarned : earnedPoints;

    const isTimedOut = Boolean(req.body.timedOut) || req.body.completionStatus === 'timeout';
    const resolvedStatus = isTimedOut ? 'timeout' : 'completed';
    const resolvedTimeSpent = req.body.timeSpent !== undefined ? Math.max(0, Number(req.body.timeSpent) || 0) : 0;

    const attempt = await GameAttempt.create({
      studentId,
      gameId,
      score: finalScore,
      pointsEarned: finalPointsEarned,
      timeSpent: resolvedTimeSpent,
      timedOut: isTimedOut,
      completionStatus: resolvedStatus,
      answers: answers || {},
    });

    const updatedStreak = await updateStudentStreak(studentId, {
      points: finalPointsEarned > 0 ? finalPointsEarned : 0,
      completed: 1,
      weeklyCompleted: 1,
    });

    // Send Gmail notification to the Teacher (and Student) when a student submits a game attempt
    try {
      const student = await User.findById(studentId).select('name email emailNotifications');
      const studentName = student && student.name ? student.name : 'A student';

      let cls = null;
      if (game.classId) {
        cls = await Class.findById(game.classId)
          .populate('teacherId', 'name email emailNotifications')
          .catch(() => null);
      }

      let teacher =
        cls && cls.teacherId && typeof cls.teacherId === 'object' && cls.teacherId.email
          ? cls.teacherId
          : null;
      if (!teacher && game.teacherId) {
        teacher = await User.findById(game.teacherId).select('name email emailNotifications');
      }

      const classNameLabel = cls && cls.className ? cls.className : 'ClassHero';

      if (teacher && teacher.email && teacher.emailNotifications !== false) {
        sendNotificationEmail({
          to: teacher.email,
          subject: `Student Activity Submission: ${game.title} - ClassHero`,
          title: `Student Completed Activity`,
          message: `<p>Hi <strong>${teacher.name || 'Teacher'}</strong>,</p>
            <p><strong>${studentName}</strong> has joined/completed the activity <strong>'${game.title}'</strong> in <strong>${classNameLabel}</strong>.</p>
            <p><strong>Score:</strong> ${finalScore}/${questions.length} (+${finalPointsEarned} pts)</p>`,
        });
      }
    } catch (emailErr) {
      console.error('Error sending game attempt notification email:', emailErr.message);
    }

    res.status(201).json({
      message: 'Game attempt recorded',
      score: finalScore,
      totalQuestions: questions.length,
      pointsEarned: finalPointsEarned,
      streak: updatedStreak,
      attempt,
      review: reviewDetails,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get game attempts for a game
// @route  GET /api/games/:id/attempts
// @access Private
const getGameAttempts = async (req, res) => {
  try {
    const attempts = await GameAttempt.find({ gameId: req.params.id })
      .populate('studentId', 'name email gradeSection')
      .sort({ score: -1, createdAt: -1 });
    res.json(attempts);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

module.exports = {
  createGame,
  getGames,
  getGameById,
  updateGame,
  deleteGame,
  attemptGame,
  getGameAttempts,
};
