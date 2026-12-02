const mongoose = require('mongoose');

const completedActivitySchema = new mongoose.Schema(
  {
    studentId: { type: String, required: true },
    classId: { type: String, required: true },
    activityId: { type: String, required: true },
    activityTitle: { type: String, required: true },
    studentName: { type: String, default: 'Student' },
    correct: { type: Number, default: 0 },
    totalItems: { type: Number, default: 0 },
    percent: { type: Number, default: 0 },
    timeLimit: { type: Number, default: 2 }, // configured time limit in minutes
    timeSpent: { type: Number, default: 0 }, // actual time spent in seconds
    timedOut: { type: Boolean, default: false }, // true if timer reached 00:00
    completionStatus: {
      type: String,
      enum: ['completed', 'timeout'],
      default: 'completed',
    },
    answers: { type: mongoose.Schema.Types.Mixed, default: {} },
    completedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// Unique constraint: one completion per student per activity
completedActivitySchema.index({ studentId: 1, activityId: 1 }, { unique: true });

module.exports = mongoose.model('CompletedActivity', completedActivitySchema);
