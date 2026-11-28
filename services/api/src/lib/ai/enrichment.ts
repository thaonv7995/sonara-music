import type { StoragePresigner } from '../s3.js';

export interface CleanedTitleResult {
  cleanedTitle: string;
  extractedArtist: string | null;
  wasNoisy: boolean;
}

const NOISE_BRACKET_RE =
  /(\(|\[|\{)[^()[\]{}]*(official|music\s*video|mv|lyric|lyrics|audio|4k|hd|uhd|hq|visualizer|full\s*hd|m\/v|prod\.|feat\.?|ft\.?|remaster|live\s*session)[^()[\]{}]*(\)|\]|\})/gi;

const NOISE_SUFFIX_RE =
  /\s*(\||\/\/|—)\s*(official\s*(music\s*video|mv|audio|video)|lyrics?\s*video|m\/v|4k|hd).*$/i;

const ARTIST_JUNK_RE =
  /(remix|tiktok|viral|lyrics?|official|m\/v|\bmv\b|mashup|version|cover|karaoke|beat\b|playlist|lofi|lo-fi|\bhour\b|\b1h\b|\bmix\b|video|audio|full\s*hd|\b4k\b|nhạc\s|nhac\s|bản\s|ban\s|sped\s*up|speed\s*up|slowed|nightcore|instrumental|visualizer|studio\s*test|hi-res|alac|cmaf|flac|soundtrack|\bost\b)/i;

export function isPlausibleArtistName(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (trimmed.length < 2 || trimmed.length > 36) return false;
  if (trimmed.split(/\s+/).length > 6) return false;
  if (/[()[\]{}|]/.test(trimmed)) return false;
  if (ARTIST_JUNK_RE.test(trimmed)) return false;
  return true;
}

export function cleanNoisyTrackTitle(rawTitle: string): CleanedTitleResult {
  const original = rawTitle.trim();
  let working = original
    .replace(NOISE_BRACKET_RE, ' ')
    .replace(NOISE_SUFFIX_RE, '')
    .replace(/\b(official\s+mv|official\s+music\s+video|official\s+audio|m\/v|4k\s*uhd)\b/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—|]+|[\s\-–—|]+$/g, '')
    .trim();

  if (!working) working = original;

  let extractedArtist: string | null = null;
  const dashSplit = working.split(/\s+[-–—]\s+/);
  if (dashSplit.length === 2) {
    const left = dashSplit[0]?.trim() ?? '';
    const right = dashSplit[1]?.trim() ?? '';
    const leftPlausible = isPlausibleArtistName(left);
    const rightPlausible = isPlausibleArtistName(right);
    if (leftPlausible && right.length >= 2) {
      extractedArtist = left;
      working = right;
    } else if (!leftPlausible && rightPlausible && left.length >= 2) {
      // Vietnamese YouTube videos often use "Song Title (Remix...) - Artist Name"
      extractedArtist = right;
      working = left;
    }
  }

  const wasNoisy =
    working.toLowerCase() !== original.toLowerCase() &&
    (original.length - working.length >= 4 || extractedArtist !== null);

  return {
    cleanedTitle: working || original,
    extractedArtist,
    wasNoisy,
  };
}

export interface ItunesLookupMatch {
  title: string;
  artistName: string;
  albumName: string | null;
  releaseYear: number | null;
  genre: string | null;
  artworkUrl600: string | null;
}

export async function fetchItunesMetadata(
  title: string,
  artist?: string | null,
  fetchFn: typeof fetch = fetch,
): Promise<ItunesLookupMatch | null> {
  const term = [artist, title].filter(Boolean).join(' ').trim();
  if (!term) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=5`;
    const res = await fetchFn(url, { signal: controller.signal });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      results?: Array<{
        trackName?: string;
        artistName?: string;
        collectionName?: string;
        releaseDate?: string;
        primaryGenreName?: string;
        artworkUrl100?: string;
      }>;
    };
    const first = json.results?.[0];
    if (!first?.trackName || !first.artistName) return null;

    const yearMatch = first.releaseDate?.match(/^(\d{4})/);
    const releaseYear = yearMatch ? Number.parseInt(yearMatch[1]!, 10) : null;
    const artworkUrl600 = first.artworkUrl100
      ? first.artworkUrl100.replace(/100x100bb/i, '600x600bb')
      : null;

    return {
      title: first.trackName,
      artistName: first.artistName,
      albumName: first.collectionName ?? null,
      releaseYear,
      genre: first.primaryGenreName ?? null,
      artworkUrl600,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function downloadArtworkToS3(params: {
  artworkUrl: string;
  trackId: number;
  storage: StoragePresigner;
  fetchFn?: typeof fetch;
}): Promise<string | null> {
  const fetchFn = params.fetchFn ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7_000);
  try {
    const res = await fetchFn(params.artworkUrl, { signal: controller.signal });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    const arrBuf = await res.arrayBuffer();
    if (arrBuf.byteLength < 512 || arrBuf.byteLength > 5 * 1024 * 1024) return null;
    const ext = contentType.includes('png') ? 'png' : 'jpg';
    const objectKey = `artwork/${params.trackId}/cover.${ext}`;
    await params.storage.putObject({
      objectKey,
      body: Buffer.from(arrBuf),
      contentType,
    });
    return objectKey;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface LrclibMatch {
  syncedLyrics: string | null;
  plainLyrics: string | null;
}

export async function fetchLrclibLyrics(
  title: string,
  artist?: string | null,
  fetchFn: typeof fetch = fetch,
): Promise<LrclibMatch | null> {
  const q = [artist, title].filter(Boolean).join(' ').trim();
  if (!q) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
  try {
    const url = `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`;
    const res = await fetchFn(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'SonaraMusic/2.0 (self-hosted)' },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      syncedLyrics?: string | null;
      plainLyrics?: string | null;
    }>;
    const withSynced = rows.find((r) => r.syncedLyrics && r.syncedLyrics.trim().length > 20);
    const best = withSynced ?? rows.find((r) => r.plainLyrics && r.plainLyrics.trim().length > 20);
    if (!best) return null;
    return {
      syncedLyrics: best.syncedLyrics?.trim() || null,
      plainLyrics: best.plainLyrics?.trim() || null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
