export interface ApiConfig {
  nodeEnv: string;
  port: number;
  publicApiUrl: string;
  publicMediaUrl: string;
  databaseUrl: string;
  valkeyUrl: string;
  s3Endpoint: string;
  s3PublicEndpoint: string;
  s3Region: string;
  s3AccessKey: string;
  s3SecretKey: string;
  s3Bucket: string;
  s3ForcePathStyle: boolean;
  jwtAccessSecret: string;
  jwtAccessExpiresSec: number;
  refreshTokenTtlDays: number;
  mediaSigningSecret: string;
  mediaUrlTtlSec: number;
  allowRegistration: boolean;
  adminEmail: string;
  adminUsername: string;
  adminPassword: string;
  aiProviderDataDir: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  return {
    nodeEnv: env.NODE_ENV ?? 'development',
    port: Number.parseInt(env.API_PORT ?? '8080', 10),
    publicApiUrl: (env.PUBLIC_API_URL ?? 'http://localhost:22795').replace(/\/+$/, ''),
    publicMediaUrl: (env.PUBLIC_MEDIA_URL ?? 'http://localhost:22795/media').replace(/\/+$/, ''),
    databaseUrl:
      env.DATABASE_URL ?? 'postgresql://music:music_secret@localhost:22791/personal_music_v2',
    valkeyUrl: env.VALKEY_URL ?? 'redis://localhost:22792',
    s3Endpoint: env.S3_ENDPOINT ?? 'http://localhost:22793',
    s3PublicEndpoint: env.S3_PUBLIC_ENDPOINT ?? env.S3_ENDPOINT ?? 'http://localhost:22793',
    s3Region: env.S3_REGION ?? 'auto',
    s3AccessKey: env.S3_ACCESS_KEY ?? 'minio',
    s3SecretKey: env.S3_SECRET_KEY ?? 'minio12345',
    s3Bucket: env.S3_BUCKET ?? 'music-media-v2',
    s3ForcePathStyle: (env.S3_FORCE_PATH_STYLE ?? 'true') === 'true',
    jwtAccessSecret: env.JWT_ACCESS_SECRET ?? 'dev_only_jwt_access_secret_change_in_prod_32chars',
    jwtAccessExpiresSec: Number.parseInt(env.JWT_ACCESS_EXPIRES_SEC ?? '900', 10),
    refreshTokenTtlDays: Number.parseInt(env.REFRESH_TOKEN_TTL_DAYS ?? '30', 10),
    mediaSigningSecret:
      env.MEDIA_SIGNING_SECRET ?? 'dev_only_hmac_media_signing_secret_change_in_prod',
    mediaUrlTtlSec: Number.parseInt(env.MEDIA_URL_TTL_SEC ?? '21600', 10),
    allowRegistration: (env.ALLOW_REGISTRATION ?? 'false') === 'true',
    adminEmail: (env.ADMIN_EMAIL ?? 'admin@sonara.com').trim().toLowerCase(),
    adminUsername: (env.ADMIN_USERNAME ?? 'admin').trim(),
    adminPassword: (env.ADMIN_PASSWORD ?? '').trim(),
    aiProviderDataDir: env.AI_PROVIDER_DATA_DIR ?? '/tmp/sonara-ai-providers',
  };
}
