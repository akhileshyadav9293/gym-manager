const nodemailer = require('nodemailer');

async function sendStaffCredentialEmail({ to, name, username, pin, signInUrl }) {
  const host = String(process.env.SMTP_HOST || '').trim();
  const user = String(process.env.SMTP_USER || '').trim();
  const password = String(process.env.SMTP_PASSWORD || '');
  const from = String(process.env.SMTP_FROM || user).trim();
  const port = Number(process.env.SMTP_PORT || 587);

  if (!host || !user || !password || !from || !Number.isInteger(port) || port < 1 || port > 65535) {
    const error = new Error('Email delivery is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASSWORD in server/.env. SMTP_FROM is optional and defaults to SMTP_USER.');
    error.code = 'SMTP_NOT_CONFIGURED';
    throw error;
  }

  const secure = process.env.SMTP_SECURE === undefined
    ? port === 465
    : String(process.env.SMTP_SECURE).toLowerCase() === 'true';
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass: password },
  });

  await transporter.sendMail({
    from,
    to,
    subject: 'Your FitGM staff sign-in credentials',
    text: [
      `Hello ${name},`,
      '',
      'Your FitGM staff account is ready.',
      `Username: ${username}`,
      `4-digit PIN: ${pin}`,
      `Sign in: ${signInUrl}`,
      '',
      'Keep these credentials private.',
    ].join('\n'),
  });
}

module.exports = { sendStaffCredentialEmail };
