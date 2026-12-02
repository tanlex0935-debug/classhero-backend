const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
  questionText: { type: String },
  question: { type: String },
  choices: { type: [String], default: [] },
  correctAnswer: { type: String },
  isTrue: { type: Boolean },
  points: { type: Number, default: 10 },
  order: { type: Number, default: 0 },
});

// Middleware to keep questionText and question in sync
questionSchema.pre('save', function (next) {
  if (this.questionText && !this.question) {
    this.question = this.questionText;
  } else if (this.question && !this.questionText) {
    this.questionText = this.question;
  }
  next();
});

const learningGameSchema = new mongoose.Schema(
  {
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
      default: 'multiple_choice',
    },
    description: { type: String, default: '' },
    instructions: { type: String, default: '' },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    classId: { type: String, default: '' },
    questions: [questionSchema],
    words: { type: [String], default: [] },
    totalPoints: { type: Number, default: 50 },
    points: { type: Number, default: 50 },
    pointsPerWord: { type: Number, default: 20 },
    timeLimit: { type: Number, default: 2 },
    duration: { type: Number, default: 2 },
    timeLimitSeconds: { type: Number, default: 120 },
    questionTimeSeconds: { type: Number, default: 10 },
    bossName: { type: String, default: '' },
    bossHp: { type: Number, default: 100 },
    status: { type: String, enum: ['draft', 'published', 'closed'], default: 'published' },
  },
  { timestamps: true }
);

// Ensure gameId and id are always available in JSON alongside _id
learningGameSchema.set('toJSON', {
  virtuals: true,
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    ret.gameId = ret._id.toString();
    return ret;
  },
});

module.exports = mongoose.model('LearningGame', learningGameSchema);
