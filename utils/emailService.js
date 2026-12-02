const nodemailer = require('nodemailer');

// Create Gmail transporter using environment credentials
const createTransporter = () => {
  const emailUser = (process.env.EMAIL_USER || '').trim();
  const emailPass = (process.env.EMAIL_PASS || '').replace(/\s+/g, '');
  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: emailUser,
      pass: emailPass,
    },
  });
};

/**
 * Send a branded ClassHero HTML notification email via Gmail.
 * Wrapped in try/catch so email errors are logged cleanly without crashing API responses.
 *
 * @param {Object} options
 * @param {string|string[]} options.to - Recipient email address(es)
 * @param {string} options.subject - Email subject line
 * @param {string} options.title - Heading inside the email card
 * @param {string} options.message - Main body message (supports HTML or plain text)
 */
const sendNotificationEmail = async ({ to, subject, title, message }) => {
  try {
    if (!to || (Array.isArray(to) && to.length === 0)) {
      return { success: false, skipped: true, reason: 'No recipient specified' };
    }

    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
      console.warn(
        `[EmailService] Skipping email "${subject}" to ${to}: EMAIL_USER or EMAIL_PASS is not configured in .env`
      );
      return { success: false, skipped: true, reason: 'Missing EMAIL_USER or EMAIL_PASS' };
    }

    const transporter = createTransporter();

    const htmlTemplate = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${subject || 'ClassHero Notification'}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F5F6FA; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #F5F6FA; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 560px; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 16px rgba(79, 70, 229, 0.10);">
          <!-- Branded Indigo-Purple Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #4F46E5 0%, #7C4DFF 100%); background-color: #4F46E5; padding: 28px 32px; text-align: left;">
              <span style="display: inline-block; background-color: rgba(255, 255, 255, 0.18); color: #FFD54F; font-size: 12px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; padding: 4px 10px; border-radius: 999px; margin-bottom: 8px;">
                ★ ClassHero
              </span>
              <h1 style="margin: 6px 0 0 0; color: #FFFFFF; font-size: 22px; font-weight: 700; line-height: 1.3;">
                ${title || subject || 'ClassHero Update'}
              </h1>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 28px 32px; color: #1E293B; font-size: 15px; line-height: 1.6;">
              <div style="color: #334155; font-size: 15px; line-height: 1.6;">
                ${message || ''}
              </div>
              <div style="margin-top: 24px; padding: 14px 18px; background-color: #EEF2FF; border-left: 4px solid #4F46E5; border-radius: 8px; color: #4338CA; font-size: 13px;">
                Open the <strong>ClassHero</strong> app to view your latest activities, points, and class leaderboard!
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 18px 32px 24px 32px; border-top: 1px solid #F1F5F9; text-align: center; color: #94A3B8; font-size: 12px;">
              You are receiving this email because Email Notifications are enabled on your ClassHero account.<br />
              You can manage your notification preferences anytime in <strong>Settings → Email Notifications</strong>.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `.trim();

    const info = await transporter.sendMail({
      from: `"ClassHero" <${process.env.EMAIL_USER}>`,
      to: Array.isArray(to) ? to.join(', ') : to,
      subject: subject || 'ClassHero Notification',
      html: htmlTemplate,
    });

    console.log(`[EmailService] Notification email sent to ${to}: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error(`[EmailService] Failed to send email to ${to}:`, error.message);
    return { success: false, error: error.message };
  }
};

module.exports = {
  sendNotificationEmail,
};
