const mongoose = require('mongoose');
const Class = require('../models/Class');
const User = require('../models/User');
const JoinRequest = require('../models/JoinRequest');
const Activity = require('../models/Activity');
const CompletedActivity = require('../models/CompletedActivity');
const ParticipationRecord = require('../models/ParticipationRecord');
const { sendNotificationEmail } = require('../utils/emailService');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const generateUniqueClassCode = async () => {
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    const exists = await Class.exists({ classCode: code });
    if (!exists) return code;
  }
  throw new Error('Failed to generate unique class code');
};

const ensureClassCode = async (cls) => {
  if (!cls) return '';
  if (cls.classCode && String(cls.classCode).trim()) {
    return String(cls.classCode).trim().toUpperCase();
  }
  const code = await generateUniqueClassCode();
  await Class.findByIdAndUpdate(cls._id, { classCode: code });
  cls.classCode = code;
  return code;
};

// Helper: Enrich a Class document with enrolledStudents, studentCount, activityCount, and avgParticipation
const enrichClassWithMetrics = async (cls) => {
  const ensuredCode = await ensureClassCode(cls);
  const clsObj = cls.toObject ? cls.toObject() : { ...cls };
  clsObj.classCode = ensuredCode;
  const classIdStr = cls._id.toString();
  const studentIds = Array.isArray(cls.students)
    ? cls.students.map((id) => id.toString())
    : [];

  const [enrolledStudents, classActivities] = await Promise.all([
    User.find({
      role: 'student',
      $or: [
        { classIds: classIdStr },
        ...(studentIds.length > 0 ? [{ _id: { $in: studentIds } }] : []),
      ],
    }).select('name email profileImage avatar points streak gradeSection classIds'),
    Activity.find({ classId: classIdStr }).select('_id title'),
  ]);

  const enrolledIdSet = new Set(studentIds);
  for (const s of enrolledStudents) {
    enrolledIdSet.add(s._id.toString());
  }
  const enrolledIdList = Array.from(enrolledIdSet);

  const activityIdList = classActivities.map((a) => a._id.toString());
  const activityTitleList = classActivities
    .map((a) => (a.title || '').trim())
    .filter(Boolean);

  const [completions, participations] = await Promise.all([
    CompletedActivity.find({
      $or: [
        { classId: classIdStr },
        ...(activityIdList.length > 0 ? [{ activityId: { $in: activityIdList } }] : []),
      ],
    }).select('studentId activityId activityTitle'),
    enrolledIdList.length > 0 && activityTitleList.length > 0
      ? ParticipationRecord.find({
          studentId: { $in: enrolledIdList },
          activity: { $in: activityTitleList },
        }).select('studentId activity')
      : Promise.resolve([]),
  ]);

  // Deduplicate completions by student + activity so each student completion counts once
  const completionKeys = new Set();
  for (const comp of completions) {
    const sid = String(comp.studentId || '').trim();
    if (enrolledIdSet.size > 0 && sid && !enrolledIdSet.has(sid)) continue;
    const actKey = String(comp.activityId || comp.activityTitle || '').trim().toLowerCase();
    if (sid && actKey) {
      completionKeys.add(`${sid}:${actKey}`);
    } else if (comp._id) {
      completionKeys.add(comp._id.toString());
    }
  }
  for (const part of participations) {
    const sid = part.studentId ? part.studentId.toString().trim() : '';
    const actKey = String(part.activity || '').trim().toLowerCase();
    if (sid && actKey) {
      completionKeys.add(`${sid}:${actKey}`);
    }
  }

  const studentCount = Math.max(enrolledIdSet.size, Number(cls.studentCount) || 0);
  const activityCount = Math.max(classActivities.length, Number(cls.activityCount) || 0);
  const completedCount = completionKeys.size;

  const avgParticipation =
    studentCount > 0 && activityCount > 0
      ? Math.min(100, Math.round((completedCount / (studentCount * activityCount)) * 100))
      : 0;

  clsObj.studentCount = studentCount;
  clsObj.activityCount = activityCount;
  clsObj.completedCount = completedCount;
  clsObj.avgParticipation = avgParticipation;
  clsObj.participation = avgParticipation;

  clsObj.enrolledStudents = enrolledStudents.map((s) => {
    const img = s.profileImage || s.avatar || '';
    return {
      _id: s._id,
      studentId: s._id,
      name: s.name,
      email: s.email,
      points: s.points || 0,
      streak: s.streak || 0,
      gradeSection: s.gradeSection || '',
      classIds: s.classIds || [],
      profileImage: img,
      profilePicture: img,
      avatar: img,
    };
  });

  return clsObj;
};

