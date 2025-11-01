import type { TrackSourceType } from '../services/trackService.js';

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be'
]);

const YOUTUBE_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;
const SOUNDCLOUD_HOSTS = new Set([
  'soundcloud.com',
  'www.soundcloud.com',
  'm.soundcloud.com',
  'soundcloud.app.goo.gl'
]);
const SOUNDCLOUD_SHORT_HOSTS = new Set(['snd.sc']);

export interface SourceRefInfo {
  sourceRef: string;
  provider?: 'youtube' | 'soundcloud';
  candidates: string[];
  videoId?: string;
  soundcloudPath?: string;
}

export function buildSourceRef(type: TrackSourceType, reference: string): SourceRefInfo {
  const trimmed = reference.trim();
  const candidates = new Set<string>([trimmed]);

  if (type === 'embed') {
    const info = buildYoutubeRef(trimmed);
    if (info) {
      for (const candidate of info.candidates) candidates.add(candidate);
      return {
        sourceRef: info.normalized,
        provider: 'youtube',
        candidates: Array.from(candidates),
        videoId: info.videoId
      };
    }

    const scInfo = buildSoundCloudRef(trimmed);
    if (scInfo) {
      for (const candidate of scInfo.candidates) candidates.add(candidate);
      return {
        sourceRef: scInfo.normalized,
        provider: 'soundcloud',
        candidates: Array.from(candidates),
        soundcloudPath: scInfo.soundcloudPath
      };
    }
  }

  return {
    sourceRef: trimmed,
    candidates: Array.from(candidates)
  };
}

export function extractYoutubeId(input: string): string | null {
  const value = input.trim();
  if (!value) return null;

  if (value.startsWith('yt:')) {
    const id = value.slice(3);
    return YOUTUBE_ID_PATTERN.test(id) ? id : null;
  }

  if (YOUTUBE_ID_PATTERN.test(value)) {
    return value;
  }

  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, '');
    if (!YOUTUBE_HOSTS.has(host)) return null;

    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id && YOUTUBE_ID_PATTERN.test(id) ? id : null;
    }

    const pathSegments = url.pathname.split('/').filter(Boolean);
    if (pathSegments.length > 0) {
      if (pathSegments[0] === 'watch') {
        const id = url.searchParams.get('v');
        if (id && YOUTUBE_ID_PATTERN.test(id)) return id;
      }

      if (pathSegments[0] === 'shorts' || pathSegments[0] === 'embed' || pathSegments[0] === 'live') {
        const id = pathSegments[1];
        if (id && YOUTUBE_ID_PATTERN.test(id)) return id;
      }
    }

    const altId = url.searchParams.get('v');
    if (altId && YOUTUBE_ID_PATTERN.test(altId)) return altId;

    return null;
  } catch {
    const regexMatch = value.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
    if (regexMatch?.[1]) return regexMatch[1];
    const shortsMatch = value.match(/shorts\/([a-zA-Z0-9_-]{11})/);
    if (shortsMatch?.[1]) return shortsMatch[1];
    const embedMatch = value.match(/embed\/([a-zA-Z0-9_-]{11})/);
    if (embedMatch?.[1]) return embedMatch[1];
  }

  return null;
}

function buildYoutubeRef(input: string):
  | { normalized: string; videoId: string; candidates: string[] }
  | null {
  const videoId = extractYoutubeId(input);
  if (!videoId) return null;
  const candidates = new Set<string>([
    `yt:${videoId}`,
    videoId,
    `https://www.youtube.com/watch?v=${videoId}`,
    `https://youtube.com/watch?v=${videoId}`,
    `https://m.youtube.com/watch?v=${videoId}`,
    `https://music.youtube.com/watch?v=${videoId}`,
    `https://youtu.be/${videoId}`,
    `https://www.youtube.com/embed/${videoId}`,
    `https://www.youtube.com/shorts/${videoId}`
  ]);
  return {
    normalized: `yt:${videoId}`,
    videoId,
    candidates: Array.from(candidates)
  };
}

function buildSoundCloudRef(input: string):
  | { normalized: string; soundcloudPath: string; candidates: string[] }
  | null {
  const value = input.trim();
  if (!value) return null;

  let url: URL | null = null;
  try {
    url = new URL(value.includes('://') ? value : `https://${value}`);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (!(SOUNDCLOUD_HOSTS.has(host) || SOUNDCLOUD_SHORT_HOSTS.has(host))) {
    return null;
  }

  if (SOUNDCLOUD_SHORT_HOSTS.has(host)) {
    // Short links require network expansion; fall back to raw URL.
    return {
      normalized: value,
      soundcloudPath: value,
      candidates: [value]
    };
  }

  const path = url.pathname.split('/').filter(Boolean).join('/');
  if (!path) {
    return {
      normalized: value,
      soundcloudPath: value,
      candidates: [value]
    };
  }

  const normalizedPath = decodeURIComponent(path);
  const canonical = `sc:${normalizedPath}`;
  const baseCandidates = [
    canonical,
    normalizedPath,
    `https://soundcloud.com/${normalizedPath}`,
    `http://soundcloud.com/${normalizedPath}`,
    `https://www.soundcloud.com/${normalizedPath}`
  ];

  return {
    normalized: canonical,
    soundcloudPath: normalizedPath,
    candidates: Array.from(new Set(baseCandidates))
  };
}
