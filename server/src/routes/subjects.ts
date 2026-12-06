import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db';
import { ah, currentUserId, HttpError, uuid } from '../lib/http';
import { requireAuth } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a hex colour like #6366f1');
const subjectBody = z.object({ name: z.string().trim().min(1).max(80), color: color.optional() });
const cardBody = z.object({ front: z.string().trim().min(1).max(2000), back: z.string().trim().min(1).max(4000) });

/** Card columns in API (camelCase) shape. Pass a table alias like 'c.' when joining. */
export const cardColumns = (p = '') => `${p}id, ${p}subject_id AS "subjectId", ${p}front, ${p}back,
  ${p}ease_factor AS "easeFactor", ${p}interval_days AS "intervalDays", ${p}repetitions, ${p}lapses,
  ${p}due_at AS "dueAt", ${p}created_at AS "createdAt", ${p}updated_at AS "updatedAt"`;
export const CARD_COLUMNS = cardColumns();

async function assertOwnSubject(userId: string, subjectId: string) {
  const { rows } = await query<{ id: string; name: string; color: string }>(
    'SELECT id, name, color FROM subjects WHERE id = $1 AND user_id = $2',
    [subjectId, userId],
  );
  if (!rows[0]) throw new HttpError(404, 'Subject not found');
  return rows[0];
}

router.get(
  '/',
  ah(async (req, res) => {
    const { rows } = await query(
      `SELECT s.id, s.name, s.color, s.created_at AS "createdAt",
              COUNT(c.id)::int AS "cardCount",
              COUNT(c.id) FILTER (WHERE c.due_at <= now())::int AS "dueCount"
       FROM subjects s
       LEFT JOIN cards c ON c.subject_id = s.id
       WHERE s.user_id = $1
       GROUP BY s.id
       ORDER BY s.created_at`,
      [currentUserId(req)],
    );
    res.json({ subjects: rows });
  }),
);

router.post(
  '/',
  ah(async (req, res) => {
    const body = subjectBody.parse(req.body);
    const { rows } = await query(
      `INSERT INTO subjects (user_id, name, color) VALUES ($1, $2, COALESCE($3, '#6366f1'))
       RETURNING id, name, color, created_at AS "createdAt", 0 AS "cardCount", 0 AS "dueCount"`,
      [currentUserId(req), body.name, body.color ?? null],
    );
    res.status(201).json({ subject: rows[0] });
  }),
);

router.get(
  '/:id',
  ah(async (req, res) => {
    const subject = await assertOwnSubject(currentUserId(req), uuid.parse(req.params.id));
    res.json({ subject });
  }),
);

router.patch(
  '/:id',
  ah(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const body = subjectBody.partial().parse(req.body);
    const { rows } = await query(
      `UPDATE subjects SET name = COALESCE($3, name), color = COALESCE($4, color)
       WHERE id = $1 AND user_id = $2
       RETURNING id, name, color, created_at AS "createdAt"`,
      [id, currentUserId(req), body.name ?? null, body.color ?? null],
    );
    if (!rows[0]) throw new HttpError(404, 'Subject not found');
    res.json({ subject: rows[0] });
  }),
);

router.delete(
  '/:id',
  ah(async (req, res) => {
    const { rowCount } = await query('DELETE FROM subjects WHERE id = $1 AND user_id = $2', [
      uuid.parse(req.params.id),
      currentUserId(req),
    ]);
    if (!rowCount) throw new HttpError(404, 'Subject not found');
    res.status(204).end();
  }),
);

// ---------- Cards inside a subject ----------

router.get(
  '/:id/cards',
  ah(async (req, res) => {
    const userId = currentUserId(req);
    const subjectId = uuid.parse(req.params.id);
    await assertOwnSubject(userId, subjectId);
    const { rows } = await query(
      `SELECT ${CARD_COLUMNS} FROM cards WHERE subject_id = $1 AND user_id = $2 ORDER BY created_at DESC`,
      [subjectId, userId],
    );
    res.json({ cards: rows });
  }),
);

router.post(
  '/:id/cards',
  ah(async (req, res) => {
    const userId = currentUserId(req);
    const subjectId = uuid.parse(req.params.id);
    await assertOwnSubject(userId, subjectId);
    const body = cardBody.parse(req.body);
    const { rows } = await query(
      `INSERT INTO cards (user_id, subject_id, front, back) VALUES ($1, $2, $3, $4) RETURNING ${CARD_COLUMNS}`,
      [userId, subjectId, body.front, body.back],
    );
    res.status(201).json({ card: rows[0] });
  }),
);

export { cardBody };
export default router;
