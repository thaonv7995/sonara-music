import { createHmac, timingSafeEqual } from 'node:crypto';

export interface SignMediaOptions {
  secret: string;
  resourcePrefix: string;
  expiresAtUnixSec: number;
  userId?: number | null;
}

/**
 * Generates an HMAC-SHA256 signature bound to an HLS directory prefix or lossless object key.
 * Prefix-binding allows Apple's AVQueuePlayer / hls.js to request child `.m3u8` and `.m4s`
 * segments under the same signed directory token when needed.
 */
export function computeMediaHmac({
  secret,
  resourcePrefix,
  expiresAtUnixSec,
  userId,
}: SignMediaOptions): string {
  const normalizedPrefix = resourcePrefix.replace(/^\/+/, '');
  const subject = userId ? String(userId) : 'anon';
  const payload = `${normalizedPrefix}|${expiresAtUnixSec}|${subject}`;
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function buildSignedMediaUrl(params: {
  baseUrl: string;
  objectPath: string;
  resourcePrefix?: string;
  secret: string;
  ttlSec: number;
  userId?: number | null;
  nowMs?: number;
}): { url: string; expiresAt: string; token: string } {
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const exp = nowSec + params.ttlSec;
  const cleanObjectPath = params.objectPath.replace(/^\/+/, '');
  const prefix = (params.resourcePrefix ?? cleanObjectPath).replace(/^\/+/, '');
  const token = computeMediaHmac({
    secret: params.secret,
    resourcePrefix: prefix,
    expiresAtUnixSec: exp,
    userId: params.userId,
  });

  const base = params.baseUrl.replace(/\/+$/, '');
  const query = new URLSearchParams({
    exp: String(exp),
    uid: params.userId ? String(params.userId) : 'anon',
    pfx: prefix,
    sig: token,
  });

  return {
    url: `${base}/${cleanObjectPath}?${query.toString()}`,
    expiresAt: new Date(exp * 1000).toISOString(),
    token,
  };
}

export function verifyMediaSignature(params: {
  secret: string;
  requestedObjectPath: string;
  resourcePrefix: string;
  expiresAtUnixSec: number;
  userId?: number | null;
  signature: string;
  nowMs?: number;
}): boolean {
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  if (!Number.isFinite(params.expiresAtUnixSec) || params.expiresAtUnixSec < nowSec) {
    return false;
  }

  const cleanRequested = params.requestedObjectPath.replace(/^\/+/, '');
  const cleanPrefix = params.resourcePrefix.replace(/^\/+/, '');
  if (cleanRequested !== cleanPrefix && !cleanRequested.startsWith(`${cleanPrefix}/`)) {
    return false;
  }

  const expected = computeMediaHmac({
    secret: params.secret,
    resourcePrefix: cleanPrefix,
    expiresAtUnixSec: params.expiresAtUnixSec,
    userId: params.userId,
  });

  const expectedBuf = Buffer.from(expected);
  const actualBuf = Buffer.from(params.signature);
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, actualBuf);
}
