import { randomUUID } from 'crypto';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { requireAuth, optionalAuth } from '../middleware/auth.js';
import { uploadLimiter } from '../middleware/rateLimit.js';
import { enqueueIngestionJob, findActiveJobForTrack, listRecentJobs } from '../services/ingestionService.js';
import { getObject, putObject, removeObject, removePrefix } from '../utils/storage.js';
import {
  validateQuery,
  validateBody,
  validateNumericParam,
  listTracksQuerySchema,
  updateTrackMetadataSchema,
  ingestEmbedSchema
} from '../utils/validation.js';
import {
  createTrackShell,
  getTrackById,
  listTracks,
  setTrackHlsKey,
  setTrackMasterKey,
  deleteTrack,
  updateTrackMetadata,
  findTrackBySource,
  findTrackByYoutubeVideoId,
  resetTrackForIngestion
} from '../services/trackService.js';
import { formatSuccessResponse } from '../utils/errors.js';
import type { TrackDetail, TrackSourceType } from '../services/trackService.js';
import { buildSourceRef } from '../utils/sourceRef.js';
import type { SourceRefInfo } from '../utils/sourceRef.js';
import { logger } from '../utils/logger.js';

// Allowed audio MIME types for uploads
const ALLOWED_AUDIO_MIMES = [
  'audio/mpeg',        // .mp3
  'audio/mp4',         // .m4a
  'audio/x-m4a',       // .m4a (alternative)
  'audio/aac',         // .aac
  'audio/flac',        // .flac
  'audio/x-flac',      // .flac (alternative)
  'audio/wav',         // .wav
  'audio/x-wav',       // .wav (alternative)
  'audio/wave',        // .wav (alternative)
  'audio/ogg',         // .ogg
  'audio/opus',        // .opus
  'audio/webm',        // .webm
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024 * 200 }, // 200MB limit
  fileFilter: (_req: any, file: any, cb: any) => {
    if (ALLOWED_AUDIO_MIMES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      const error = new Error(`Invalid file type: ${file.mimetype}. Only audio files are allowed.`) as Error & { status?: number };
      error.status = 400;
      cb(error);
    }
  }
});

const SOURCE_TYPES: TrackSourceType[] = ['upload', 'rss', 'catalog', 'embed'];

const findTrackBySourceFlexible = async (sourceType: TrackSourceType, refInfo: SourceRefInfo) => {
  const checked = new Set<string>();
  for (const candidate of refInfo.candidates) {
    if (checked.has(candidate)) continue;
    checked.add(candidate);
    const track = await findTrackBySource(sourceType, candidate);
    if (track) return track;
  }
  if (sourceType === 'embed') {
    if (refInfo.videoId) {
      const track = await findTrackByYoutubeVideoId(refInfo.videoId);
      if (track) return track;
    }
  }
  return null;
};

const ensureNormalizedSourceRef = async (track: TrackDetail, desiredRef: string) => {
  if (!desiredRef || track.sourceRef === desiredRef) return track;
  const updated = await updateTrackMetadata(track.id, { sourceRef: desiredRef }).catch(() => null);
  return updated ?? track;
};

const ensureTrackExists = async (trackId: number) => {
  const track = await getTrackById(trackId);
  if (!track) {
    const error = new Error('Track not found');
    // @ts-expect-error attach status for express handler
    error.status = 404;
    throw error;
  }
  return track;
};

const ensureTrackOwnership = async (trackId: number, userId: number) => {
  const track = await ensureTrackExists(trackId);
  if (track.userId && track.userId !== userId) {
    const error = new Error('Forbidden: You do not own this track');
    // @ts-expect-error attach status for express handler
    error.status = 403;
    throw error;
  }
  return track;
};

const buildMasterKey = (trackId: number, originalName: string) => {
  const ext = path.extname(originalName) || '.bin';
  const safeExt = ext.replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
  return `audio/master/${trackId}/${randomUUID()}${safeExt}`;
};


const determineContentType = (key: string) => {
  const ext = path.posix.extname(key).toLowerCase();
  switch (ext) {
    case '.m3u8':
      return 'application/vnd.apple.mpegurl';
    case '.mp3':
      return 'audio/mpeg';
    case '.aac':
      return 'audio/aac';
    case '.ts':
      return 'video/mp2t';
    case '.mp4':
      return 'video/mp4';
    default:
      return 'application/octet-stream';
  }
};

