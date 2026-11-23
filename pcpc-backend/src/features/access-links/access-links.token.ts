import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';

/** 32 random bytes as URL-safe text (43 characters). Not guessable; shown once, in the email. */
export const newToken = (): string => randomBytes(32).toString('base64url');

/** What is stored and looked up. A fast hash is right here because the token is random, not a password. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** A token that cannot be ours is turned away before the database is asked. */
export const looksLikeToken = (value: string): boolean => /^[A-Za-z0-9_-]{43}$/.test(value);

/** Six digits, from a secure source. */
export const newCode = (): string => String(randomInt(0, 1_000_000)).padStart(6, '0');

/** Tied to the link, so a code for one link is no use on another. */
export const hashCode = (linkId: string, code: string): string => createHash('sha256').update(`${linkId}:${code}`).digest('hex');

export const sameText = (a: string, b: string): boolean => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

const sign = (payload: string): string => createHmac('sha256', env.JWT_ACCESS_SECRET).update(`link-pass:${payload}`).digest('base64url');

/** What the page holds after the right code: proof, for a while, that this person confirmed it is them. It is signed, so it cannot be made up. */
export function signPass(linkId: string, expiresAt: Date): string {
  const payload = Buffer.from(JSON.stringify({ l: linkId, e: Math.floor(expiresAt.getTime() / 1000) })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

/** The link a pass was issued for, or null when it is not ours, was changed, or has run out. */
export function readPass(pass: string | undefined, now: Date): { linkId: string } | null {
  if (!pass || pass.length > 400) return null;
  const [payload, signature] = pass.split('.');
  if (!payload || !signature || !sameText(signature, sign(payload))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { l?: unknown; e?: unknown };
    if (typeof parsed.l !== 'string' || typeof parsed.e !== 'number' || parsed.e * 1000 <= now.getTime()) return null;
    return { linkId: parsed.l };
  } catch {
    return null;
  }
}
