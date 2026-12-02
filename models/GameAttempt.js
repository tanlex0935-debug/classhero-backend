const mongoose = require('mongoose');

const gameAttemptSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    gameId: { type: mongoose.Schema.Types.ObjectId, ref: 'LearningGame', required: true },
    score: { type: Number, default: 0 },
    pointsEarned: { type: Number, default: 0 },
    timeSpent: { type: Number, default: 0 }, // seconds
    timedOut: { type: Boolean, default: false },
    completionStatus: {
      type: String,
      enum: ['completed', 'timeout'],
      default: 'completed',
    },
    date: { type: Date, default: Date.now },
    answers: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

module.exports = mongoose.model('GameAttempt', gameAttemptSchema);
