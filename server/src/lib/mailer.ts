import nodemailer, { Transporter } from 'nodemailer';
import { config } from '../config';

let transporter: Transporter | null = null;
if (config.smtp.host) {
  transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  });
}

export async function sendPasswordResetEmail(to: string, link: string): Promise<void> {
  const minutes = config.resetTokenTtlMinutes;
  if (!transporter) {
    // Dev fallback: no SMTP configured, so print the link instead of emailing it.
    console.log(`\n[mailer] SMTP not configured. Password reset link for ${to}:\n${link}\n`);
    return;
  }
  await transporter.sendMail({
    from: config.smtp.from,
    to,
    subject: 'Reset your Helix password',
    text:
      `Someone (hopefully you) asked to reset your Helix password.\n\n` +
      `Reset it here (link expires in ${minutes} minutes):\n${link}\n\n` +
      `If you didn't ask for this, you can ignore this email. Your password won't change.`,
    html: `
      <div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto">
        <h2 style="color:#4f46e5">Helix</h2>
        <p>Someone (hopefully you) asked to reset your Helix password.</p>
        <p><a href="${link}" style="display:inline-block;background:#4f46e5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Reset password</a></p>
        <p style="color:#666;font-size:14px">This link expires in ${minutes} minutes. If you didn't ask for this, ignore this email. Your password won't change.</p>
      </div>`,
  });
}
