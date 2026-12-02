const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { submitSupportTicket, getMyTickets } = require('../controllers/supportController');
const { protect } = require('../middleware/auth');

// Optional auth helper: if token is supplied, attach user; otherwise proceed
const optionalAuth = async (req, res, next) => {
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      const token = req.headers.authorization.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      req.user = await User.findById(decoded.id).select('-password');
    } catch (_) {}
  }
  next();
};

router.post('/', optionalAuth, submitSupportTicket);
router.get('/my', protect, getMyTickets);

module.exports = router;