export const tracksRouter = Router();

tracksRouter.get('/tracks', optionalAuth, validateQuery(listTracksQuerySchema), async (req, res, next) => {
  try {
    const { query, genre, artist, year, minBPM, maxBPM, keySignature, minEnergy, maxEnergy, sortBy, sortOrder, page, limit, userId } = req.query as any;

    const response = await listTracks({
      query: query,
      genreId: genre,
      artistId: artist,
      year: year,
      minBPM: minBPM,
      maxBPM: maxBPM,
      keySignature: keySignature,
      minEnergy: minEnergy,
      maxEnergy: maxEnergy,
      userId: userId !== undefined ? Number(userId) : undefined,
      limit: limit,
      page: page,
      sortBy: sortBy,
      sortOrder: sortOrder
    });
    res.json(formatSuccessResponse(response));
  } catch (error) {
    next(error);
  }
});

tracksRouter.get('/tracks/:id', validateNumericParam('id'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const track = await getTrackById(id);
    if (!track) return res.status(404).json({ message: 'Not found' });
    res.json(formatSuccessResponse(track));
  } catch (error) {
    next(error);
  }
});

tracksRouter.get('/tracks/source', async (req, res, next) => {
  try {
    const ref = typeof req.query.ref === 'string' ? req.query.ref : undefined;
    const typeParam = typeof req.query.type === 'string' ? req.query.type : 'embed';

    if (!ref) {
      return res.status(400).json({ message: 'ref is required' });
    }

    const sourceType = SOURCE_TYPES.find((candidate) => candidate === typeParam) ?? null;
    if (!sourceType) {
      return res.status(400).json({ message: 'type is invalid' });
    }

    const refInfo = buildSourceRef(sourceType, ref);
    let track = await findTrackBySourceFlexible(sourceType, refInfo);
    if (!track) return res.status(404).json({ message: 'Not found' });
    track = await ensureNormalizedSourceRef(track, refInfo.sourceRef);
    res.json(formatSuccessResponse({ ...track, provider: refInfo.provider }));
  } catch (error) {
    next(error);
  }
});

tracksRouter.post('/tracks', requireAuth, async (req, res, next) => {
  try {
    const { title, sourceType, sourceRef, albumId, primaryArtistId, releaseYear, durationSec, artistRoles, genreIds } = req.body;
    if (!title || !sourceType) {
      return res.status(400).json({ message: 'title and sourceType are required' });
    }
    // @ts-expect-error req.user added by auth middleware
    const userId = req.user?.id as number;
    const trackId = await createTrackShell({
      title,
      sourceType,
      sourceRef: sourceRef ?? null,
      albumId: albumId ? Number(albumId) : undefined,
      primaryArtistId: primaryArtistId ? Number(primaryArtistId) : undefined,
      releaseYear: releaseYear ? Number(releaseYear) : undefined,
      durationSec: durationSec ? Number(durationSec) : undefined,
      artistRoles: Array.isArray(artistRoles) ? artistRoles : undefined,
      genreIds: Array.isArray(genreIds) ? genreIds.map((g: unknown) => Number(g)) : undefined,
      userId
    });
    res.status(201).json(formatSuccessResponse({ id: trackId }));
  } catch (error) {
    next(error);
  }
});

