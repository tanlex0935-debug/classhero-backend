const mongoose = require('mongoose');

const activitySchema = new mongoose.Schema(
  {
    classId: { type: String, required: true },  // string ID of the class
    teacherId: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: [
        'word_scramble',
        'matching',
        'fill_blanks',
        'multiple_choice',
        'combo',
        'true_false',
        'boss_battle',
        'lane_runner',
        'word_search',
      ],
      required: true,
    },
    subject: { type: String, default: '' },
    description: { type: String, default: '' },
    instructions: { type: String, default: '' },
    points: { type: Number, default: 50 },
    pointsPerWord: { type: Number, default: 20 },
    timeLimit: { type: Number, default: 2 }, // minutes (default: 2 min)
    duration: { type: Number, default: 2 }, // minutes (kept in sync with timeLimit)
    timeLimitSeconds: { type: Number, default: 120 },
    questionTimeSeconds: { type: Number, default: 10 }, // seconds per question for True/False Speed Blitz
    bossName: { type: String, default: '' }, // Boss name for Boss Battle
    bossHp: { type: Number, default: 100 }, // Total Boss HP for Boss Battle
    status: { type: String, enum: ['draft', 'published', 'closed'], default: 'published' },
    questions: { type: mongoose.Schema.Types.Mixed, default: [] }, // flexible structure per type
    // Fill in blanks fields:
    sentences: { type: [String], default: [] },
    answers: { type: [String], default: [] },
    // Matching fields:
    pairs: { type: mongoose.Schema.Types.Mixed, default: [] },
    leftShuffled: { type: [String], default: [] },
    rightShuffled: { type: [String], default: [] },
    // Word scramble fields:
    words: { type: [String], default: [] },
    scrambledWords: { type: [String], default: [] },
    // Combo fields:
    games: { type: mongoose.Schema.Types.Mixed, default: [] },
    subActivities: { type: mongoose.Schema.Types.Mixed, default: [] },
  },
  { timestamps: true }
);

// Ensure activityId and id are always present in JSON responses alongside _id
activitySchema.set('toJSON', {
  virtuals: true,
  transform: (doc, ret) => {
    ret.activityId = ret._id.toString();
    ret.id = ret._id.toString();
    return ret;
  },
});

module.exports = mongoose.model('Activity', activitySchema);

