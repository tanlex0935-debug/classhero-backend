const SupportTicket = require('../models/SupportTicket');

// @desc    Submit a support contact request
// @route   POST /api/support
// @access  Public or Protected
const submitSupportTicket = async (req, res) => {
  try {
    const { name, email, subject, category, message } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Please provide your name' });
    }
    if (!email || !email.trim()) {
      return res.status(400).json({ success: false, message: 'Please provide your email address' });
    }
    if (!subject || !subject.trim()) {
      return res.status(400).json({ success: false, message: 'Please provide a subject' });
    }
    if (!message || !message.trim()) {
      return res.status(400).json({ success: false, message: 'Please write a message describing your concern' });
    }

    const ticket = new SupportTicket({
      userId: req.user ? req.user._id : null,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      subject: subject.trim(),
      category: category && category.trim() ? category.trim() : 'General Inquiry',
      message: message.trim(),
      status: 'open',
    });

    const savedTicket = await ticket.save();

    res.status(201).json({
      success: true,
      message: 'Support request submitted successfully! Our team will get back to you soon.',
      ticket: savedTicket,
    });
  } catch (error) {
    console.error('Support ticket submission error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to submit support request. Please try again later.',
      error: error.message,
    });
  }
};

// @desc    Get support tickets for logged-in user
// @route   GET /api/support/my
// @access  Private
const getMyTickets = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    const tickets = await SupportTicket.find({
      $or: [{ userId: req.user._id }, { email: req.user.email }],
    }).sort({ createdAt: -1 });

    res.json({ success: true, count: tickets.length, tickets });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

module.exports = {
  submitSupportTicket,
  getMyTickets,
};