tracksRouter.post('/tracks/:id/metadata', requireAuth, validateNumericParam('id'), validateBody(updateTrackMetadataSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    // @ts-expect-error req.user added by auth middleware
    const userId = req.user?.id as number;
    await ensureTrackOwnership(id, userId);

    const metadataPayload: Parameters<typeof updateTrackMetadata>[1] = {
      title: typeof req.body.title === 'string' ? req.body.title : undefined,
      albumId: req.body.albumId !== undefined ? Number(req.body.albumId) : undefined,
      primaryArtistId: req.body.primaryArtistId !== undefined ? Number(req.body.primaryArtistId) : undefined,
      releaseYear: req.body.releaseYear !== undefined ? Number(req.body.releaseYear) : undefined,
      durationSec: req.body.durationSec !== undefined ? Number(req.body.durationSec) : undefined,
      bitrateDefault: req.body.bitrateDefault !== undefined ? Number(req.body.bitrateDefault) : undefined,
      sourceRef: req.body.sourceRef !== undefined ? req.body.sourceRef : undefined,
      status: req.body.status
    };

    if (Array.isArray(req.body.artistRoles)) {
      metadataPayload.artistRoles = req.body.artistRoles;
    }
    if (Array.isArray(req.body.genreIds)) {
      metadataPayload.genreIds = req.body.genreIds.map((g: unknown) => Number(g));
    }

    const updated = await updateTrackMetadata(id, metadataPayload);
    if (!updated) return res.status(404).json({ message: 'Not found' });
    res.json(formatSuccessResponse(updated));
  } catch (error) {
    next(error);
  }
});

tracksRouter.delete('/tracks/:id', requireAuth, validateNumericParam('id'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    // @ts-expect-error req.user added by auth middleware
    const userId = req.user?.id as number;
    const track = await ensureTrackOwnership(id, userId);
    if (track.masterKey) {
      await removeObject(track.masterKey).catch((error) => {
        logger.warn({ error, trackId: id }, 'failed to remove master object');
      });
    }
    if (track.hlsMasterKey) {
      const prefix = path.posix.dirname(track.hlsMasterKey);
      await removePrefix(prefix).catch((error) => {
        logger.warn({ error, trackId: id }, 'failed to remove hls objects');
      });
    }
    await deleteTrack(id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

tracksRouter.post('/tracks/:id/upload', requireAuth, validateNumericParam('id'), uploadLimiter, upload.single('file'), async (req, res, next) => {
  try {
    const trackId = Number(req.params.id);
    // @ts-expect-error req.user added by auth middleware
    const userId = req.user?.id as number;
    await ensureTrackOwnership(trackId, userId);
    if (!req.file) return res.status(400).json({ message: 'file is required' });

    const masterKey = buildMasterKey(trackId, req.file.originalname);
    await putObject(masterKey, req.file.buffer, req.file.size, { 'Content-Type': req.file.mimetype });
    await setTrackMasterKey(trackId, masterKey);
    const jobId = await enqueueIngestionJob('upload', { trackId, masterKey });
    res.status(202).json(formatSuccessResponse({ trackId, jobId, masterKey }));
  } catch (error) {
    next(error);
  }
});

tracksRouter.post('/ingest/upload', requireAuth, uploadLimiter, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'file is required' });
    const title = typeof req.body?.title === 'string' ? req.body.title : req.file.originalname;
    // @ts-expect-error req.user added by auth middleware
    const userId = req.user?.id as number;
    const trackId = await createTrackShell({ title, sourceType: 'upload', sourceRef: null, userId });
    const masterKey = buildMasterKey(trackId, req.file.originalname);
    await putObject(masterKey, req.file.buffer, req.file.size, { 'Content-Type': req.file.mimetype });
    await setTrackMasterKey(trackId, masterKey);
    const jobId = await enqueueIngestionJob('upload', { trackId, masterKey });
    res.status(201).json(formatSuccessResponse({ trackId, jobId, masterKey }));
  } catch (error) {
    next(error);
  }
});

