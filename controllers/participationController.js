const ParticipationRecord = require('../models/ParticipationRecord');
const CompletedActivity = require('../models/CompletedActivity');
const Activity = require('../models/Activity');
const User = require('../models/User');
const Class = require('../models/Class');
const { sendNotificationEmail } = require('../utils/emailService');

// @desc   Record student participation
// @route  POST /api/participation
// @access Private (Teacher or System)
const recordParticipation = async (req, res) => {
  try {
    const { studentId, activity, participationType, points, remarks } = req.body;
    if (!studentId || !activity) {
      return res.status(400).json({ message: 'studentId and activity are required' });
    }

    const record = await ParticipationRecord.create({
      studentId,
      teacherId: req.user._id,
      activity,
      participationType: participationType || 'Classroom',
      points: points || 0,
      remarks: remarks || '',
    });

    if (points && points > 0) {
      await User.findByIdAndUpdate(studentId, {
        $inc: { points: points },
      });
    }

    // Send Gmail notification to student if emailNotifications !== false
    try {
      const student = await User.findById(studentId).select('name email emailNotifications points');
      if (student && student.email && student.emailNotifications !== false) {
        sendNotificationEmail({
          to: student.email,
          subject: `You earned ${points || 0} Participation Points on ClassHero!`,
          title: `Participation Points Awarded! 🏆`,
          message: `<p>Hi <strong>${student.name || 'Student'}</strong>,</p>
            <p>Great job! You were awarded <strong>+${points || 0} points</strong> for <strong>"${activity}"</strong> (${participationType || 'Classroom'}).</p>
            ${remarks ? `<p><strong>Teacher Remarks:</strong> ${remarks}</p>` : ''}
            <p><strong>Your Total Points:</strong> ${student.points || 0} pts</p>`,
        });
      }
    } catch (emailErr) {
      console.error('Error sending participation email:', emailErr.message);
    }

    res.status(201).json({ message: 'Participation recorded successfully', record });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get participation for a specific student
// @route  GET /api/participation/student/:studentId
// @access Private
const getStudentParticipation = async (req, res) => {
  try {
    const records = await ParticipationRecord.find({ studentId: req.params.studentId })
      .populate('teacherId', 'name')
      .sort({ createdAt: -1 });
    res.json(records);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get all participation records (teacher view)
// @route  GET /api/participation
// @access Private
const getAllParticipation = async (req, res) => {
  try {
    let recordFilter = {};

    if (req.user && req.user.role === 'teacher') {
      const teacherClasses = await Class.find({ teacherId: req.user._id }).select('_id students');
      const teacherClassIds = teacherClasses.map((c) => c._id.toString());
      const classStudentIds = teacherClasses.flatMap((c) =>
        (c.students || []).map((id) => id.toString())
      );

      const enrolledUsers = await User.find({
        role: 'student',
        $or: [
          { classIds: { $in: teacherClassIds } },
          ...(classStudentIds.length > 0 ? [{ _id: { $in: classStudentIds } }] : []),
        ],
      }).select('_id');

      const enrolledIds = enrolledUsers.map((u) => u._id);
      recordFilter = {
        $or: [
          { teacherId: req.user._id },
          ...(enrolledIds.length > 0 ? [{ studentId: { $in: enrolledIds } }] : []),
        ],
      };
    }

    const records = await ParticipationRecord.find(recordFilter)
      .populate('studentId', 'name email gradeSection profileImage avatar points classIds')
      .populate('teacherId', 'name profileImage avatar')
      .sort({ createdAt: -1 });
    res.json(records);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get participation dashboard metrics
// @route  GET /api/participation/dashboard
// @access Private
const getParticipationDashboard = async (req, res) => {
  try {
    let studentQuery = { role: 'student', 'classIds.0': { $exists: true } };

    if (req.user && req.user.role === 'teacher') {
      const teacherClasses = await Class.find({ teacherId: req.user._id }).select('_id students');
      const teacherClassIds = teacherClasses.map((c) => c._id.toString());
      const classStudentIds = teacherClasses.flatMap((c) =>
        (c.students || []).map((id) => id.toString())
      );
      studentQuery =
        teacherClassIds.length === 0 && classStudentIds.length === 0
          ? { _id: { $in: [] } }
          : {
              role: 'student',
              $or: [
                { classIds: { $in: teacherClassIds } },
                ...(classStudentIds.length > 0 ? [{ _id: { $in: classStudentIds } }] : []),
              ],
            };
    }

    const totalRecords = await ParticipationRecord.countDocuments();
    const totalStudents = await User.countDocuments(studentQuery);
    const recentRecords = await ParticipationRecord.find()
      .populate('studentId', 'name email profileImage avatar points classIds')
      .sort({ createdAt: -1 })
      .limit(10);

    const typeBreakdown = await ParticipationRecord.aggregate([
      { $group: { _id: '$participationType', count: { $sum: 1 }, totalPoints: { $sum: '$points' } } },
    ]);

    res.json({
      totalRecords,
      totalStudents,
      recentRecords,
      typeBreakdown,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get teacher participation analytics (weekday breakdown, top activity, peak day, summary counters)
// @route  GET /api/participation/analytics
// @access Private
const getParticipationAnalytics = async (req, res) => {
  try {
    const timeframe = String(req.query.timeframe || 'this_week').toLowerCase();
    const daysOrder = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

    // 1. Resolve classes, enrolled students, and activities for the logged-in teacher
    let teacherClasses = [];
    if (req.user && req.user.role === 'teacher') {
      teacherClasses = await Class.find({ teacherId: req.user._id });
    } else {
      teacherClasses = await Class.find({});
    }

    const teacherClassIds = teacherClasses.map((c) => c._id.toString());
    const classStudentIds = teacherClasses.flatMap((c) =>
      (c.students || []).map((id) => id.toString())
    );

    let enrolledStudents = [];
    if (teacherClassIds.length > 0 || classStudentIds.length > 0) {
      enrolledStudents = await User.find({
        role: 'student',
        $or: [
          { classIds: { $in: teacherClassIds } },
          ...(classStudentIds.length > 0 ? [{ _id: { $in: classStudentIds } }] : []),
        ],
      }).select('_id name points classIds');
    }

    const enrolledStudentIdSet = new Set(enrolledStudents.map((s) => s._id.toString()));
    for (const id of classStudentIds) {
      if (id) enrolledStudentIdSet.add(id);
    }
    const enrolledStudentIdList = Array.from(enrolledStudentIdSet);

    const totalStudents = enrolledStudentIdList.length;
    const totalPoints = enrolledStudents.reduce((sum, s) => sum + (Number(s.points) || 0), 0);

    const activities =
      teacherClassIds.length > 0
        ? await Activity.find({ classId: { $in: teacherClassIds } }).select('_id title classId type')
        : [];
    const totalActivities = activities.length;

    // 2. Determine optional date cutoff based on timeframe
    let cutoffDate = null;
    const now = new Date();
    if (timeframe === 'this_week' || timeframe === 'this week') {
      cutoffDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (timeframe === 'this_month' || timeframe === 'this month') {
      cutoffDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    }

    // 3. Query ParticipationRecord & CompletedActivity for the teacher's classes/students
    const participationQuery =
      req.user && req.user.role === 'teacher'
        ? {
            $or: [
              { teacherId: req.user._id },
              ...(enrolledStudentIdList.length > 0
                ? [{ studentId: { $in: enrolledStudentIdList } }]
                : []),
            ],
          }
        : {};

    const completionQuery =
      teacherClassIds.length > 0 || enrolledStudentIdList.length > 0
        ? {
            $or: [
              ...(teacherClassIds.length > 0 ? [{ classId: { $in: teacherClassIds } }] : []),
              ...(enrolledStudentIdList.length > 0
                ? [{ studentId: { $in: enrolledStudentIdList } }]
                : []),
            ],
          }
        : { _id: { $in: [] } };

    const [allParticipationRecords, allCompletionRecords] = await Promise.all([
      ParticipationRecord.find(participationQuery).sort({ createdAt: -1 }),
      CompletedActivity.find(completionQuery).sort({ completedAt: -1 }),
    ]);

    // Filter by timeframe cutoff (if timeframe filter produces 0 events but all-time has events,
    // keep the filtered set when non-empty or fallback to all teacher events so existing DB data is visible)
    const filterByCutoff = (items, dateField1, dateField2) => {
      if (!cutoffDate) return items;
      const filtered = items.filter((item) => {
        const raw = item[dateField1] || item[dateField2];
        if (!raw) return false;
        const dt = new Date(raw);
        return !isNaN(dt.getTime()) && dt >= cutoffDate;
      });
      return filtered.length > 0 ? filtered : items;
    };

    const participationRecords = filterByCutoff(allParticipationRecords, 'date', 'createdAt');
    const completionRecords = filterByCutoff(allCompletionRecords, 'completedAt', 'createdAt');

    // Combine unified events (avoiding duplicate counting when both Completion & ParticipationRecord exist for same student+activity)
    const unifiedEvents = [];
    const seenStudentActivityKeys = new Set();

    for (const comp of completionRecords) {
      const key = `${comp.studentId || ''}:${(comp.activityTitle || '').trim().toLowerCase()}`;
      seenStudentActivityKeys.add(key);
      unifiedEvents.push({
        studentId: String(comp.studentId || ''),
        classId: String(comp.classId || ''),
        activity: (comp.activityTitle || 'Activity').trim(),
        percent:
            typeof comp.percent === 'number' && !isNaN(comp.percent)
              ? comp.percent
              : comp.totalItems > 0
              ? (comp.correct / comp.totalItems) * 100
              : 100,
        timestamp: comp.completedAt || comp.createdAt || new Date(),
      });
    }

    for (const rec of participationRecords) {
      const sId = rec.studentId ? rec.studentId.toString() : '';
      const actName = (rec.activity || rec.participationType || 'Activity').trim();
      const key = `${sId}:${actName.toLowerCase()}`;
      if (seenStudentActivityKeys.has(key)) continue;
      unifiedEvents.push({
        studentId: sId,
        classId: '',
        activity: actName,
        percent: rec.points ? Math.min(100, Math.max(0, Number(rec.points))) : 100,
        timestamp: rec.date || rec.createdAt || new Date(),
      });
    }

    // 4. Aggregate by weekday (Mon - Fri)
    const weekdayCounts = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0 };
    const weekdayStudentSets = {
      Mon: new Set(),
      Tue: new Set(),
      Wed: new Set(),
      Thu: new Set(),
      Fri: new Set(),
    };
    const activityStats = {};

    for (const ev of unifiedEvents) {
      const dt = new Date(ev.timestamp);
      if (!isNaN(dt.getTime())) {
        // JS getDay(): 0 = Sun, 1 = Mon, ..., 5 = Fri, 6 = Sat
        const jsDay = dt.getDay();
        let dayLabel = null;
        if (jsDay >= 1 && jsDay <= 5) {
          dayLabel = daysOrder[jsDay - 1];
        } else {
          // Map weekend completions to Fri so weekend student activity is reflected on Mon-Fri chart
          dayLabel = 'Fri';
        }
        weekdayCounts[dayLabel] = (weekdayCounts[dayLabel] || 0) + 1;
        if (ev.studentId) {
          weekdayStudentSets[dayLabel].add(ev.studentId);
        }
      }

      if (ev.activity) {
        if (!activityStats[ev.activity]) {
          activityStats[ev.activity] = { count: 0, totalPercent: 0 };
        }
        activityStats[ev.activity].count += 1;
        activityStats[ev.activity].totalPercent += Number(ev.percent) || 0;
      }
    }

    const maxDayCount = Math.max(
      0,
      ...daysOrder.map((d) => weekdayCounts[d] || 0)
    );
    const denominator =
      totalStudents > 0 && totalActivities > 0
        ? Math.max(totalStudents, maxDayCount)
        : Math.max(1, maxDayCount);

    const weekdayPercentages = {};
    let peakDay = 'None';
    let highestCount = 0;

    for (const d of daysOrder) {
      const count = weekdayCounts[d] || 0;
      const pct =
        maxDayCount > 0 && count > 0
          ? Math.min(100, Math.round((count / denominator) * 100))
          : 0;
      weekdayPercentages[d] = pct;
      if (count > highestCount) {
        highestCount = count;
        peakDay = d;
      }
    }

    // 5. Identify Top Activity
    let topActivity = 'None';
    let topActivityName = 'None';
    let topActivityPercent = 0;
    const activityNames = Object.keys(activityStats);
    if (activityNames.length > 0) {
      let bestName = activityNames[0];
      let bestCount = -1;
      let bestAvgPct = -1;

      for (const name of activityNames) {
        const st = activityStats[name];
        const avgPct = st.count > 0 ? Math.round(st.totalPercent / st.count) : 0;
        if (st.count > bestCount || (st.count === bestCount && avgPct > bestAvgPct)) {
          bestCount = st.count;
          bestAvgPct = avgPct;
          bestName = name;
        }
      }
      topActivityName = bestName;
      topActivityPercent = Math.min(100, Math.max(0, bestAvgPct));
      topActivity = `${bestName} ${topActivityPercent}%`;
    }

    // 6. Compute per-class participation and overall Avg Participation
    const classMetrics = {};
    let totalPossibleParticipations = 0;
    let totalActualCompletions = 0;

    for (const cls of teacherClasses) {
      const cid = cls._id.toString();
      const cStudentsSet = new Set((cls.students || []).map((id) => id.toString()));
      for (const s of enrolledStudents) {
        if (Array.isArray(s.classIds) && s.classIds.map(String).includes(cid)) {
          cStudentsSet.add(s._id.toString());
        }
      }
      const cStudentCount = cStudentsSet.size;
      const cActivityCount = activities.filter((a) => String(a.classId) === cid).length;
      const cCompletionsCount = allCompletionRecords.filter(
        (comp) => String(comp.classId) === cid && cStudentsSet.has(String(comp.studentId))
      ).length;

      const possible = cStudentCount * cActivityCount;
      const cParticipationPct =
        possible > 0
          ? Math.min(100, Math.round((cCompletionsCount / possible) * 100))
          : cStudentCount > 0 && cCompletionsCount > 0
          ? Math.min(100, Math.round((cCompletionsCount / cStudentCount) * 100))
          : 0;

      totalPossibleParticipations += possible;
      totalActualCompletions += cCompletionsCount;

      classMetrics[cid] = {
        studentCount: cStudentCount,
        activityCount: cActivityCount,
        completionsCount: cCompletionsCount,
        participationPercent: cParticipationPct,
      };
    }

    const avgParticipation =
      totalPossibleParticipations > 0
        ? Math.min(
            100,
            Math.round((totalActualCompletions / totalPossibleParticipations) * 100)
          )
        : totalStudents > 0 && unifiedEvents.length > 0
        ? Math.min(100, Math.round((unifiedEvents.length / totalStudents) * 100))
        : 0;

    res.json({
      timeframe,
      totalStudents,
      totalPoints,
      totalActivities,
      totalParticipations: unifiedEvents.length,
      avgParticipation,
      weekdayCounts,
      weekdayPercentages,
      peakDay,
      topActivity,
      topActivityName,
      topActivityPercent,
      classMetrics,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

module.exports = {
  recordParticipation,
  getStudentParticipation,
  getAllParticipation,
  getParticipationDashboard,
  getParticipationAnalytics,
};
