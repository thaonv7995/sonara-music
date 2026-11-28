import { Client } from 'minio';
import type { Readable } from 'stream';
import { config } from '../config.js';
import { logger } from './logger.js';

export const storageClient = new Client({
  endPoint: config.minio.endPoint,
  port: config.minio.port,
  useSSL: config.minio.useSSL,
  accessKey: config.minio.accessKey,
  secretKey: config.minio.secretKey
});

export async function ensureBucket(): Promise<void> {
  const exists = await storageClient.bucketExists(config.bucket).catch((error) => {
    logger.error({ error }, 'minio bucket exists check failed');
    throw error;
  });
  if (!exists) {
    await storageClient.makeBucket(config.bucket, '').catch((error) => {
      logger.error({ error }, 'minio bucket creation failed');
      throw error;
    });
    logger.info({ bucket: config.bucket }, 'created minio bucket');
  }
  // Bucket policy intentionally not applied to keep objects private
}

export const putObject = async (
  key: string,
  body: Buffer | Readable,
  size?: number,
  meta?: Record<string, string>
): Promise<void> => {
  await storageClient.putObject(config.bucket, key, body, size, meta);
};

export const getObject = async (key: string): Promise<Readable> => {
  return storageClient.getObject(config.bucket, key);
};

export const removeObject = async (key: string) => {
  await storageClient.removeObject(config.bucket, key);
};

export const removePrefix = async (prefix: string) => {
  const objects: string[] = [];
  await new Promise<void>((resolve, reject) => {
    const stream = storageClient.listObjectsV2(config.bucket, prefix, true);
    stream.on('data', (obj) => {
      if (obj?.name) objects.push(obj.name as string);
    });
    stream.on('error', reject);
    stream.on('end', resolve);
  });
  if (objects.length > 0) {
    await storageClient.removeObjects(config.bucket, objects);
  }
};

export const listObjects = async (prefix: string, maxKeys?: number): Promise<string[]> => {
  const objects: string[] = [];
  await new Promise<void>((resolve, reject) => {
    const stream = storageClient.listObjectsV2(config.bucket, prefix, true);
    stream.on('data', (obj) => {
      if (obj?.name) {
        objects.push(obj.name as string);
        if (maxKeys && objects.length >= maxKeys) {
          stream.destroy();
        }
      }
    });
    stream.on('error', reject);
    stream.on('end', resolve);
  });
  return objects.slice(0, maxKeys || objects.length);
};
