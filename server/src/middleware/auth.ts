import { query } from '../db';
import { ah, HttpError } from '../lib/http';
import { verifyAccessToken } from '../lib/tokens';

/**
 * Requires a valid Bearer token. Also checks token_version so that every
 * session is logged out after a password reset or change.
 */
export const requireAuth = ah(async (req, _res, next) => {
  const header = req.headers.authorization ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw new HttpError(401, 'Not authenticated');

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new HttpError(401, 'Session expired. Please log in again.');
  }

  const { rows } = await query<{ token_version: number }>('SELECT token_version FROM users WHERE id = $1', [
    payload.sub,
  ]);
  if (!rows[0] || rows[0].token_version !== payload.tv) {
    throw new HttpError(401, 'Session expired. Please log in again.');
  }

  req.userId = payload.sub;
  next();
});
