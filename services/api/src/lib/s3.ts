import {
  CreateBucketCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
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
    publicEndpoint?: string;
  }): Promise<{ uploadUrl: string; expiresInSec: number }>;
  putObject(params: {
    objectKey: string;
    body: Buffer | Uint8Array;
    contentType: string;
    cacheControl?: string;
  }): Promise<void>;
  deleteObject(objectKey: string): Promise<void>;
  deletePrefix(prefix: string): Promise<number>;
}

/**
 * Standard S3-compatible Presigner (works with Garage, RustFS, MinIO, AWS S3, and Cloudflare R2).
 * Uses `s3Endpoint` for internal container-to-container calls (`ensureBucketExists`)
 * and `s3PublicEndpoint` (or the incoming HTTPS reverse-proxy origin) so browsers / iPhones
 * receive reachable SigV4 Presigned PUT URLs matching the active origin.
 */
export class S3StoragePresigner implements StoragePresigner {
  private readonly internalClient: S3Client;
  private readonly defaultPublicEndpoint: string;
  private readonly presignClients = new Map<string, S3Client>();
  private readonly bucket: string;
  private readonly region: string;
  private readonly forcePathStyle: boolean;
  private readonly credentials: { accessKeyId: string; secretAccessKey: string };

  constructor(config: ApiConfig) {
    this.bucket = config.s3Bucket;
    this.region = config.s3Region;
    this.forcePathStyle = config.s3ForcePathStyle;
    this.defaultPublicEndpoint = config.s3PublicEndpoint.replace(/\/+$/, '');
    this.credentials = {
      accessKeyId: config.s3AccessKey,
      secretAccessKey: config.s3SecretKey,
    };

    this.internalClient = new S3Client({
      region: this.region,
      endpoint: config.s3Endpoint,
      forcePathStyle: this.forcePathStyle,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: this.credentials,
    });

    this.getPresignClient(this.defaultPublicEndpoint);
  }

  private getPresignClient(endpoint: string): S3Client {
    const normalized = endpoint.replace(/\/+$/, '');
    const cached = this.presignClients.get(normalized);
    if (cached) return cached;

    const client = new S3Client({
      region: this.region,
      endpoint: normalized,
      forcePathStyle: this.forcePathStyle,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: this.credentials,
    });
    if (this.presignClients.size >= 16) {
      const oldestKey = this.presignClients.keys().next().value;
      if (oldestKey) this.presignClients.delete(oldestKey);
    }
    this.presignClients.set(normalized, client);
    return client;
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
    publicEndpoint?: string;
  }): Promise<{ uploadUrl: string; expiresInSec: number }> {
    const expiresInSec = params.expiresInSec ?? 900;
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: params.objectKey,
      ContentType: params.contentType,
      ContentLength: params.contentLength,
    });
    const client = this.getPresignClient(params.publicEndpoint ?? this.defaultPublicEndpoint);
    const uploadUrl = await getSignedUrl(client, command, { expiresIn: expiresInSec });
    return { uploadUrl, expiresInSec };
  }

  async putObject(params: {
    objectKey: string;
    body: Buffer | Uint8Array;
    contentType: string;
    cacheControl?: string;
  }): Promise<void> {
    const cleanKey = params.objectKey.replace(/^\/+/, '');
    if (!cleanKey) return;
    await this.internalClient.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: cleanKey,
        Body: params.body,
        ContentType: params.contentType,
        CacheControl: params.cacheControl ?? 'public, max-age=2592000, immutable',
      }),
    );
  }

  async deleteObject(objectKey: string): Promise<void> {
    const cleanKey = objectKey.replace(/^\/+/, '');
    if (!cleanKey) return;
    await this.internalClient.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: cleanKey }));
  }

  async deletePrefix(prefix: string): Promise<number> {
    const cleanPrefix = prefix.replace(/^\/+/, '');
    if (!cleanPrefix) return 0;

    let deletedCount = 0;
    let continuationToken: string | undefined;

    do {
      const listed = await this.internalClient.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: cleanPrefix,
          ContinuationToken: continuationToken,
        }),
      );
      const keys = (listed.Contents ?? [])
        .map((obj) => obj.Key)
        .filter((key): key is string => Boolean(key));

      for (const key of keys) {
        await this.internalClient.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
        deletedCount += 1;
      }

      continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
    } while (continuationToken);

    return deletedCount;
  }
}

export class MockStoragePresigner implements StoragePresigner {
  async ensureBucketExists(): Promise<void> {}

  async presignUploadPut(params: {
    objectKey: string;
    contentType: string;
    contentLength: number;
    expiresInSec?: number;
    publicEndpoint?: string;
  }): Promise<{ uploadUrl: string; expiresInSec: number }> {
    const expiresInSec = params.expiresInSec ?? 900;
    const base = (params.publicEndpoint ?? 'https://s3.mock.local').replace(/\/+$/, '');
    return {
      uploadUrl: `${base}/music-media-v2/${params.objectKey}?X-Amz-Expires=${expiresInSec}`,
      expiresInSec,
    };
  }

  async putObject(_params: {
    objectKey: string;
    body: Buffer | Uint8Array;
    contentType: string;
    cacheControl?: string;
  }): Promise<void> {}

  async deleteObject(_objectKey: string): Promise<void> {}

  async deletePrefix(_prefix: string): Promise<number> {
    return 0;
  }
}
