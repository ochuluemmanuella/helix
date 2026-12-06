import { Router } from 'express';
import { query } from '../db';
import { ah, currentUserId } from '../lib/http';
import { computeStreak } from '../lib/streak';
import { requireAuth } from '../middleware/auth';
import { getBudget } from './review';

const router = Router();
router.use(requireAuth);

/**
 * Everything that counts as "studying": flashcard reviews, tasks ticked off, and task revisions.
 * Params: $1 = user id.
 */
const ACTIVITY = `WITH activity AS (
  SELECT reviewed_at AS ts FROM reviews WHERE user_id = $1 AND reviewed_at > now() - interval '400 days'
  UNION ALL
  SELECT reviewed_at FROM task_reviews WHERE user_id = $1 AND reviewed_at > now() - interval '400 days'
  UNION ALL
  SELECT completed_at FROM tasks WHERE user_id = $1 AND completed_at > now() - interval '400 days'
)`;

router.get(
  '/',
  ah(async (req, res) => {
    const userId = currentUserId(req);
    const budget = await getBudget(userId);
    const tz = budget.timezone;

    const [cards, tasks, days, week, today] = await Promise.all([
      query<{ total_cards: number; due_now: number; mature_cards: number }>(
        `SELECT COUNT(*)::int AS total_cards,
                COUNT(*) FILTER (WHERE due_at <= now())::int AS due_now,
                COUNT(*) FILTER (WHERE interval_days >= 21)::int AS mature_cards
         FROM cards WHERE user_id = $1`,
        [userId],
      ),
      query<{ planned_today: number; done_today: number; overdue: number; revisions_due: number }>(
        `SELECT COUNT(*) FILTER (WHERE planned_date = (now() AT TIME ZONE $2)::date)::int AS planned_today,
                COUNT(*) FILTER (WHERE planned_date = (now() AT TIME ZONE $2)::date
                                   AND completed_at IS NOT NULL)::int AS done_today,
                COUNT(*) FILTER (WHERE completed_at IS NULL
                                   AND planned_date < (now() AT TIME ZONE $2)::date)::int AS overdue,
                COUNT(*) FILTER (WHERE completed_at IS NOT NULL AND review_due_at <= now())::int AS revisions_due
         FROM tasks WHERE user_id = $1`,
        [userId, tz],
      ),
      query<{ day: string }>(
        `${ACTIVITY}
         SELECT DISTINCT to_char((ts AT TIME ZONE $2)::date, 'YYYY-MM-DD') AS day FROM activity`,
        [userId, tz],
      ),
      query<{ date: string; count: number }>(
        `${ACTIVITY}
         SELECT to_char(g.d, 'YYYY-MM-DD') AS date, COUNT(a.ts)::int AS count
         FROM generate_series(
                ((now() AT TIME ZONE $2)::date - 6)::timestamp,
                (now() AT TIME ZONE $2)::date::timestamp,
                interval '1 day') AS g(d)
         LEFT JOIN activity a ON (a.ts AT TIME ZONE $2)::date = g.d::date
         GROUP BY g.d ORDER BY g.d`,
        [userId, tz],
      ),
      query<{ today: string }>(`SELECT to_char((now() AT TIME ZONE $1)::date, 'YYYY-MM-DD') AS today`, [tz]),
    ]);

    const c = cards.rows[0];
    const t = tasks.rows[0];
    res.json({
      totalCards: c.total_cards,
      dueNow: c.due_now,
      matureCards: c.mature_cards,
      tasks: {
        plannedToday: t.planned_today,
        doneToday: t.done_today,
        overdue: t.overdue,
        revisionsDue: t.revisions_due,
      },
      streakDays: computeStreak(
        days.rows.map((d) => d.day),
        today.rows[0].today,
      ),
      last7Days: week.rows,
      budget,
    });
  }),
);

export default router;
