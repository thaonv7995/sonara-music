"""
Automatic Synced Lyrics (.lrc) Resolver:
1. Queries LRCLIB public API first (instant, zero CPU overhead).
2. Optionally falls back to `faster-whisper` local transcription when `ENABLE_WHISPER=true`.
"""
from __future__ import annotations

import os
from dataclasses import dataclass

import httpx


@dataclass
class ResolvedLyrics:
    language: str
    is_synced: bool
    lrc_content: str | None
    plain_text: str | None
    source: str  # 'lrclib' | 'whisper'


def fetch_lrclib_lyrics(
    title: str,
    artist_name: str | None,
    duration_sec: float,
) -> ResolvedLyrics | None:
    params: dict[str, str | int] = {"track_name": title}
    if artist_name:
        params["artist_name"] = artist_name
    if duration_sec > 0:
        params["duration"] = round(duration_sec)

    try:
        with httpx.Client(timeout=8.0, headers={"User-Agent": "PersonalMusicV2/2.0"}) as client:
            resp = client.get("https://lrclib.net/api/search", params=params)
            if resp.status_code != 200:
                return None
            candidates = resp.json()
            if not isinstance(candidates, list) or not candidates:
                return None

            best = candidates[0]
            synced = best.get("syncedLyrics")
            plain = best.get("plainLyrics")
            if synced:
                return ResolvedLyrics(
                    language="und",
                    is_synced=True,
                    lrc_content=str(synced),
                    plain_text=str(plain) if plain else None,
                    source="lrclib",
                )
            if plain:
                return ResolvedLyrics(
                    language="und",
                    is_synced=False,
                    lrc_content=None,
                    plain_text=str(plain),
                    source="lrclib",
                )
    except Exception:
        return None
    return None


def transcribe_with_faster_whisper(audio_path: str) -> ResolvedLyrics | None:
    if os.getenv("ENABLE_WHISPER", "false").lower() != "true":
        return None
    try:
        from faster_whisper import WhisperModel  # type: ignore[import-not-found]

        model_size = os.getenv("WHISPER_MODEL_SIZE", "small")
        model = WhisperModel(model_size, device="auto", compute_type="int8")
        segments, info = model.transcribe(audio_path, vad_filter=True)

        lrc_lines: list[str] = []
        plain_lines: list[str] = []
        for seg in segments:
            text = seg.text.strip()
            if not text:
                continue
            minutes = int(seg.start // 60)
            seconds = seg.start % 60
            lrc_lines.append(f"[{minutes:02d}:{seconds:05.2f}] {text}")
            plain_lines.append(text)

        if not lrc_lines:
            return None
        return ResolvedLyrics(
            language=info.language or "und",
            is_synced=True,
            lrc_content="\n".join(lrc_lines),
            plain_text="\n".join(plain_lines),
            source="whisper",
        )
    except Exception:
        return None
