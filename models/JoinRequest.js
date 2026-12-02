const mongoose = require('mongoose');

const joinRequestSchema = new mongoose.Schema(
  {
    classId: { type: String, ref: 'Class', required: true },
    studentId: { type: String, ref: 'User', required: true },
    studentName: { type: String, required: true },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  },
  { timestamps: true }
);

// Only one pending request per student per class
joinRequestSchema.index({ classId: 1, studentId: 1 }, { unique: true });

module.exports = mongoose.model('JoinRequest', joinRequestSchema);
