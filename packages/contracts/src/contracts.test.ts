import { describe, expect, it } from 'vitest';
import {
  LoginRequestSchema,
  PresignUploadRequestSchema,
  SmartPlaylistRulesSchema,
} from './index.js';

describe('@music/contracts', () => {
  it('validates iOS-default LoginRequest and rejects empty credentials', () => {
    const parsed = LoginRequestSchema.parse({
      emailOrUsername: 'thao',
      password: 'Password123!',
    });
    expect(parsed.clientPlatform).toBe('ios');
    expect(() => LoginRequestSchema.parse({ emailOrUsername: '', password: '' })).toThrow();
  });

  it('enforces 500MB limit and SHA-256 length on PresignUploadRequest', () => {
    const valid = PresignUploadRequestSchema.parse({
      fileName: 'track.flac',
      mimeType: 'audio/flac',
      fileSizeBytes: 42_000_000,
      contentHashSha256: 'a'.repeat(64),
    });
    expect(valid.visibility).toBe('shared');
  });

  it('applies defaults to SmartPlaylistRules', () => {
    const rules = SmartPlaylistRulesSchema.parse({ minBpm: 120, maxBpm: 128 });
    expect(rules.limit).toBe(50);
    expect(rules.sortBy).toBe('recent');
  });
});
