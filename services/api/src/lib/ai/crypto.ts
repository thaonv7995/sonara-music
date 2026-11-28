import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export interface StoredApiConfigs {
  apiGoogle?: {
    apiKey?: string;
    model?: string;
  };
  apiCompatible?: {
    apiKey?: string;
    baseUrl?: string;
    model?: string;
  };
}

function deriveKey(secret: string): Buffer {
  return createHash('sha256').update(`sonara:ai-provider-key:v1:${secret}`).digest();
}

export function encryptApiConfigs(configs: StoredApiConfigs, secret: string): string {
  const key = deriveKey(secret);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(configs), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptApiConfigs(
  encrypted: string | null | undefined,
  secret: string,
): StoredApiConfigs {
  if (!encrypted) return {};
  const parts = encrypted.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') return {};
  try {
    const key = deriveKey(secret);
    const iv = Buffer.from(parts[1]!, 'base64');
    const authTag = Buffer.from(parts[2]!, 'base64');
    const ciphertext = Buffer.from(parts[3]!, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const parsed = JSON.parse(decrypted.toString('utf8')) as StoredApiConfigs;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function maskApiKey(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 8) return `${trimmed.slice(0, 2)}***`;
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}
