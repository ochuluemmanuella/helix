import { Router } from 'express';
import { query } from '../db';
import { ah, currentUserId, HttpError, uuid } from '../lib/http';
import { requireAuth } from '../middleware/auth';
import { CARD_COLUMNS, cardBody } from './subjects';

const router = Router();
router.use(requireAuth);

router.patch(
  '/:id',
  ah(async (req, res) => {
    const body = cardBody.partial().parse(req.body);
    const { rows } = await query(
      `UPDATE cards SET front = COALESCE($3, front), back = COALESCE($4, back), updated_at = now()
       WHERE id = $1 AND user_id = $2 RETURNING ${CARD_COLUMNS}`,
      [uuid.parse(req.params.id), currentUserId(req), body.front ?? null, body.back ?? null],
    );
    if (!rows[0]) throw new HttpError(404, 'Card not found');
    res.json({ card: rows[0] });
  }),
);

/** Forget all scheduling progress and treat the card as new. */
router.post(
  '/:id/reset',
  ah(async (req, res) => {
    const { rows } = await query(
      `UPDATE cards SET ease_factor = 2.5, interval_days = 0, repetitions = 0, lapses = 0,
              due_at = now(), updated_at = now()
       WHERE id = $1 AND user_id = $2 RETURNING ${CARD_COLUMNS}`,
      [uuid.parse(req.params.id), currentUserId(req)],
    );
    if (!rows[0]) throw new HttpError(404, 'Card not found');
    res.json({ card: rows[0] });
  }),
);

router.delete(
  '/:id',
  ah(async (req, res) => {
    const { rowCount } = await query('DELETE FROM cards WHERE id = $1 AND user_id = $2', [
      uuid.parse(req.params.id),
      currentUserId(req),
    ]);
    if (!rowCount) throw new HttpError(404, 'Card not found');
    res.status(204).end();
  }),
);

export default router;
