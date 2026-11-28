import { normalizeSearchText } from '@music/audio-core';
import type { AiDiscoveryCandidateJson } from '@music/db';
import { type CommandRunner, SystemCommandRunner } from './types.js';

const JUNK_PATTERNS = [
  /\breaction\b/i,
  /\b1\s*(hour|hr|giờ)\b/i,
  /\bloop\b/i,
  /\bkaraoke\b/i,
  /\b#?shorts\b/i,
  /\bsped\s*up\b/i,
  /\bslowed\b/i,
  /\bnightcore\b/i,
  /\b8d\s*audio\b/i,
  /\btiktok\b/i,
  /\bchipmunk\b/i,
  /\btutorial\b/i,
  /\bguitar\s*lesson\b/i,
];

interface RawYtDlpEntry {
  id?: string;
  url?: string;
  webpage_url?: string;
  title?: string;
  channel?: string;
  uploader?: string;
  duration?: number | null;
  view_count?: number | null;
  thumbnails?: Array<{ url?: string }>;
  thumbnail?: string;
}

export function scoreDiscoveryCandidate(
  entry: {
    title: string;
    channel: string;
    durationSec: number | null;
    viewCount: number | null;
  },
  targetArtist: string,
  targetTitle: string,
): number {
  const titleLower = entry.title.toLowerCase();
  for (const junk of JUNK_PATTERNS) {
    if (junk.test(titleLower)) return -100;
  }
  if (entry.durationSec !== null && (entry.durationSec < 60 || entry.durationSec > 900)) {
    return -50;
  }

  let score = 50;
  const normEntryTitle = normalizeSearchText(entry.title);
  const normTargetTitle = normalizeSearchText(targetTitle);
  const normTargetArtist = normalizeSearchText(targetArtist);
  const normChannel = normalizeSearchText(entry.channel);

  if (normTargetTitle && normEntryTitle.includes(normTargetTitle)) score += 25;
  if (
    normTargetArtist &&
    (normEntryTitle.includes(normTargetArtist) || normChannel.includes(normTargetArtist))
  ) {
    score += 20;
  }
  if (/(\btopic\b|\bvevo\b|\bofficial\b)/i.test(entry.channel)) score += 18;
  if (/(official\s*audio|official\s*mv|official\s*music\s*video)/i.test(entry.title)) score += 12;
  if (/\bcover\b/i.test(entry.title) && !/\bcover\b/i.test(targetTitle)) score -= 25;
  if (/\blive\b/i.test(entry.title) && !/\blive\b/i.test(targetTitle)) score -= 5;

  if (entry.durationSec !== null && entry.durationSec >= 120 && entry.durationSec <= 420) {
    score += 8;
  }
  if (entry.viewCount && entry.viewCount > 10_000) {
    score += Math.min(12, Math.round(Math.log10(entry.viewCount) * 2));
  }

  return Math.max(0, Math.min(100, score));
}

export interface DiscoverySearchService {
  searchCandidates(params: {
    artist: string;
    title: string;
    platform: 'youtube' | 'soundcloud';
  }): Promise<AiDiscoveryCandidateJson[]>;
}

/**
 * Lightweight metadata-only auto-search using `yt-dlp --flat-playlist --dump-json`
 * (never downloads media until the user approves an item).
 */
export class YtDlpDiscoverySearchService implements DiscoverySearchService {
  constructor(private readonly runner: CommandRunner = new SystemCommandRunner()) {}

  async searchCandidates(params: {
    artist: string;
    title: string;
    platform: 'youtube' | 'soundcloud';
  }): Promise<AiDiscoveryCandidateJson[]> {
    const query =
      params.platform === 'soundcloud'
        ? `scsearch5:${params.artist} ${params.title}`
        : `ytsearch5:${params.artist} - ${params.title} official audio`;

    const res = await this.runner.exec(
      'yt-dlp',
      ['--flat-playlist', '--dump-json', '--no-warnings', '--no-playlist', query],
      { timeoutMs: 14_000 },
    );

    if (res.code !== 0 || !res.stdout.trim()) {
      return [];
    }

    const candidates: AiDiscoveryCandidateJson[] = [];
    for (const line of res.stdout.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) continue;
      try {
        const entry = JSON.parse(trimmed) as RawYtDlpEntry;
        const entryTitle = entry.title?.trim();
        if (!entryTitle) continue;

        let url = entry.webpage_url ?? entry.url ?? '';
        if (url && !url.startsWith('http') && entry.id && params.platform === 'youtube') {
          url = `https://www.youtube.com/watch?v=${entry.id}`;
        }
        if (!url.startsWith('http')) continue;

        const channel = entry.channel?.trim() || entry.uploader?.trim() || params.artist;
        const durationSec =
          typeof entry.duration === 'number' && Number.isFinite(entry.duration)
            ? Math.round(entry.duration)
            : null;
        const viewCount =
          typeof entry.view_count === 'number' && Number.isFinite(entry.view_count)
            ? Math.round(entry.view_count)
            : null;

        const score = scoreDiscoveryCandidate(
          { title: entryTitle, channel, durationSec, viewCount },
          params.artist,
          params.title,
        );
        if (score < 0) continue;

        const thumb =
          entry.thumbnail ??
          entry.thumbnails?.[entry.thumbnails.length - 1]?.url ??
          (entry.id && params.platform === 'youtube'
            ? `https://i.ytimg.com/vi/${entry.id}/hqdefault.jpg`
            : null);

        candidates.push({
          platform: params.platform,
          title: entryTitle,
          channel,
          url,
          durationSec,
          thumbnailUrl: thumb ?? null,
          viewCount,
          score,
        });
      } catch {
        // Skip unparseable JSONL line
      }
    }

    return candidates.sort((a, b) => b.score - a.score).slice(0, 3);
  }
}
