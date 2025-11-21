# System Architecture

This document outlines the high-level architecture of the Personal Music Streaming Platform.

## Architecture Diagram

![System Architecture](images/system_architecture.png)

## Components

### Clients
*   **Web Application**: A React/Vite based single-page application that serves as the primary interface for desktop users.
*   **Mobile Application**: A Flutter-based mobile app for iOS and Android, optimized for playback on the go.
*   **Chrome Extension**: A browser extension that scrapes metadata and audio URLs from external platforms (e.g., YouTube, SoundCloud) and queues them for ingestion via the API.

### Reverse Proxy
*   **Nginx**: Acts as the gateway to the system, routing requests to the API, serving static assets for the web app, and proxying media requests to MinIO.

### Services
*   **API Service**: The core backend service built with Node.js and Express. It handles:
    *   Metadata management (CRUD for Tracks, Artists, Albums).
    *   File upload and ingestion coordination.
    *   Authentication and user management (future scope).
*   **Worker Service**: A background worker service that processes audio files. It uses `ffmpeg` to transcode master audio files into HLS streams for adaptive bitrate streaming.

### Data Stores
*   **MariaDB**: A relational database used to store structured data such as track metadata, artist info, and job statuses.
*   **MinIO**: An S3-compatible object storage service used to store:
    *   **Master Files**: The original high-quality audio files uploaded by users.
    *   **HLS Segments**: The transcoded media files and playlists served to clients.

## Key Interactions

1.  **Upload**: Clients upload files to the API, which stores them in MinIO (Master bucket) and creates a database record.
2.  **Ingestion**: The API enqueues a job. The Worker picks it up, downloads the master file, transcodes it, and uploads the result to MinIO (HLS bucket).
3.  **Playback**: Clients request a stream URL. Nginx proxies the request to MinIO, which serves the HLS playlist and segments directly.
