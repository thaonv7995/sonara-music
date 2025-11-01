import dotenv from 'dotenv';

dotenv.config();

const parseNumber = (value: string | undefined, fallback: number) => {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parseMinio = (raw: string | undefined) => {
  if (!raw) {
    return {
      endPoint: 'localhost',
      port: 9000,
      useSSL: false
    };
  }
  try {
    const url = raw.startsWith('http') ? new URL(raw) : new URL(`http://${raw}`);
    return {
      endPoint: url.hostname,
      port: Number(url.port || (url.protocol === 'https:' ? 443 : 80)),
      useSSL: url.protocol === 'https:'
    };
  } catch {
    return {
      endPoint: raw,
      port: 9000,
      useSSL: false
    };
  }
};

const minioParsed = parseMinio(process.env.MINIO_ENDPOINT);

export const config = {
  pollIntervalMs: parseNumber(process.env.WORKER_POLL_INTERVAL_MS, 5000),
  tempDir: process.env.WORKER_TEMP_DIR ?? undefined,
  database: {
    host: process.env.DB_HOST ?? 'localhost',
    port: parseNumber(process.env.DB_PORT, 3306),
    user: process.env.DB_USER ?? 'app',
    password: process.env.DB_PASSWORD ?? 'app',
    database: process.env.DB_NAME ?? 'music'
  },
  minio: {
    ...minioParsed,
    accessKey: process.env.MINIO_ACCESS_KEY ?? 'minio',
    secretKey: process.env.MINIO_SECRET_KEY ?? 'minio123'
  },
  bucket: process.env.BUCKET_NAME ?? 'music-media'
};
