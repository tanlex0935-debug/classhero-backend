const mongoose = require('mongoose');

const participationRecordSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    activity: { type: String, required: true },
    participationType: { type: String, default: 'Classroom' }, // e.g. Classroom, Quiz, Assignment
    points: { type: Number, default: 0 },
    date: { type: Date, default: Date.now },
    remarks: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ParticipationRecord', participationRecordSchema);