tracksRouter.post('/ingest/link', requireAuth, validateBody(ingestEmbedSchema), async (req, res, next) => {
  try {
    const { url, note, license } = req.body;
    if (!url) return res.status(400).json({ message: 'url is required' });
    // @ts-expect-error req.user added by auth middleware
    const userId = req.user?.id as number;
    const requestProviderRaw = typeof req.body.provider === 'string' ? String(req.body.provider).toLowerCase() : undefined;
    const requestProvider =
      requestProviderRaw === 'youtube' || requestProviderRaw === 'soundcloud' ? requestProviderRaw : undefined;
    const refInfo = buildSourceRef('embed', url);
    const provider = refInfo.provider ?? requestProvider ?? undefined;
    let existingTrack = await findTrackBySourceFlexible('embed', refInfo);
    if (existingTrack) {
      existingTrack = await ensureNormalizedSourceRef(existingTrack, refInfo.sourceRef);
      const activeJob = await findActiveJobForTrack(existingTrack.id);
      if (activeJob) {
        return res.status(200).json(formatSuccessResponse({
          trackId: existingTrack.id,
          jobId: activeJob.id,
          status: 'already_queued',
          sourceRef: existingTrack.sourceRef,
          provider
        }));
      }
      await resetTrackForIngestion(existingTrack.id);
      const jobId = await enqueueIngestionJob('embed_only', {
        trackId: existingTrack.id,
        url,
        sourceRef: refInfo.sourceRef,
        note,
        license,
        provider
      });
      return res.status(202).json(formatSuccessResponse({
        trackId: existingTrack.id,
        jobId,
        status: 'requeued',
        sourceRef: refInfo.sourceRef,
        provider
      }));
    }

    const trackId = await createTrackShell({
      title: typeof req.body?.title === 'string' ? req.body.title : url,
      sourceType: 'embed',
      sourceRef: refInfo.sourceRef,
      userId
    });
    const jobId = await enqueueIngestionJob('embed_only', {
      trackId,
      url,
      sourceRef: refInfo.sourceRef,
      note,
      license,
      provider
    });
    res.status(201).json(formatSuccessResponse({
      trackId,
      jobId,
      status: 'queued',
      sourceRef: refInfo.sourceRef,
      provider
    }));
  } catch (error) {
    next(error);
  }
});

tracksRouter.get('/ingest/jobs', async (req, res, next) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 5;
    const offset = req.query.offset ? Number(req.query.offset) : 0;
    const safeLimit = Math.min(Math.max(limit, 1), 50);
    const safeOffset = Math.max(offset, 0);
    const jobs = await listRecentJobs(safeLimit, safeOffset);
    res.json(formatSuccessResponse({ items: jobs }));
  } catch (error) {
    next(error);
  }
});

tracksRouter.get('/tracks/:id/stream', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const track = await getTrackById(id);
    if (!track) return res.status(404).json({ message: 'Not found' });
    if (!track.playback) return res.json(formatSuccessResponse({ status: track.status }));
    res.json(formatSuccessResponse(track.playback));
  } catch (error) {
    next(error);
  }
});


tracksRouter.get('/tracks/:id/hls/:objectPath(*)?', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const track = await getTrackById(id);
    if (!track || track.status !== 'ready' || !track.hlsMasterKey) {
      return res.status(404).json({ message: 'Not found' });
    }

    const baseKey = track.hlsMasterKey;
    const baseDir = path.posix.dirname(baseKey);
    const manifestName = path.posix.basename(baseKey);
    const { objectPath } = req.params as { objectPath?: string };
    const requested = objectPath ?? manifestName;

    const normalizedKey = requested === manifestName
      ? baseKey
      : path.posix.normalize(path.posix.join(baseDir, requested));
    const safeBaseDir = baseDir.endsWith('/') ? baseDir : `${baseDir}/`;

    if (normalizedKey !== baseKey && !normalizedKey.startsWith(safeBaseDir)) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const stream = await getObject(normalizedKey).catch((err: any) => {
      if (err?.code === 'NoSuchKey' || err?.code === 'NotFound') {
        return null;
      }
      throw err;
    });

    if (!stream) {
      return res.status(404).json({ message: 'Not found' });
    }

    res.setHeader('Content-Type', determineContentType(normalizedKey));
    res.setHeader('Cache-Control', 'public, max-age=30');

    stream.on('error', next);
    stream.pipe(res);
  } catch (error: any) {
    if (error?.code === 'NoSuchKey' || error?.code === 'NotFound') {
      return res.status(404).json({ message: 'Not found' });
    }
    next(error);
  }
});
tracksRouter.post('/tracks/:id/hls', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { hlsMasterKey, durationSec } = req.body;
    if (!hlsMasterKey) return res.status(400).json({ message: 'hlsMasterKey is required' });
    await setTrackHlsKey(id, hlsMasterKey, durationSec ? Number(durationSec) : null);
    const track = await getTrackById(id);
    res.json(formatSuccessResponse(track));
  } catch (error) {
    next(error);
  }
});
