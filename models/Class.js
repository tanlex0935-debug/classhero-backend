const mongoose = require('mongoose');

const classSchema = new mongoose.Schema(
  {
    className: { type: String, required: true, trim: true },
    classCode: {
      type: String,
      unique: true,
      sparse: true,
      uppercase: true,
      trim: true,
    },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    days: { type: String, default: '' },
    time: { type: String, default: '' },
    students: { type: [String], default: [] }, // array of student user IDs (strings)
    studentCount: { type: Number, default: 0 },
    activityCount: { type: Number, default: 0 },
    participation: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Class', classSchema);
