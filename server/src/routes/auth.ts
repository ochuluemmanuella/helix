import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config';
import { query, withTransaction } from '../db';
import { ah, currentUserId, HttpError, isValidTimezone } from '../lib/http';
import { sendPasswordResetEmail } from '../lib/mailer';
import { generateResetToken, hashToken, signAccessToken } from '../lib/tokens';
import { requireAuth } from '../middleware/auth';

const router = Router();

const BCRYPT_ROUNDS = 12;
const email = z.string().trim().toLowerCase().email().max(254);
const newPassword = z.string().min(8, 'must be at least 8 characters').max(128);

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false });
const resetLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false });

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  display_name: string | null;
  daily_minutes: number;
  timezone: string;
  token_version: number;
  created_at: Date;
}

export function publicUser(u: UserRow) {
  return {
    id: u.id,
    email: u.email,
    displayName: u.display_name,
    dailyMinutes: u.daily_minutes,
    timezone: u.timezone,
    createdAt: u.created_at,
  };
}

/** Give new users something to review straight away. */
async function seedStarterDeck(userId: string) {
  const { rows } = await query<{ id: string }>(
    `INSERT INTO subjects (user_id, name, color) VALUES ($1, 'Getting started', '#10b981') RETURNING id`,
    [userId],
  );
  const cards: [string, string][] = [
    ['What is spaced repetition?', 'Reviewing material at growing intervals, just before you would forget it.'],
    ['What should you press if you forgot the answer?', '"Again". The card comes back in 10 minutes and its schedule restarts.'],
    ['How does Helix fit study around a full-time job?', 'Set a daily time budget in Settings and the review queue is capped to fit it.'],
  ];
  for (const [front, back] of cards) {
    await query('INSERT INTO cards (user_id, subject_id, front, back) VALUES ($1, $2, $3, $4)', [userId, rows[0].id, front, back]);
  }
}

router.post(
  '/register',
  authLimiter,
  ah(async (req, res) => {
    const body = z
      .object({
        email,
        password: newPassword,
        displayName: z.string().trim().min(1).max(60).optional(),
        timezone: z.string().max(64).optional(),
      })
      .parse(req.body);

    const existing = await query('SELECT 1 FROM users WHERE lower(email) = $1', [body.email]);
    if (existing.rowCount) throw new HttpError(409, 'An account with that email already exists.');

    const hash = await bcrypt.hash(body.password, BCRYPT_ROUNDS);
    const tz = body.timezone && isValidTimezone(body.timezone) ? body.timezone : 'UTC';
    const { rows } = await query<UserRow>(
      `INSERT INTO users (email, password_hash, display_name, timezone)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [body.email, hash, body.displayName ?? null, tz],
    );
    const user = rows[0];
    await seedStarterDeck(user.id);

    res.status(201).json({ token: signAccessToken(user.id, user.token_version), user: publicUser(user) });
  }),
);

router.post(
  '/login',
  authLimiter,
  ah(async (req, res) => {
    const body = z.object({ email, password: z.string().min(1).max(128) }).parse(req.body);
    const { rows } = await query<UserRow>('SELECT * FROM users WHERE lower(email) = $1', [body.email]);
    const user = rows[0];
    // Same message whether the email or the password is wrong
    if (!user || !(await bcrypt.compare(body.password, user.password_hash))) {
      throw new HttpError(401, 'Incorrect email or password.');
    }
    res.json({ token: signAccessToken(user.id, user.token_version), user: publicUser(user) });
  }),
);

router.get(
  '/me',
  requireAuth,
  ah(async (req, res) => {
    const { rows } = await query<UserRow>('SELECT * FROM users WHERE id = $1', [currentUserId(req)]);
    if (!rows[0]) throw new HttpError(404, 'User not found');
    res.json({ user: publicUser(rows[0]) });
  }),
);

// ---------- Forgotten password ----------

const FORGOT_MESSAGE = "If an account exists for that email, we've sent a link to reset your password.";

async function issueResetToken(userId: string, userEmail: string) {
  const { token, hash } = generateResetToken();
  await withTransaction(async (c) => {
    // Only the newest link works
    await c.query('UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [userId]);
    await c.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + make_interval(mins => $3))`,
      [userId, hash, config.resetTokenTtlMinutes],
    );
  });
  const link = `${config.clientUrl}/reset-password?token=${encodeURIComponent(token)}`;
  await sendPasswordResetEmail(userEmail, link);
}

router.post(
  '/forgot-password',
  resetLimiter,
  ah(async (req, res) => {
    const body = z.object({ email }).parse(req.body);
    const { rows } = await query<{ id: string; email: string }>('SELECT id, email FROM users WHERE lower(email) = $1', [
      body.email,
    ]);
    if (rows[0]) {
      // Not awaited: the response takes the same time whether or not the account exists,
      // so the endpoint can't be used to find out which emails are registered.
      issueResetToken(rows[0].id, rows[0].email).catch((err) => console.error('[forgot-password]', err));
    }
    res.json({ message: FORGOT_MESSAGE });
  }),
);

async function findValidResetToken(token: string) {
  const { rows } = await query<{ user_id: string }>(
    `SELECT user_id FROM password_reset_tokens
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`,
    [hashToken(token)],
  );
  return rows[0] ?? null;
}

/** Lets the reset page say "link expired" before the user types a new password. */
router.post(
  '/reset-password/verify',
  resetLimiter,
  ah(async (req, res) => {
    const { token } = z.object({ token: z.string().min(10).max(200) }).parse(req.body);
    res.json({ valid: Boolean(await findValidResetToken(token)) });
  }),
);

router.post(
  '/reset-password',
  resetLimiter,
  ah(async (req, res) => {
    const body = z.object({ token: z.string().min(10).max(200), password: newPassword }).parse(req.body);
    const passwordHash = await bcrypt.hash(body.password, BCRYPT_ROUNDS);

    await withTransaction(async (c) => {
      const { rows } = await c.query<{ user_id: string }>(
        `SELECT user_id FROM password_reset_tokens
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
         FOR UPDATE`,
        [hashToken(body.token)],
      );
      if (!rows[0]) throw new HttpError(400, 'This reset link is invalid or has expired. Please request a new one.');
      const userId = rows[0].user_id;

      // Bumping token_version logs out every existing session
      await c.query(
        'UPDATE users SET password_hash = $1, token_version = token_version + 1, updated_at = now() WHERE id = $2',
        [passwordHash, userId],
      );
      await c.query('UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [userId]);
    });

    res.json({ message: 'Your password has been reset. You can now log in.' });
  }),
);

// ---------- Change password (logged in) ----------

router.post(
  '/change-password',
  requireAuth,
  authLimiter,
  ah(async (req, res) => {
    const body = z.object({ currentPassword: z.string().min(1).max(128), newPassword }).parse(req.body);
    const userId = currentUserId(req);
    const { rows } = await query<UserRow>('SELECT * FROM users WHERE id = $1', [userId]);
    if (!rows[0] || !(await bcrypt.compare(body.currentPassword, rows[0].password_hash))) {
      throw new HttpError(400, 'Current password is incorrect.');
    }
    const hash = await bcrypt.hash(body.newPassword, BCRYPT_ROUNDS);
    const updated = await query<UserRow>(
      `UPDATE users SET password_hash = $1, token_version = token_version + 1, updated_at = now()
       WHERE id = $2 RETURNING *`,
      [hash, userId],
    );
    const user = updated.rows[0];
    // Other devices are logged out; this one gets a fresh token
    res.json({ token: signAccessToken(user.id, user.token_version), user: publicUser(user) });
  }),
);

export default router;
