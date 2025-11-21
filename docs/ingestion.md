# Music Ingestion Process

This document details the flow of music ingestion from upload to streaming readiness.

## Ingestion Flow Diagram

![Ingestion Flow](images/ingestion_flow.png)

## Steps

1.  **Upload / Queue**:
    *   **Direct Upload**: A user uploads a master audio file (FLAC/WAV/MP3) via the Web or Mobile client.
    *   **Extension Queue**: A user queues a track from an external platform (e.g., YouTube) via the Chrome Extension.

2.  **API Processing**:
    *   The API receives the file or request.
    *   **Master Storage**: The original file is uploaded to the `master` bucket in MinIO.
    *   **Database Entry**: A track record is created in MariaDB with a status of `pending`.
    *   **Job Enqueue**: A job containing the track ID and file path is added to the ingestion queue.

3.  **Worker Processing**:
    *   The Worker service polls the queue and claims the job.
    *   **Download**: The worker downloads the master file from MinIO.
    *   **Transcoding**: `ffmpeg` is used to transcode the audio into HLS format with multiple bitrates (e.g., 64k, 128k, 256k) for adaptive streaming.
    *   **HLS Storage**: The generated `.m3u8` playlists and `.ts` segments are uploaded to the `hls` bucket in MinIO.

4.  **Completion**:
    *   The worker updates the track status to `ready` in MariaDB.
    *   The track is now available for playback.
