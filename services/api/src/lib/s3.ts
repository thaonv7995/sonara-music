import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { ApiConfig } from '../config.js';

export interface StoragePresigner {
  presignUploadPut(params: {
    objectKey: string;
    contentType: string;
    contentLength: number;
    expiresInSec?: number;
  }): Promise<{ uploadUrl: string; expiresInSec: number }>;
}

/**
 * Standard S3-compatible Presigner (works with Garage, RustFS, MinIO, AWS S3, and Cloudflare R2).
 */
export class S3StoragePresigner implements StoragePresigner {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(config: ApiConfig) {
    this.bucket = config.s3Bucket;
    this.client = new S3Client({
      region: config.s3Region,
      endpoint: config.s3Endpoint,
      forcePathStyle: config.s3ForcePathStyle,
      credentials: {
        accessKeyId: config.s3AccessKey,
        secretAccessKey: config.s3SecretKey,
      },
    });
  }

  async presignUploadPut(params: {
    objectKey: string;
    contentType: string;
    contentLength: number;
    expiresInSec?: number;
  }): Promise<{ uploadUrl: string; expiresInSec: number }> {
    const expiresInSec = params.expiresInSec ?? 900;
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: params.objectKey,
      ContentType: params.contentType,
      ContentLength: params.contentLength,
    });
    const uploadUrl = await getSignedUrl(this.client, command, { expiresIn: expiresInSec });
    return { uploadUrl, expiresInSec };
  }
}

export class MockStoragePresigner implements StoragePresigner {
  async presignUploadPut(params: {
    objectKey: string;
    contentType: string;
    contentLength: number;
    expiresInSec?: number;
  }): Promise<{ uploadUrl: string; expiresInSec: number }> {
    const expiresInSec = params.expiresInSec ?? 900;
    return {
      uploadUrl: `https://s3.mock.local/music-media-v2/${params.objectKey}?X-Amz-Expires=${expiresInSec}`,
      expiresInSec,
    };
  }
}
