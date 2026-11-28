import { createHmac, timingSafeEqual } from 'node:crypto';

export interface SignMediaOptions {
  secret: string;
  resourcePrefix: string;
  expiresAtUnixSec: number;
  userId?: number | null;
}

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

/**
 * Generates a Path-Embedded HMAC Signed URL:
 * `${baseUrl}/s/${envelopeToken}/${objectPath}`
 * Embedding the token in the path prefix ensures Apple's `AVQueuePlayer`,
 * `AVAssetDownloadURLSession`, and Web `hls.js` automatically preserve the token
 * across all relative child `.m3u8`, `init.mp4`, and `.m4s` segment requests!
 */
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
  const subject = params.userId ? String(params.userId) : 'anon';
  const sig = computeMediaHmac({
    secret: params.secret,
    resourcePrefix: prefix,
    expiresAtUnixSec: exp,
    userId: params.userId,
  });

  const envelope = Buffer.from(
    JSON.stringify({ exp, uid: subject, pfx: prefix, sig }),
    'utf8',
  ).toString('base64url');

  const base = params.baseUrl.replace(/\/+$/, '');
  return {
    url: `${base}/s/${envelope}/${cleanObjectPath}`,
    expiresAt: new Date(exp * 1000).toISOString(),
    token: envelope,
  };
}

export function verifyPathEmbeddedMediaUri(params: {
  secret: string;
  mediaRelativeUri: string;
  nowMs?: number;
}): { valid: boolean; objectKey: string | null } {
  const cleaned = (params.mediaRelativeUri.split('?')[0] ?? '')
    .replace(/^\/+/, '')
    .replace(/^media\/+/, '');
  // Expected format: s/<envelope>/<objectKey...>
  if (!cleaned.startsWith('s/')) {
    return { valid: false, objectKey: null };
  }
  const secondSlash = cleaned.indexOf('/', 2);
  if (secondSlash === -1) {
    return { valid: false, objectKey: null };
  }

  const envelope = cleaned.slice(2, secondSlash);
  const objectKey = cleaned.slice(secondSlash + 1);
  if (!envelope || !objectKey) {
    return { valid: false, objectKey: null };
  }

  try {
    const decoded = JSON.parse(Buffer.from(envelope, 'base64url').toString('utf8')) as {
      exp: number;
      uid: string;
      pfx: string;
      sig: string;
    };
    const ok = verifyMediaSignature({
      secret: params.secret,
      requestedObjectPath: objectKey,
      resourcePrefix: decoded.pfx,
      expiresAtUnixSec: Number(decoded.exp),
      userId: decoded.uid === 'anon' ? null : Number(decoded.uid),
      signature: decoded.sig,
      nowMs: params.nowMs,
    });
    return { valid: ok, objectKey: ok ? objectKey : null };
  } catch {
    return { valid: false, objectKey: null };
  }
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
