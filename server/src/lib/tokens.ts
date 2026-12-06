import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config';

/** Random, URL-safe reset token. The raw token goes in the email; only its hash is stored. */
export function generateResetToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export interface JwtPayload {
  sub: string;
  tv: number; // token_version
}

export function signAccessToken(userId: string, tokenVersion: number): string {
  return jwt.sign({ tv: tokenVersion }, config.jwtSecret, {
    subject: userId,
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, config.jwtSecret);
  if (typeof decoded === 'string' || !decoded.sub || typeof decoded.tv !== 'number') {
    throw new Error('Malformed token');
  }
  return { sub: decoded.sub, tv: decoded.tv };
}
