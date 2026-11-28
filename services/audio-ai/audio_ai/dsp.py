"""
Warm Audio DSP & 512-Dim Audio Embedding Extractor.
Runs on Debian glibc with Numba JIT enabled (unlike v1 Alpine cold-spawns).
"""
from __future__ import annotations

import json
import subprocess
from dataclasses import dataclass
from typing import Any

import numpy as np

PITCH_CLASSES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

CAMELOT_MAJOR = {
    "B": "1B", "F#": "2B", "C#": "3B", "G#": "4B", "D#": "5B", "A#": "6B",
    "F": "7B", "C": "8B", "G": "9B", "D": "10B", "A": "11B", "E": "12B",
}
CAMELOT_MINOR = {
    "G#": "1A", "D#": "2A", "A#": "3A", "F": "4A", "C": "5A", "G": "6A",
    "D": "7A", "A": "8A", "E": "9A", "B": "10A", "F#": "11A", "C#": "12A",
}


@dataclass
class AudioAnalysisResult:
    bpm: float
    musical_key: str
    camelot_key: str
    loudness_lufs: float
    true_peak_db: float
    energy: float
    danceability: float
    intro_end_sec: float
    outro_start_sec: float
    beat_grid: list[float]
    waveform_peaks: list[float]
    embedding_512: list[float]


def measure_ebu_r128_loudness(audio_path: str) -> tuple[float, float]:
    """Measures integrated loudness (LUFS) and true peak (dBTP) via FFmpeg loudnorm."""
    proc = subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-nostats",
            "-i",
            audio_path,
            "-af",
            "loudnorm=print_format=json",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
        check=False,
        timeout=180,
    )
    stderr = proc.stderr
    start = stderr.rfind("{")
    end = stderr.rfind("}")
    if start == -1 or end == -1:
        return (-14.0, -1.0)
    try:
        data: dict[str, Any] = json.loads(stderr[start : end + 1])
        return (float(data.get("input_i", -14.0)), float(data.get("input_tp", -1.0)))
    except (ValueError, TypeError):
        return (-14.0, -1.0)


def analyze_audio_file(audio_path: str, waveform_buckets: int = 240) -> AudioAnalysisResult:
    """
    Extracts BPM, Krumhansl-Schmuckler Key/Camelot, RMS energy envelope,
    intro/outro cue points, 240-bar UI waveform, and a 512-dim L2-normalized
    audio similarity vector for PostgreSQL `pgvector` Track Radio.
    """
    import librosa

    y, sr = librosa.load(audio_path, sr=22050, mono=True)
    duration = float(librosa.get_duration(y=y, sr=sr))

    # 1. Tempo & Beat Grid
    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr)
    bpm = float(np.atleast_1d(tempo)[0])
    beat_times = [round(float(t), 3) for t in librosa.frames_to_time(beat_frames, sr=sr)]

    # 2. Musical Key & Camelot Code (Chroma CQT correlation)
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
    chroma_mean = np.mean(chroma, axis=1)
    major_profile = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
    minor_profile = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])

    best_score = -1e9
    musical_key = "C major"
    camelot_key = "8B"
    for idx, pitch in enumerate(PITCH_CLASSES):
        maj_corr = float(np.corrcoef(np.roll(major_profile, idx), chroma_mean)[0, 1])
        min_corr = float(np.corrcoef(np.roll(minor_profile, idx), chroma_mean)[0, 1])
        if maj_corr > best_score:
            best_score = maj_corr
            musical_key = f"{pitch} major"
            camelot_key = CAMELOT_MAJOR[pitch]
        if min_corr > best_score:
            best_score = min_corr
            musical_key = f"{pitch} minor"
            camelot_key = CAMELOT_MINOR[pitch]

    # 3. Energy, Intro/Outro cue points & UI Waveform
    rms = librosa.feature.rms(y=y)[0]
    max_rms = float(np.max(rms)) if len(rms) > 0 else 1.0
    norm_rms = rms / max(max_rms, 1e-6)
    energy = round(float(np.clip(np.mean(norm_rms) * 1.35, 0.0, 1.0)), 4)

    rms_times = librosa.frames_to_time(np.arange(len(norm_rms)), sr=sr)
    high_energy_indices = np.where(norm_rms >= 0.45)[0]
    intro_end = float(rms_times[high_energy_indices[0]]) if len(high_energy_indices) > 0 else min(8.0, duration * 0.1)
    outro_start = (
        float(rms_times[high_energy_indices[-1]])
        if len(high_energy_indices) > 0
        else max(0.0, duration - 12.0)
    )

    chunks = np.array_split(np.abs(y), waveform_buckets)
    raw_peaks = np.array([float(np.percentile(c, 92)) if len(c) > 0 else 0.0 for c in chunks])
    peak_scale = float(np.max(raw_peaks)) or 1.0
    waveform_peaks = [round(float(v / peak_scale), 4) for v in raw_peaks]

    # 4. Deterministic 512-dim Sonic Feature Embedding (Mel + MFCC + Spectral Contrast + Chroma)
    mel = librosa.power_to_db(librosa.feature.melspectrogram(y=y, sr=sr, n_mels=128))
    mfcc = librosa.feature.mfcc(S=mel, n_mfcc=40)
    contrast = librosa.feature.spectral_contrast(y=y, sr=sr)
    tonnetz = librosa.feature.tonnetz(y=librosa.effects.harmonic(y), sr=sr)

    stats_blocks = [
        np.mean(mel, axis=1),       # 128
        np.std(mel, axis=1),        # 128
        np.percentile(mel, 90, axis=1),  # 128 -> 384
        np.mean(mfcc, axis=1),      # 40  -> 424
        np.std(mfcc, axis=1),       # 40  -> 464
        np.mean(chroma, axis=1),    # 12  -> 476
        np.std(chroma, axis=1),     # 12  -> 488
        np.mean(contrast, axis=1),  # 7   -> 495
        np.std(contrast, axis=1),   # 7   -> 502
        np.mean(tonnetz, axis=1),   # 6   -> 508
        np.array([bpm / 200.0, energy, float(np.mean(norm_rms)), float(np.std(norm_rms))]),  # 4 -> 512
    ]
    vec = np.concatenate(stats_blocks).astype(np.float32)
    assert vec.shape == (512,)
    norm = float(np.linalg.norm(vec)) or 1.0
    embedding_512 = [round(float(x / norm), 6) for x in vec]

    loudness_lufs, true_peak_db = measure_ebu_r128_loudness(audio_path)
    onset_env = librosa.onset.onset_strength(y=y, sr=sr)
    danceability = round(float(np.clip(np.std(onset_env) / (np.mean(onset_env) + 1e-5) * 0.5, 0.1, 1.0)), 4)

    return AudioAnalysisResult(
        bpm=round(bpm, 2),
        musical_key=musical_key,
        camelot_key=camelot_key,
        loudness_lufs=round(loudness_lufs, 2),
        true_peak_db=round(true_peak_db, 2),
        energy=energy,
        danceability=danceability,
        intro_end_sec=round(intro_end, 2),
        outro_start_sec=round(outro_start, 2),
        beat_grid=beat_times,
        waveform_peaks=waveform_peaks,
        embedding_512=embedding_512,
    )
