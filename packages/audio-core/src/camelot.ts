/**
 * Camelot Harmonic Mixing Wheel & DJ Transition Compatibility Scorer.
 */
export type CamelotCode = `${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12}${'A' | 'B'}`;

const KEY_TO_CAMELOT: Record<string, CamelotCode> = {
  // Minor keys (A)
  'ab minor': '1A',
  'g# minor': '1A',
  abm: '1A',
  'g#m': '1A',
  'eb minor': '2A',
  'd# minor': '2A',
  ebm: '2A',
  'd#m': '2A',
  'bb minor': '3A',
  'a# minor': '3A',
  bbm: '3A',
  'a#m': '3A',
  'f minor': '4A',
  fm: '4A',
  'c minor': '5A',
  cm: '5A',
  'g minor': '6A',
  gm: '6A',
  'd minor': '7A',
  dm: '7A',
  'a minor': '8A',
  am: '8A',
  'e minor': '9A',
  em: '9A',
  'b minor': '10A',
  bm: '10A',
  'f# minor': '11A',
  'gb minor': '11A',
  'f#m': '11A',
  gbm: '11A',
  'db minor': '12A',
  'c# minor': '12A',
  dbm: '12A',
  'c#m': '12A',
  // Major keys (B)
  'b major': '1B',
  b: '1B',
  'f# major': '2B',
  'gb major': '2B',
  'f#': '2B',
  gb: '2B',
  'db major': '3B',
  'c# major': '3B',
  db: '3B',
  'c#': '3B',
  'ab major': '4B',
  'g# major': '4B',
  ab: '4B',
  'g#': '4B',
  'eb major': '5B',
  'd# major': '5B',
  eb: '5B',
  'd#': '5B',
  'bb major': '6B',
  'a# major': '6B',
  bb: '6B',
  'a#': '6B',
  'f major': '7B',
  f: '7B',
  'c major': '8B',
  c: '8B',
  'g major': '9B',
  g: '9B',
  'd major': '10B',
  d: '10B',
  'a major': '11B',
  a: '11B',
  'e major': '12B',
  e: '12B',
};

const CAMELOT_REGEX = /^(1[0-2]|[1-9])([AB])$/i;

export function parseCamelotCode(input: string | null | undefined): {
  hour: number;
  letter: 'A' | 'B';
  code: CamelotCode;
} | null {
  if (!input) return null;
  const trimmed = input.trim();
  const direct = CAMELOT_REGEX.exec(trimmed);
  if (direct?.[1] && direct[2]) {
    const hour = Number(direct[1]);
    const letter = direct[2].toUpperCase() as 'A' | 'B';
    return { hour, letter, code: `${hour}${letter}` as CamelotCode };
  }

  const mapped = KEY_TO_CAMELOT[trimmed.toLowerCase().replace(/\s+/g, ' ')];
  if (!mapped) return null;
  const match = CAMELOT_REGEX.exec(mapped);
  if (!match?.[1] || !match[2]) return null;
  return {
    hour: Number(match[1]),
    letter: match[2] as 'A' | 'B',
    code: mapped,
  };
}

export function toCamelotKey(musicalKey: string | null | undefined): CamelotCode | null {
  return parseCamelotCode(musicalKey)?.code ?? null;
}

export function getCompatibleCamelotKeys(key: string): CamelotCode[] {
  const parsed = parseCamelotCode(key);
  if (!parsed) return [];
  const prevHour = parsed.hour === 1 ? 12 : parsed.hour - 1;
  const nextHour = parsed.hour === 12 ? 1 : parsed.hour + 1;
  const oppositeLetter = parsed.letter === 'A' ? 'B' : 'A';
  return [
    parsed.code,
    `${prevHour}${parsed.letter}` as CamelotCode,
    `${nextHour}${parsed.letter}` as CamelotCode,
    `${parsed.hour}${oppositeLetter}` as CamelotCode,
  ];
}

export interface MixCandidateFeatures {
  bpm?: number | null;
  camelotKey?: string | null;
  energy?: number | null;
}

/**
 * Scores a DJ transition from trackA -> trackB on a [0, 1] scale.
 */
export function scoreHarmonicTransition(
  from: MixCandidateFeatures,
  to: MixCandidateFeatures,
): number {
  // 1. Harmonic score (weight 0.45)
  let harmonicScore = 0.5;
  const keyA = parseCamelotCode(from.camelotKey);
  const keyB = parseCamelotCode(to.camelotKey);
  if (keyA && keyB) {
    const rawDiff = Math.abs(keyA.hour - keyB.hour);
    const wheelDistance = Math.min(rawDiff, 12 - rawDiff);
    if (wheelDistance === 0 && keyA.letter === keyB.letter) {
      harmonicScore = 1.0; // Identical key
    } else if (wheelDistance === 1 && keyA.letter === keyB.letter) {
      harmonicScore = 0.92; // Adjacent fifth (+1/-1)
    } else if (wheelDistance === 0 && keyA.letter !== keyB.letter) {
      harmonicScore = 0.88; // Relative major/minor
    } else if (wheelDistance === 2 && keyA.letter === keyB.letter) {
      harmonicScore = 0.65; // Energy boost (+2/-2)
    } else {
      harmonicScore = Math.max(0.15, 0.5 - wheelDistance * 0.08);
    }
  }

  // 2. Tempo / BPM score including half/double-time compatibility (weight 0.40)
  let tempoScore = 0.5;
  if (from.bpm && to.bpm && from.bpm > 0 && to.bpm > 0) {
    const candidates = [to.bpm, to.bpm * 2, to.bpm / 2];
    const minRelativeDiff = Math.min(
      ...candidates.map((candidate) => Math.abs(from.bpm! - candidate) / from.bpm!),
    );
    if (minRelativeDiff <= 0.03) {
      tempoScore = 1.0; // Within ±3% time-stretch sweet spot
    } else if (minRelativeDiff <= 0.06) {
      tempoScore = 0.82;
    } else if (minRelativeDiff <= 0.1) {
      tempoScore = 0.55;
    } else {
      tempoScore = Math.max(0.1, 1 - minRelativeDiff * 4);
    }
  }

  // 3. Energy continuity score (weight 0.15)
  let energyScore = 0.7;
  if (
    typeof from.energy === 'number' &&
    typeof to.energy === 'number' &&
    !Number.isNaN(from.energy) &&
    !Number.isNaN(to.energy)
  ) {
    const delta = Math.abs(from.energy - to.energy);
    energyScore = Math.max(0.2, 1 - delta * 1.2);
  }

  return Number((harmonicScore * 0.45 + tempoScore * 0.4 + energyScore * 0.15).toFixed(4));
}
