/**
 * Synced LRC Lyrics Parser, Formatter & Binary-Search Line Resolver
 * Used across Backend Audio AI, Web Player, and mirrored in Swift for Native iOS.
 */
export interface LyricLine {
  timeMs: number;
  text: string;
}

export interface ParsedLrcDocument {
  metadata: Record<string, string>;
  offsetMs: number;
  lines: LyricLine[];
}

const TIMESTAMP_GLOBAL_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const META_TAG_REGEX = /^\[([a-zA-Z]+):([^\]]*)\]$/;

export function parseLrc(rawLrc: string): ParsedLrcDocument {
  const metadata: Record<string, string> = {};
  let offsetMs = 0;
  const lines: LyricLine[] = [];

  for (const rawLine of rawLrc.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const timestamps = [...line.matchAll(TIMESTAMP_GLOBAL_REGEX)];
    if (timestamps.length === 0) {
      const metaMatch = META_TAG_REGEX.exec(line);
      if (metaMatch?.[1]) {
        const key = metaMatch[1].toLowerCase();
        const value = (metaMatch[2] ?? '').trim();
        metadata[key] = value;
        if (key === 'offset') {
          const parsedOffset = Number.parseInt(value, 10);
          if (!Number.isNaN(parsedOffset)) {
            offsetMs = parsedOffset;
          }
        }
      }
      continue;
    }

    const text = line.replace(TIMESTAMP_GLOBAL_REGEX, '').trim();
    for (const match of timestamps) {
      const minutes = Number.parseInt(match[1] ?? '0', 10);
      const seconds = Number.parseInt(match[2] ?? '0', 10);
      const fractionRaw = match[3] ?? '0';
      const fractionMs =
        fractionRaw.length === 1
          ? Number.parseInt(fractionRaw, 10) * 100
          : fractionRaw.length === 2
            ? Number.parseInt(fractionRaw, 10) * 10
            : Number.parseInt(fractionRaw.slice(0, 3), 10);

      const totalMs = Math.max(0, minutes * 60_000 + seconds * 1_000 + fractionMs - offsetMs);
      lines.push({ timeMs: totalMs, text });
    }
  }

  lines.sort((a, b) => a.timeMs - b.timeMs);
  return { metadata, offsetMs, lines };
}

export function formatLrcTimestamp(timeMs: number): string {
  const clamped = Math.max(0, Math.round(timeMs));
  const minutes = Math.floor(clamped / 60_000);
  const seconds = Math.floor((clamped % 60_000) / 1_000);
  const centiseconds = Math.floor((clamped % 1_000) / 10);
  return `[${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centiseconds).padStart(2, '0')}]`;
}

export function formatLrc(lines: LyricLine[], metadata: Record<string, string> = {}): string {
  const metaLines = Object.entries(metadata).map(([key, val]) => `[${key}:${val}]`);
  const bodyLines = [...lines]
    .sort((a, b) => a.timeMs - b.timeMs)
    .map((line) => `${formatLrcTimestamp(line.timeMs)} ${line.text}`.trimEnd());
  return [...metaLines, ...bodyLines].join('\n');
}

/**
 * Binary-search lookup for active lyric line at `positionMs` (O(log n)).
 */
export function findActiveLyricIndex(lines: readonly LyricLine[], positionMs: number): number {
  if (lines.length === 0) return -1;
  const first = lines[0];
  if (!first || positionMs < first.timeMs) return -1;

  let low = 0;
  let high = lines.length - 1;
  let answer = 0;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    const candidate = lines[mid];
    if (candidate && candidate.timeMs <= positionMs) {
      answer = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return answer;
}
