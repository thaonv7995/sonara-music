"""
Warm Audio AI Worker Daemon.
Keeps Numba JIT, Librosa, and Pedalboard loaded in memory to avoid v1 cold-start overhead.
"""
from __future__ import annotations

import json
import logging
import os
import tempfile
import time
from pathlib import Path

import boto3
import psycopg
import redis

from .dsp import analyze_audio_file
from .lyrics import fetch_lrclib_lyrics, transcribe_with_faster_whisper

logging.basicConfig(level=logging.INFO, format="%(asctime)s [audio-ai] %(levelname)s %(message)s")
logger = logging.getLogger("audio-ai")

VALKEY_REALTIME_CHANNEL = "music:v2:realtime"


def process_track_enrichment(
    payload: dict[str, object],
    *,
    pg_url: str,
    s3_client: object,
    bucket: str,
    rds: redis.Redis,
) -> None:
    track_id = int(str(payload["trackId"]))
    owner_id = int(str(payload["ownerId"]))
    master_key = str(payload["masterKey"])
    title = str(payload.get("title", ""))
    artist_name = str(payload["artistName"]) if payload.get("artistName") else None
    duration_sec = float(str(payload.get("durationSec", 0.0)))

    with tempfile.TemporaryDirectory(prefix=f"pm2-ai-{track_id}-") as tmp:
        local_audio = Path(tmp) / f"master{Path(master_key).suffix or '.audio'}"
        s3_client.download_file(bucket, master_key, str(local_audio))  # type: ignore[attr-defined]

        analysis = analyze_audio_file(str(local_audio))
        waveform_key = f"waveform/{track_id}/peaks.json"
        s3_client.put_object(  # type: ignore[attr-defined]
            Bucket=bucket,
            Key=waveform_key,
            Body=json.dumps({"peaks": analysis.waveform_peaks}).encode("utf-8"),
            ContentType="application/json",
        )

        lyrics = fetch_lrclib_lyrics(title, artist_name, duration_sec) or transcribe_with_faster_whisper(
            str(local_audio)
        )

        vector_literal = "[" + ",".join(str(x) for x in analysis.embedding_512) + "]"
        with psycopg.connect(pg_url) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO track_audio_features (
                      track_id, bpm, musical_key, camelot_key, loudness_lufs, true_peak_db,
                      energy, danceability, intro_end_sec, outro_start_sec, beat_grid,
                      waveform_key, embedding, analyzed_at
                    ) VALUES (
                      %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s::vector, NOW()
                    )
                    ON CONFLICT (track_id) DO UPDATE SET
                      bpm = EXCLUDED.bpm,
                      musical_key = EXCLUDED.musical_key,
                      camelot_key = EXCLUDED.camelot_key,
                      loudness_lufs = EXCLUDED.loudness_lufs,
                      true_peak_db = EXCLUDED.true_peak_db,
                      energy = EXCLUDED.energy,
                      danceability = EXCLUDED.danceability,
                      intro_end_sec = EXCLUDED.intro_end_sec,
                      outro_start_sec = EXCLUDED.outro_start_sec,
                      beat_grid = EXCLUDED.beat_grid,
                      waveform_key = EXCLUDED.waveform_key,
                      embedding = EXCLUDED.embedding,
                      analyzed_at = NOW()
                    """,
                    (
                        track_id,
                        analysis.bpm,
                        analysis.musical_key,
                        analysis.camelot_key,
                        analysis.loudness_lufs,
                        analysis.true_peak_db,
                        analysis.energy,
                        analysis.danceability,
                        analysis.intro_end_sec,
                        analysis.outro_start_sec,
                        json.dumps(analysis.beat_grid),
                        waveform_key,
                        vector_literal,
                    ),
                )
                cur.execute(
                    "UPDATE tracks SET analysis_status = 'done', updated_at = NOW() WHERE id = %s",
                    (track_id,),
                )

                if lyrics:
                    cur.execute(
                        """
                        INSERT INTO track_lyrics (track_id, language, is_synced, plain_text, lrc_content, source, updated_at)
                        VALUES (%s, %s, %s, %s, %s, %s, NOW())
                        ON CONFLICT (track_id, language) DO NOTHING
                        """,
                        (
                            track_id,
                            lyrics.language,
                            lyrics.is_synced,
                            lyrics.plain_text,
                            lyrics.lrc_content,
                            lyrics.source,
                        ),
                    )
            conn.commit()

        rds.publish(
            VALKEY_REALTIME_CHANNEL,
            json.dumps(
                {
                    "userId": owner_id,
                    "type": "track.enriched",
                    "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    "payload": {
                        "trackId": track_id,
                        "bpm": analysis.bpm,
                        "camelotKey": analysis.camelot_key,
                        "loudnessLufs": analysis.loudness_lufs,
                        "hasSyncedLyrics": bool(lyrics and lyrics.is_synced),
                    },
                }
            ),
        )
        logger.info("Enriched track %s (BPM=%s, Key=%s)", track_id, analysis.bpm, analysis.camelot_key)


def main() -> None:
    pg_url = os.getenv(
        "DATABASE_URL", "postgresql://music:music_secret@localhost:5432/personal_music_v2"
    )
    valkey_url = os.getenv("VALKEY_URL", "redis://localhost:6379")
    rds = redis.Redis.from_url(
        valkey_url,
        decode_responses=True,
        socket_timeout=30,
        socket_keepalive=True,
    )
    s3 = boto3.client(
        "s3",
        endpoint_url=os.getenv("S3_ENDPOINT", "http://localhost:9000"),
        aws_access_key_id=os.getenv("S3_ACCESS_KEY", "minio"),
        aws_secret_access_key=os.getenv("S3_SECRET_KEY", "minio12345"),
        region_name=os.getenv("S3_REGION", "us-east-1"),
    )
    bucket = os.getenv("S3_BUCKET", "music-media-v2")

    logger.info("Warm Audio AI Engine v2 online (Numba JIT enabled)")
    while True:
        # Poll BullMQ wait list or lightweight Valkey list `music:v2:audio-ai:jobs`
        item = rds.blpop(["bull:audio-ai:wait", "music:v2:audio-ai:jobs"], timeout=5)
        if not item:
            continue
        queue_key, raw_value = item
        try:
            if queue_key == "bull:audio-ai:wait":
                job_hash = rds.hgetall(f"bull:audio-ai:{raw_value}")
                payload = json.loads(job_hash.get("data", "{}"))
            else:
                payload = json.loads(raw_value)
            if payload.get("trackId"):
                process_track_enrichment(
                    payload, pg_url=pg_url, s3_client=s3, bucket=bucket, rds=rds
                )
        except Exception:
            logger.exception("Error processing audio-ai job")


if __name__ == "__main__":
    main()
