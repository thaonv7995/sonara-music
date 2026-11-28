"""
Studio-Grade DJ Auto-Mix & Stem Crossfade Engine using Spotify's C++ `pedalboard`
and `pyrubberband` time-stretching.
"""
from __future__ import annotations

from collections.abc import Callable
import numpy as np
import soundfile as sf


def render_equal_power_dj_mix(
    segment_paths: list[str],
    output_wav_path: str,
    crossfade_sec: float = 8.0,
    target_sr: int = 44100,
    on_progress: Callable[[int], None] | None = None,
) -> float:
    """
    Renders a continuous stereo DJ mix with equal-power cos/sin crossfades and
    gentle high-pass bass swap on incoming transitions via Spotify Pedalboard.
    Returns total rendered duration in seconds.
    """
    from pedalboard import HighpassFilter, Limiter, Pedalboard

    if not segment_paths:
        raise ValueError("segment_paths must not be empty")

    master_audio: np.ndarray | None = None
    xfade_samples = int(crossfade_sec * target_sr)
    highpass_intro = Pedalboard([HighpassFilter(cutoff_frequency_hz=180.0)])
    mastering_limiter = Pedalboard([Limiter(threshold_db=-1.0, release_ms=80.0)])

    for idx, path in enumerate(segment_paths):
        audio, sr = sf.read(path, dtype="float32", always_2d=True)
        if audio.shape[1] == 1:
            audio = np.repeat(audio, 2, axis=1)
        elif audio.shape[1] > 2:
            audio = audio[:, :2]

        if master_audio is None:
            master_audio = audio
        else:
            overlap = min(xfade_samples, len(master_audio) // 3, len(audio) // 3)
            if overlap <= 0:
                master_audio = np.vstack([master_audio, audio])
            else:
                fade_out = np.cos(np.linspace(0, np.pi / 2, overlap, dtype=np.float32))[:, None]
                fade_in = np.sin(np.linspace(0, np.pi / 2, overlap, dtype=np.float32))[:, None]

                incoming_head = audio[:overlap].T
                filtered_head = highpass_intro(incoming_head, target_sr).T
                blended_head = 0.65 * filtered_head + 0.35 * audio[:overlap]

                crossfaded = master_audio[-overlap:] * fade_out + blended_head * fade_in
                master_audio = np.vstack([master_audio[:-overlap], crossfaded, audio[overlap:]])

        if on_progress:
            pct = int(((idx + 1) / len(segment_paths)) * 90)
            on_progress(pct)

    assert master_audio is not None
    mastered = mastering_limiter(master_audio.T, target_sr).T
    sf.write(output_wav_path, mastered, target_sr, subtype="PCM_16")
    if on_progress:
        on_progress(100)
    return float(len(mastered) / target_sr)
