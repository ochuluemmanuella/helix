import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db';
import { ah, currentUserId, HttpError, uuid } from '../lib/http';
import { Rating, schedule } from '../lib/sm2';
import { requireAuth } from '../middleware/auth';
import { CARD_COLUMNS, cardColumns } from './subjects';

const router = Router();
router.use(requireAuth);

const DEFAULT_SECONDS_PER_CARD = 30;

/**
 * Works out how many cards fit in what is left of today's time budget,
 * using the user's own recent average time per card.
 */
export async function getBudget(userId: string) {
  const { rows } = await query<{ daily_minutes: number; timezone: string; avg_seconds: number | null; reviewed_today: number }>(
    `SELECT u.daily_minutes, u.timezone,
       (SELECT AVG(duration_ms)::float8 / 1000 FROM (
          SELECT duration_ms FROM reviews
          WHERE user_id = u.id AND duration_ms BETWEEN 1000 AND 600000
          ORDER BY reviewed_at DESC LIMIT 200) recent) AS avg_seconds,
       (SELECT COUNT(*)::int FROM reviews
          WHERE user_id = u.id
            AND (reviewed_at AT TIME ZONE u.timezone)::date = (now() AT TIME ZONE u.timezone)::date) AS reviewed_today
     FROM users u WHERE u.id = $1`,
    [userId],
  );
  const r = rows[0];
  const avgSecondsPerCard = Math.round(r.avg_seconds ?? DEFAULT_SECONDS_PER_CARD);
  const dailyCardCapacity = Math.max(1, Math.floor((r.daily_minutes * 60) / avgSecondsPerCard));
  return {
    dailyMinutes: r.daily_minutes,
    timezone: r.timezone,
    avgSecondsPerCard,
    dailyCardCapacity,
    reviewedToday: r.reviewed_today,
    remainingToday: Math.max(0, dailyCardCapacity - r.reviewed_today),
  };
}

router.get(
  '/queue',
  ah(async (req, res) => {
    const userId = currentUserId(req);
    const q = z
      .object({
        subjectId: uuid.optional(),
        ignoreBudget: z.enum(['true', 'false']).optional(),
      })
      .parse(req.query);

    const budget = await getBudget(userId);
    const limit = q.ignoreBudget === 'true' ? 100 : budget.remainingToday;

    const filter = q.subjectId ? 'AND c.subject_id = $2' : '';
    const params: unknown[] = q.subjectId ? [userId, q.subjectId] : [userId];

    const [{ rows: cards }, { rows: totals }] = await Promise.all([
      query(
        `SELECT ${cardColumns('c.')}, s.name AS "subjectName", s.color AS "subjectColor"
         FROM cards c JOIN subjects s ON s.id = c.subject_id
         WHERE c.user_id = $1 AND c.due_at <= now() ${filter}
         ORDER BY c.due_at
         LIMIT ${Number(limit)}`,
        params,
      ),
      query<{ total: number }>(
        `SELECT COUNT(*)::int AS total FROM cards c WHERE c.user_id = $1 AND c.due_at <= now() ${filter}`,
        params,
      ),
    ]);

    res.json({ cards, totalDue: totals[0].total, budget });
  }),
);

router.post(
  '/:cardId',
  ah(async (req, res) => {
    const userId = currentUserId(req);
    const cardId = uuid.parse(req.params.cardId);
    const body = z
      .object({
        rating: z.enum(['again', 'hard', 'good', 'easy']),
        durationMs: z.number().int().min(0).max(60 * 60 * 1000).optional(),
      })
      .parse(req.body);
    const rating: Rating = body.rating;

    const card = await withTransaction(async (c) => {
      // Lock the row so two quick double-clicks can't both apply
      const { rows } = await c.query<{
        ease_factor: number;
        interval_days: number;
        repetitions: number;
        lapses: number;
      }>(
        'SELECT ease_factor, interval_days, repetitions, lapses FROM cards WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [cardId, userId],
      );
      const current = rows[0];
      if (!current) throw new HttpError(404, 'Card not found');

      const next = schedule(
        {
          easeFactor: current.ease_factor,
          intervalDays: current.interval_days,
          repetitions: current.repetitions,
          lapses: current.lapses,
        },
        rating,
      );

      const updated = await c.query(
        `UPDATE cards SET ease_factor = $3, interval_days = $4, repetitions = $5, lapses = $6,
                due_at = $7, updated_at = now()
         WHERE id = $1 AND user_id = $2 RETURNING ${CARD_COLUMNS}`,
        [cardId, userId, next.easeFactor, next.intervalDays, next.repetitions, next.lapses, next.dueAt],
      );
      await c.query(
        `INSERT INTO reviews (user_id, card_id, rating, duration_ms, prev_interval, new_interval, ease_after)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [userId, cardId, rating, body.durationMs ?? null, current.interval_days, next.intervalDays, next.easeFactor],
      );
      return updated.rows[0];
    });

    res.json({ card });
  }),
);

export default router;
