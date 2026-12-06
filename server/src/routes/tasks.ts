import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db';
import { ah, currentUserId, HttpError, uuid } from '../lib/http';
import { Rating, schedule } from '../lib/sm2';
import { requireAuth } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

// ---------- validation ----------

function isRealDate(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
const ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date like 2026-12-31')
  .refine(isRealDate, 'is not a real date');
const hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be a time like 18:30');

const title = z.string().trim().min(1).max(200);
const notes = z.string().trim().max(4000);
const duration = z.number().int().min(5).max(720);

const createBody = z.object({
  title,
  notes: notes.optional(),
  plannedDate: ymd,
  startTime: hm.nullable().optional(),
  durationMinutes: duration.nullable().optional(),
  subjectId: uuid.nullable().optional(),
  /** Repeat the same task on the same weekday for this many extra weeks (a weekly schedule). */
  repeatWeeks: z.number().int().min(0).max(26).optional(),
});

const patchBody = z
  .object({
    title,
    notes,
    plannedDate: ymd,
    startTime: hm.nullable(),
    durationMinutes: duration.nullable(),
    subjectId: uuid.nullable(),
  })
  .partial();

const ratingBody = z.object({
  rating: z.enum(['again', 'hard', 'good', 'easy']),
  durationMs: z.number().int().min(0).max(60 * 60 * 1000).optional(),
});

// ---------- SQL helpers ----------

const taskColumns = (p = '') => `${p}id, ${p}subject_id AS "subjectId", ${p}title, ${p}notes,
  to_char(${p}planned_date, 'YYYY-MM-DD') AS "plannedDate",
  to_char(${p}start_time, 'HH24:MI') AS "startTime",
  ${p}duration_minutes AS "durationMinutes", ${p}completed_at AS "completedAt",
  ${p}ease_factor AS "easeFactor", ${p}interval_days AS "intervalDays", ${p}repetitions,
  ${p}review_due_at AS "reviewDueAt", ${p}created_at AS "createdAt"`;

const ORDER = 't.planned_date, t.start_time NULLS LAST, t.created_at';

/** Task rows with their subject's name and colour. `from` may add joins; `where` and `tail` are our own constants. */
const taskSelect = (where: string, tail = '', from = '') =>
  `SELECT ${taskColumns('t.')}, s.name AS "subjectName", s.color AS "subjectColor"
   FROM tasks t LEFT JOIN subjects s ON s.id = t.subject_id ${from}
   WHERE ${where} ${tail}`;

async function getTask(userId: string, id: string) {
  const { rows } = await query(taskSelect('t.id = $1 AND t.user_id = $2'), [id, userId]);
  if (!rows[0]) throw new HttpError(404, 'Task not found');
  return rows[0];
}

async function assertOwnSubject(userId: string, subjectId: string) {
  const { rowCount } = await query('SELECT 1 FROM subjects WHERE id = $1 AND user_id = $2', [subjectId, userId]);
  if (!rowCount) throw new HttpError(404, 'Subject not found');
}

// ---------- listing ----------

router.get(
  '/',
  ah(async (req, res) => {
    const q = z.object({ from: ymd, to: ymd }).parse(req.query);
    const days = (Date.parse(`${q.to}T00:00:00Z`) - Date.parse(`${q.from}T00:00:00Z`)) / 86_400_000;
    if (days < 0 || days > 62) throw new HttpError(400, 'Date range must be between 0 and 62 days.');
    const { rows } = await query(
      taskSelect('t.user_id = $1 AND t.planned_date BETWEEN $2 AND $3', `ORDER BY ${ORDER}`),
      [currentUserId(req), q.from, q.to],
    );
    res.json({ tasks: rows });
  }),
);

/** Unfinished tasks whose day has passed, using the user's own timezone to decide what "today" is. */
router.get(
  '/overdue',
  ah(async (req, res) => {
    const { rows } = await query(
      taskSelect(
        `t.user_id = $1 AND t.completed_at IS NULL AND t.planned_date < (now() AT TIME ZONE u.timezone)::date`,
        `ORDER BY ${ORDER} LIMIT 100`,
        'JOIN users u ON u.id = t.user_id',
      ),
      [currentUserId(req)],
    );
    res.json({ tasks: rows });
  }),
);

// ---------- spaced revision of completed tasks ----------

router.get(
  '/revision/queue',
  ah(async (req, res) => {
    const userId = currentUserId(req);
    const [list, total] = await Promise.all([
      query(
        taskSelect(
          't.user_id = $1 AND t.completed_at IS NOT NULL AND t.review_due_at <= now()',
          'ORDER BY t.review_due_at LIMIT 50',
        ),
        [userId],
      ),
      query<{ total: number }>(
        `SELECT COUNT(*)::int AS total FROM tasks
         WHERE user_id = $1 AND completed_at IS NOT NULL AND review_due_at <= now()`,
        [userId],
      ),
    ]);
    res.json({ tasks: list.rows, totalDue: total.rows[0].total });
  }),
);

router.post(
  '/revision/:id',
  ah(async (req, res) => {
    const userId = currentUserId(req);
    const id = uuid.parse(req.params.id);
    const body = ratingBody.parse(req.body);
    const rating: Rating = body.rating;

    await withTransaction(async (c) => {
      // Lock the row so a double-click can't apply twice
      const { rows } = await c.query<{
        ease_factor: number;
        interval_days: number;
        repetitions: number;
        lapses: number;
      }>(
        `SELECT ease_factor, interval_days, repetitions, lapses FROM tasks
         WHERE id = $1 AND user_id = $2 AND completed_at IS NOT NULL FOR UPDATE`,
        [id, userId],
      );
      const cur = rows[0];
      if (!cur) throw new HttpError(404, 'Task not found');

      const next = schedule(
        {
          easeFactor: cur.ease_factor,
          intervalDays: cur.interval_days,
          repetitions: cur.repetitions,
          lapses: cur.lapses,
        },
        rating,
      );
      await c.query(
        `UPDATE tasks SET ease_factor = $3, interval_days = $4, repetitions = $5, lapses = $6,
                review_due_at = $7, updated_at = now()
         WHERE id = $1 AND user_id = $2`,
        [id, userId, next.easeFactor, next.intervalDays, next.repetitions, next.lapses, next.dueAt],
      );
      await c.query('INSERT INTO task_reviews (user_id, task_id, rating, duration_ms) VALUES ($1, $2, $3, $4)', [
        userId,
        id,
        rating,
        body.durationMs ?? null,
      ]);
    });

    res.json({ task: await getTask(userId, id) });
  }),
);

// ---------- create / edit / complete / delete ----------

router.post(
  '/',
  ah(async (req, res) => {
    const userId = currentUserId(req);
    const body = createBody.parse(req.body);
    if (body.subjectId) await assertOwnSubject(userId, body.subjectId);

    const inserted = await query<{ id: string }>(
      `INSERT INTO tasks (user_id, subject_id, title, notes, planned_date, start_time, duration_minutes)
       SELECT $1::uuid, $2::uuid, $3::text, $4::text, $5::date + (g * 7), $6::time, $7::int
       FROM generate_series(0, $8::int) AS g
       RETURNING id`,
      [
        userId,
        body.subjectId ?? null,
        body.title,
        body.notes ?? '',
        body.plannedDate,
        body.startTime ?? null,
        body.durationMinutes ?? null,
        body.repeatWeeks ?? 0,
      ],
    );
    const { rows } = await query(taskSelect('t.id = ANY($1::uuid[]) AND t.user_id = $2', `ORDER BY ${ORDER}`), [
      inserted.rows.map((r) => r.id),
      userId,
    ]);
    res.status(201).json({ tasks: rows });
  }),
);

const PATCH_COLUMNS = {
  title: 'title',
  notes: 'notes',
  plannedDate: 'planned_date',
  startTime: 'start_time',
  durationMinutes: 'duration_minutes',
  subjectId: 'subject_id',
} as const;

router.patch(
  '/:id',
  ah(async (req, res) => {
    const userId = currentUserId(req);
    const id = uuid.parse(req.params.id);
    const body = patchBody.parse(req.body) as Record<string, unknown>;
    if (body.subjectId) await assertOwnSubject(userId, body.subjectId as string);

    // Only whitelisted keys become columns, and `null` is a real value (clears the field)
    const sets: string[] = [];
    const params: unknown[] = [id, userId];
    for (const [key, column] of Object.entries(PATCH_COLUMNS)) {
      if (body[key] !== undefined) {
        params.push(body[key]);
        sets.push(`${column} = $${params.length}`);
      }
    }
    if (!sets.length) throw new HttpError(400, 'Nothing to update.');

    const { rowCount } = await query(
      `UPDATE tasks SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 AND user_id = $2`,
      params,
    );
    if (!rowCount) throw new HttpError(404, 'Task not found');
    res.json({ task: await getTask(userId, id) });
  }),
);

/** Tick a task off. It then enters the revision cycle: first revision tomorrow, then 6 days later, etc. */
router.post(
  '/:id/complete',
  ah(async (req, res) => {
    const userId = currentUserId(req);
    const id = uuid.parse(req.params.id);
    // `completed_at IS NULL` makes this idempotent: ticking twice never resets revision progress
    await query(
      `UPDATE tasks SET completed_at = now(), ease_factor = 2.5, interval_days = 1, repetitions = 1,
              lapses = 0, review_due_at = now() + interval '1 day', updated_at = now()
       WHERE id = $1 AND user_id = $2 AND completed_at IS NULL`,
      [id, userId],
    );
    res.json({ task: await getTask(userId, id) });
  }),
);

router.post(
  '/:id/uncomplete',
  ah(async (req, res) => {
    const userId = currentUserId(req);
    const id = uuid.parse(req.params.id);
    await query(
      `UPDATE tasks SET completed_at = NULL, review_due_at = NULL, ease_factor = 2.5, interval_days = 0,
              repetitions = 0, lapses = 0, updated_at = now()
       WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    res.json({ task: await getTask(userId, id) });
  }),
);

router.delete(
  '/:id',
  ah(async (req, res) => {
    const { rowCount } = await query('DELETE FROM tasks WHERE id = $1 AND user_id = $2', [
      uuid.parse(req.params.id),
      currentUserId(req),
    ]);
    if (!rowCount) throw new HttpError(404, 'Task not found');
    res.status(204).end();
  }),
);

export default router;
