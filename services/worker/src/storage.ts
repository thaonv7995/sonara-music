import { Client, type UploadedObjectInfo } from 'minio';
import type { Readable } from 'node:stream';
import { config } from './config.js';

export const storageClient = new Client({
  endPoint: config.minio.endPoint,
  port: config.minio.port,
  useSSL: config.minio.useSSL,
  accessKey: config.minio.accessKey,
  secretKey: config.minio.secretKey
});

export const getObjectStream = (key: string): Promise<Readable> => storageClient.getObject(config.bucket, key);

export const putObject = (
  key: string,
  stream: Buffer | Readable,
  size?: number,
  meta?: Record<string, string>
): Promise<UploadedObjectInfo> => storageClient.putObject(config.bucket, key, stream, size, meta);

export const ensureBucket = async () => {
  const exists = await storageClient.bucketExists(config.bucket);
  if (!exists) {
    await storageClient.makeBucket(config.bucket, '');
  }
  try {
    const policy = {
      Version: '2012-10-17',
      Statement: [
        {
          Effect: 'Allow',
          Principal: { AWS: ['*'] },
          Action: ['s3:GetObject'],
          Resource: [`arn:aws:s3:::${config.bucket}/*`]
        }
      ]
    };
    await storageClient.setBucketPolicy(config.bucket, JSON.stringify(policy));
  } catch (error) {
    // Worker should continue even if policy update fails (e.g., in read-only mode)
  }
};
