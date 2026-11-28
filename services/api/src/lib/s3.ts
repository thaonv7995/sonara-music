import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { ApiConfig } from '../config.js';

export interface StoragePresigner {
  ensureBucketExists(): Promise<void>;
  presignUploadPut(params: {
    objectKey: string;
    contentType: string;
    contentLength: number;
    expiresInSec?: number;
  }): Promise<{ uploadUrl: string; expiresInSec: number }>;
}

/**
 * Standard S3-compatible Presigner (works with Garage, RustFS, MinIO, AWS S3, and Cloudflare R2).
 * Uses `s3Endpoint` for internal container-to-container calls (`ensureBucketExists`)
 * and `s3PublicEndpoint` so host browsers / iPhones receive reachable Presigned PUT URLs.
 */
export class S3StoragePresigner implements StoragePresigner {
  private readonly internalClient: S3Client;
  private readonly presignClient: S3Client;
  private readonly bucket: string;

  constructor(config: ApiConfig) {
    this.bucket = config.s3Bucket;
    const credentials = {
      accessKeyId: config.s3AccessKey,
      secretAccessKey: config.s3SecretKey,
    };

    this.internalClient = new S3Client({
      region: config.s3Region,
      endpoint: config.s3Endpoint,
      forcePathStyle: config.s3ForcePathStyle,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials,
    });

    this.presignClient = new S3Client({
      region: config.s3Region,
      endpoint: config.s3PublicEndpoint,
      forcePathStyle: config.s3ForcePathStyle,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials,
    });
  }

  async ensureBucketExists(): Promise<void> {
    try {
      await this.internalClient.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      await this.internalClient.send(new CreateBucketCommand({ Bucket: this.bucket }));
    }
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
    const uploadUrl = await getSignedUrl(this.presignClient, command, { expiresIn: expiresInSec });
    return { uploadUrl, expiresInSec };
  }
}

export class MockStoragePresigner implements StoragePresigner {
  async ensureBucketExists(): Promise<void> {}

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