// @desc   Get all classes for the current teacher
// @route  GET /api/classes
// @access Private (teacher)
const getMyClasses = async (req, res) => {
  try {
    const classes = await Class.find({ teacherId: req.user._id }).sort({ createdAt: -1 });
    const enriched = await Promise.all(classes.map((cls) => enrichClassWithMetrics(cls)));
    res.json(enriched);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Create a new class
// @route  POST /api/classes
// @access Private (teacher)
const createClass = async (req, res) => {
  try {
    const { className, days, time } = req.body;
    if (!className) return res.status(400).json({ message: 'Class name is required' });

    const classCode = await generateUniqueClassCode();
    const newClass = await Class.create({
      className,
      classCode,
      teacherId: req.user._id,
      days: days || '',
      time: time || '',
      students: [],
      studentCount: 0,
      activityCount: 0,
    });

    res.status(201).json({ message: `Class Created! Code: ${newClass.classCode}`, class: newClass });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get a single class by ID
// @route  GET /api/classes/:id
// @access Private
const getClass = async (req, res) => {
  try {
    const cls = await Class.findById(req.params.id);
    if (!cls) return res.status(404).json({ message: 'Class not found' });
    const enriched = await enrichClassWithMetrics(cls);
    res.json(enriched);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Delete a class
// @route  DELETE /api/classes/:id
// @access Private (teacher)
const deleteClass = async (req, res) => {
  try {
    const cls = await Class.findById(req.params.id);
    if (!cls) return res.status(404).json({ message: 'Class not found' });

    if (cls.teacherId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to delete this class' });
    }

    await Class.findByIdAndDelete(req.params.id);
    res.json({ message: `${cls.className} deleted` });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get students in a class
// @route  GET /api/classes/:id/students
// @access Private
const getClassStudents = async (req, res) => {
  try {
    const cls = await Class.findById(req.params.id);
    if (!cls) return res.status(404).json({ message: 'Class not found' });

    const studentIds = Array.isArray(cls.students) ? cls.students : [];
    const students = await User.find({
      role: 'student',
      $or: [
        { classIds: req.params.id },
        ...(studentIds.length > 0 ? [{ _id: { $in: studentIds } }] : []),
      ],
    }).select('name email profileImage avatar points streak gradeSection classIds');

    const formatted = students.map((s) => {
      const img = s.profileImage || s.avatar || '';
      return {
        ...s.toObject(),
        profileImage: img,
        profilePicture: img,
        avatar: img,
      };
    });

    res.json(formatted);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get classes for a student (by classIds in their profile)
// @route  GET /api/classes/student/mine
// @access Private (student)
const getStudentClasses = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user.classIds || user.classIds.length === 0) return res.json([]);

    const classes = await Class.find({ _id: { $in: user.classIds } });
    res.json(classes);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── JOIN REQUESTS ─────────────────────────────────────────────────────────────

// @desc   Student sends a join request
// @route  POST /api/classes/:id/join-request
// @access Private (student)
const sendJoinRequest = async (req, res) => {
  try {
    const rawCode = String(
      (req.body && (req.body.classCode || req.body.code)) || req.params.id || ''
    ).trim();
    const normalizedCode = rawCode.toUpperCase();
    if (!normalizedCode) {
      return res.status(400).json({ message: 'Please enter a valid Class Code.' });
    }

    let cls = await Class.findOne({ classCode: normalizedCode }).populate(
      'teacherId',
      'name email emailNotifications'
    );
    if (!cls && mongoose.Types.ObjectId.isValid(rawCode)) {
      cls = await Class.findById(rawCode).populate(
        'teacherId',
        'name email emailNotifications'
      );
    }
    if (!cls) {
      return res.status(404).json({ message: `Class code "${normalizedCode}" was not found.` });
    }

    const resolvedClassId = cls._id.toString();
    const studentIdStr = req.user._id.toString();

    const student = await User.findById(req.user._id).select(
      'name email emailNotifications classIds'
    );

    // Check if already in class
    const alreadyEnrolled =
      (Array.isArray(cls.students) && cls.students.includes(studentIdStr)) ||
      (student && Array.isArray(student.classIds) && student.classIds.includes(resolvedClassId));
    if (alreadyEnrolled) {
      return res.status(400).json({ message: 'You are already enrolled in this class.' });
    }

    // Check if there is already a pending join request
    const existingPending = await JoinRequest.findOne({
      classId: resolvedClassId,
      studentId: studentIdStr,
      status: 'pending',
    });
    if (existingPending) {
      return res.status(400).json({ message: 'You already have a pending join request for this class.' });
    }

    // Upsert: update if previously rejected
    const req_ = await JoinRequest.findOneAndUpdate(
      { classId: resolvedClassId, studentId: studentIdStr },
      { studentName: student ? student.name : 'Student', status: 'pending' },
      { upsert: true, new: true }
    );

    // Send Gmail notification to the class Teacher if teacher.emailNotifications !== false
    try {
      let teacher =
        cls.teacherId && typeof cls.teacherId === 'object' && cls.teacherId.email
          ? cls.teacherId
          : await User.findById(cls.teacherId).select('name email emailNotifications');

      if (teacher && teacher.email && teacher.emailNotifications !== false) {
        const studentNameLabel = student && student.name ? student.name : 'A student';
        const classNameLabel = cls.className || 'your class';
        sendNotificationEmail({
          to: teacher.email,
          subject: 'New Class Join Request - ClassHero',
          title: 'New Student Join Request',
          message: `<p>Hi <strong>${teacher.name || 'Teacher'}</strong>,</p>
            <p>Student <strong>${studentNameLabel}</strong>${student && student.email ? ` (${student.email})` : ''} has requested to join your class <strong>${classNameLabel}</strong>. Open ClassHero to approve or decline.</p>`,
        });
      }
    } catch (emailErr) {
      console.error('Error sending teacher join request email:', emailErr.message);
    }

    res.status(201).json({ message: 'Request sent! Waiting for approval.', request: req_ });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get pending join requests for a class
// @route  GET /api/classes/:id/join-requests
// @access Private (teacher)
const getJoinRequests = async (req, res) => {
  try {
    const requests = await JoinRequest.find({ classId: req.params.id, status: 'pending' });
    res.json(requests);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Approve a join request
// @route  POST /api/classes/:id/join-requests/:reqId/approve
// @access Private (teacher)
const approveJoinRequest = async (req, res) => {
  try {
    const joinReq = await JoinRequest.findById(req.params.reqId);
    if (!joinReq) return res.status(404).json({ message: 'Request not found' });

    const classId = req.params.id;
    const studentId = joinReq.studentId;

    // Add class to student's classIds
    await User.findByIdAndUpdate(studentId, {
      $addToSet: { classIds: classId },
    });

    // Add student to class
    await Class.findByIdAndUpdate(classId, {
      $addToSet: { students: studentId },
    });

    // Update studentCount
    const cls = await Class.findById(classId);
    await Class.findByIdAndUpdate(classId, { studentCount: cls.students.length });

    // Delete the join request
    await JoinRequest.findByIdAndDelete(req.params.reqId);

    // Send Gmail notification to student if emailNotifications !== false
    try {
      const student = await User.findById(studentId).select('name email emailNotifications');
      if (student && student.email && student.emailNotifications !== false) {
        const classNameLabel = cls && cls.className ? cls.className : 'your class';
        sendNotificationEmail({
          to: student.email,
          subject: `Join Request Approved: Welcome to ${classNameLabel}!`,
          title: `You're In! Welcome to ${classNameLabel} 🎉`,
          message: `<p>Hi <strong>${student.name || 'Student'}</strong>,</p>
            <p>Your request to join <strong>${classNameLabel}</strong> has been approved by your teacher!</p>
            <p>Open ClassHero to view your class activities and start earning points.</p>`,
        });
      }
    } catch (emailErr) {
      console.error('Error sending join request approval email:', emailErr.message);
    }

    res.json({ message: 'Student approved and added to class' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Reject a join request
// @route  DELETE /api/classes/:id/join-requests/:reqId
// @access Private (teacher)
const rejectJoinRequest = async (req, res) => {
  try {
    await JoinRequest.findByIdAndDelete(req.params.reqId);
    res.json({ message: 'Request rejected' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc   Get pending join requests for current student
// @route  GET /api/join-requests/mine
// @access Private (student)
const getMyJoinRequests = async (req, res) => {
  try {
    const requests = await JoinRequest.find({ studentId: req.user._id.toString(), status: 'pending' });
    // Enrich with class names
    const enriched = await Promise.all(
      requests.map(async (r) => {
        const cls = await Class.findById(r.classId).select('className');
        return { ...r.toObject(), className: cls ? cls.className : r.classId };
      })
    );
    res.json(enriched);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

module.exports = {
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
  getMyJoinRequests,
};
