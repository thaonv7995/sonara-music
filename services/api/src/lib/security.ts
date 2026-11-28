import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';

export interface AccessTokenClaims {
  userId: number;
  username: string;
  role: 'admin' | 'member';
}

/**
 * Bcrypt cost 10 — 100% compatible with existing `$2b$10$...` password hashes
 * migrated from MariaDB v1 so existing users sign in without resetting passwords.
 */
export async function hashPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, 10);
}

export async function verifyPassword(plainPassword: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plainPassword, hash);
}

export async function signAccessToken(
  claims: AccessTokenClaims,
  secret: string,
  expiresInSec: number,
): Promise<string> {
  const key = new TextEncoder().encode(secret);
  return new SignJWT({
    username: claims.username,
    role: claims.role,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(String(claims.userId))
    .setIssuedAt()
    .setExpirationTime(`${expiresInSec}s`)
    .sign(key);
}

export async function verifyAccessToken(
  token: string,
  secret: string,
): Promise<AccessTokenClaims | null> {
  try {
    const key = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] });
    if (!payload.sub) return null;
    const userId = Number.parseInt(payload.sub, 10);
    if (!Number.isFinite(userId)) return null;
    return {
      userId,
      username: String(payload.username ?? ''),
      role: payload.role === 'admin' ? 'admin' : 'member',
    };
  } catch {
    return null;
  }
}

export function generateOpaqueRefreshToken(): { rawToken: string; tokenHash: string } {
  const rawToken = randomBytes(48).toString('base64url');
  return {
    rawToken,
    tokenHash: hashRefreshToken(rawToken),
  };
}

export function hashRefreshToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}
