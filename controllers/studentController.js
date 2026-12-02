const User = require('../models/User');
const Badge = require('../models/Badge');
const ParticipationRecord = require('../models/ParticipationRecord');
const CompletedActivity = require('../models/CompletedActivity');
const Class = require('../models/Class');
const Activity = require('../models/Activity');

// @desc   Get all students (filtered to teacher's enrolled students when requested by a teacher)
// @route  GET /api/students
// @access Private
const getStudents = async (req, res) => {
  try {
    let query = { role: 'student' };

    if (req.user && req.user.role === 'teacher') {
      const teacherClasses = await Class.find({ teacherId: req.user._id }).select('_id students');
      const teacherClassIds = teacherClasses.map((c) => c._id.toString());
      const enrolledStudentIds = teacherClasses.flatMap((c) =>
        (c.students || []).map((id) => id.toString())
      );

      if (teacherClassIds.length === 0 && enrolledStudentIds.length === 0) {
        return res.json([]);
      }

      query.$or = [
        { classIds: { $in: teacherClassIds } },
        { _id: { $in: enrolledStudentIds } },
      ];
    }

    const students = await User.find(query).select('-password').sort({ name: 1 });
    res.json(students);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get student by id
// @route  GET /api/students/:id
// @access Private
const getStudentById = async (req, res) => {
  try {
    const student = await User.findById(req.params.id).select('-password');
    if (!student || student.role !== 'student') {
      return res.status(404).json({ message: 'Student not found' });
    }
    res.json(student);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get Leaderboard (only enrolled students for the selected class or teacher's classes)
// @route  GET /api/leaderboard
// @access Private
const getLeaderboard = async (req, res) => {
  try {
    const { classId } = req.query;
    let query = { role: 'student' };

    if (classId) {
      const cls = await Class.findById(classId).select('students');
      const classStudentIds = cls && Array.isArray(cls.students)
        ? cls.students.map((id) => id.toString())
        : [];

      query.$or = [
        { classIds: classId },
        ...(classStudentIds.length > 0 ? [{ _id: { $in: classStudentIds } }] : []),
      ];
    } else if (req.user && req.user.role === 'teacher') {
      // Overall tab for a teacher: only include students enrolled in this teacher's classes
      const teacherClasses = await Class.find({ teacherId: req.user._id }).select('_id students');
      const teacherClassIds = teacherClasses.map((c) => c._id.toString());
      const enrolledStudentIds = teacherClasses.flatMap((c) =>
        (c.students || []).map((id) => id.toString())
      );

      if (teacherClassIds.length === 0 && enrolledStudentIds.length === 0) {
        return res.json([]);
      }

      query.$or = [
        { classIds: { $in: teacherClassIds } },
        { _id: { $in: enrolledStudentIds } },
      ];
    } else if (req.user && req.user.role === 'student') {
      // Student without explicit classId: scope strictly to their officially enrolled classes
      const enrolledClasses = await Class.find({
        students: { $in: [req.user._id.toString(), req.user._id] },
      }).select('_id students');

      if (enrolledClasses.length === 0) {
        return res.json([]);
      }

      const enrolledClassIds = enrolledClasses.map((c) => c._id.toString());
      const classmateIds = enrolledClasses.flatMap((c) =>
        (c.students || []).map((id) => id.toString())
      );

      query.$or = [
        { classIds: { $in: enrolledClassIds } },
        ...(classmateIds.length > 0 ? [{ _id: { $in: classmateIds } }] : []),
      ];
    } else {
      // Exclude unenrolled accounts with empty classIds
      query['classIds.0'] = { $exists: true };
    }

    const students = await User.find(query)
      .select('name email points streak gradeSection classIds profileImage avatar')
      .sort({ points: -1, name: 1 })
      .limit(50);

    const ranked = students.map((s, index) => {
      const img = s.profileImage || s.avatar || '';
      return {
        _id: s._id,
        studentId: s._id,
        name: s.name,
        email: s.email,
        points: s.points,
        streak: s.streak,
        gradeSection: s.gradeSection,
        classIds: s.classIds || [],
        profileImage: img,
        profilePicture: img,
        avatar: img,
        rank: index + 1,
      };
    });

    res.json(ranked);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get badges for current student or specific student
// @route  GET /api/badges
// @access Private
const getBadges = async (req, res) => {
  try {
    const studentId = req.query.studentId || req.user._id;
    const badges = await Badge.find({ studentId }).sort({ earnedAt: -1 });
    res.json(badges);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Award badge
// @route  POST /api/badges
// @access Private (Teacher)
const awardBadge = async (req, res) => {
  try {
    const { studentId, name, description, icon } = req.body;
    if (!studentId || !name) {
      return res.status(400).json({ message: 'studentId and name are required' });
    }

    const badge = await Badge.create({
      studentId,
      name,
      description: description || '',
      icon: icon || 'star',
    });

    res.status(201).json({ message: 'Badge awarded successfully', badge });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get participation & learning reports
// @route  GET /api/reports
// @access Private (Teacher)
const getReports = async (req, res) => {
  try {
    const totalStudents = await User.countDocuments({ role: 'student' });
    const totalClasses = await Class.countDocuments({ teacherId: req.user._id });
    const totalActivities = await Activity.countDocuments({ teacherId: req.user._id.toString() });
    const completions = await CompletedActivity.find().sort({ completedAt: -1 }).limit(100);
    const participations = await ParticipationRecord.find({ teacherId: req.user._id }).sort({ createdAt: -1 }).limit(100);

    res.json({
      summary: {
        totalStudents,
        totalClasses,
        totalActivities,
        totalCompletions: completions.length,
        totalParticipations: participations.length,
      },
      completions,
      participations,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get Teacher Dashboard stats
// @route  GET /api/dashboard/teacher
// @access Private (Teacher)
const getTeacherDashboard = async (req, res) => {
  try {
    const teacherId = req.user._id;
    const classes = await Class.find({ teacherId });

    const totalStudents = classes.reduce((sum, c) => sum + (c.studentCount || c.students.length || 0), 0);
    const totalActivities = await Activity.countDocuments({ teacherId: teacherId.toString() });

    res.json({
      classesCount: classes.length,
      totalStudents,
      totalActivities,
      classes,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get Student Dashboard stats
// @route  GET /api/dashboard/student
// @access Private (Student)
const getStudentDashboard = async (req, res) => {
  try {
    const student = await User.findById(req.user._id);
    const completions = await CompletedActivity.find({ studentId: req.user._id.toString() });
    const badges = await Badge.find({ studentId: req.user._id });

    res.json({
      points: student.points || 0,
      streak: student.streak || 0,
      completedCount: completions.length,
      badgeCount: badges.length,
      recentCompletions: completions.slice(0, 5),
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

module.exports = {
  getStudents,
  getStudentById,
  getLeaderboard,
  getBadges,
  awardBadge,
  getReports,
  getTeacherDashboard,
  getStudentDashboard,
};
