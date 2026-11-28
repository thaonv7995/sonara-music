import { randomBytes } from 'node:crypto';
import type { ApiConfig } from '../config.js';
import type { MusicRepository } from '../repositories/store.js';
import { hashPassword } from './security.js';

const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

export function generateBootstrapPassword(length = 16): string {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += PASSWORD_ALPHABET[bytes[i]! % PASSWORD_ALPHABET.length];
  }
  return out;
}

export interface BootstrapAdminResult {
  created: boolean;
  email?: string;
  username?: string;
  generatedPassword?: string;
}

/**
 * Ensures the personal server always starts with its single owner account (`admin@sonara.com`)
 * on a fresh database without ever overwriting existing credentials on subsequent restarts.
 */
export async function ensureBootstrapAdmin(
  repo: MusicRepository,
  config: ApiConfig,
): Promise<BootstrapAdminResult> {
  const existingUsers = await repo.countUsers();
  if (existingUsers > 0) {
    return { created: false };
  }

  const email = config.adminEmail || 'admin@sonara.com';
  const username = config.adminUsername || 'admin';
  const configuredPassword = config.adminPassword;
  const password =
    configuredPassword.length >= 8 ? configuredPassword : generateBootstrapPassword();

  const passwordHash = await hashPassword(password);
  await repo.createUser({
    email,
    username,
    passwordHash,
    displayName: 'Sonara Admin',
    role: 'admin',
  });

  return {
    created: true,
    email,
    username,
    generatedPassword: configuredPassword.length >= 8 ? undefined : password,
  };
}
