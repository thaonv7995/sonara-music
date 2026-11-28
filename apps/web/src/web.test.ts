import { describe, expect, it } from 'vitest';
import { computeLufsLinearGain } from './audio/DualDeckEngine.js';

describe('@music/web Dual-Deck DSP math', () => {
  it('attenuates loud -8 LUFS masters to match -14 LUFS reference without boosting quiet tracks', () => {
    const loudGain = computeLufsLinearGain(-8, -14);
    expect(loudGain).toBeCloseTo(0.501, 2);
    expect(computeLufsLinearGain(-18, -14)).toBe(1.0);
  });
});
