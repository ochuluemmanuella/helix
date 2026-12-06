import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db';
import { ah, currentUserId, HttpError, isValidTimezone } from '../lib/http';
import { requireAuth } from '../middleware/auth';
import { publicUser, UserRow } from './auth';

const router = Router();
router.use(requireAuth);

router.patch(
  '/',
  ah(async (req, res) => {
    const body = z
      .object({
        displayName: z.string().trim().min(1).max(60).nullable().optional(),
        dailyMinutes: z.number().int().min(5).max(600).optional(),
        timezone: z.string().max(64).refine(isValidTimezone, 'is not a valid IANA timezone').optional(),
      })
      .parse(req.body);

    const { rows } = await query<UserRow>(
      `UPDATE users SET
         display_name  = CASE WHEN $2::boolean THEN $3 ELSE display_name END,
         daily_minutes = COALESCE($4, daily_minutes),
         timezone      = COALESCE($5, timezone),
         updated_at    = now()
       WHERE id = $1 RETURNING *`,
      [
        currentUserId(req),
        body.displayName !== undefined,
        body.displayName ?? null,
        body.dailyMinutes ?? null,
        body.timezone ?? null,
      ],
    );
    if (!rows[0]) throw new HttpError(404, 'User not found');
    res.json({ user: publicUser(rows[0]) });
  }),
);

export default router;
