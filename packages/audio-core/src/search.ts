/**
 * Accent-insensitive search normalizer (optimized for Vietnamese & Latin scripts)
 * and external provider URL canonicalization.
 */
export function normalizeSearchText(input: string): string {
  if (!input) return '';
  return input
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export type ExternalProvider = 'youtube' | 'youtube_music' | 'soundcloud' | 'bandcamp' | 'external';

export interface NormalizedExternalSource {
  provider: ExternalProvider;
  canonicalRef: string;
  normalizedUrl: string;
  externalId: string | null;
}

export function normalizeExternalSourceUrl(rawUrl: string): NormalizedExternalSource {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      provider: 'external',
      canonicalRef: `external:${trimmed}`,
      normalizedUrl: trimmed,
      externalId: null,
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

  // YouTube & YouTube Music
  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtu.be'
  ) {
    let videoId: string | null = null;
    if (host === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0] ?? null;
    } else if (parsed.pathname.startsWith('/shorts/')) {
      videoId = parsed.pathname.split('/')[2] ?? null;
    } else {
      videoId = parsed.searchParams.get('v');
    }

    const provider: ExternalProvider = host === 'music.youtube.com' ? 'youtube_music' : 'youtube';
    if (videoId) {
      return {
        provider,
        canonicalRef: `youtube:${videoId}`,
        normalizedUrl: `https://www.youtube.com/watch?v=${videoId}`,
        externalId: videoId,
      };
    }
  }

  // SoundCloud
  if (host === 'soundcloud.com' || host === 'm.soundcloud.com' || host === 'on.soundcloud.com') {
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return {
      provider: 'soundcloud',
      canonicalRef: `soundcloud:${cleanPath.toLowerCase()}`,
      normalizedUrl: `https://soundcloud.com${cleanPath}`,
      externalId: cleanPath.slice(1) || null,
    };
  }

  // Bandcamp
  if (host.endsWith('.bandcamp.com') || host === 'bandcamp.com') {
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return {
      provider: 'bandcamp',
      canonicalRef: `bandcamp:${host}${cleanPath.toLowerCase()}`,
      normalizedUrl: `https://${host}${cleanPath}`,
      externalId: `${host}${cleanPath}`,
    };
  }

  parsed.hash = '';
  const cleanUrl = parsed.toString();
  return {
    provider: 'external',
    canonicalRef: `external:${cleanUrl}`,
    normalizedUrl: cleanUrl,
    externalId: null,
  };
}
