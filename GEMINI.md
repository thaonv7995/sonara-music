# Project Overview: Personal Music Streaming Platform

This document outlines the structure, technologies, and core functionalities of the Personal Music streaming platform, designed for self-hosted music ingestion and streaming.

## 1. Project Goal
To provide a self-hosted solution for ingesting music, managing metadata, and streaming audio via web and mobile clients.

## 2. Core Components

The platform is composed of several interconnected services orchestrated by Docker Compose:

*   **API (`services/api`)**:
    *   **Technology**: Node.js (Express.js), MariaDB, MinIO integration.
    *   **Functionality**:
        *   Provides RESTful API endpoints for CRUD operations on tracks, artists, albums, and genres.
        *   Manages the ingestion process, including uploading master files and enqueuing transcoding jobs.
        *   Exposes HLS playback URLs for streaming.
        *   Handles metadata management.

*   **Worker (`services/worker`)**:
    *   **Technology**: Node.js worker, `ffmpeg`.
    *   **Functionality**:
        *   Monitors an ingestion queue for new jobs.
        *   Downloads master audio files from MinIO.
        *   Transcodes audio into HLS (HTTP Live Streaming) renditions at various bitrates (64/128/256 kbps) using `ffmpeg`.
        *   Uploads the generated HLS playlists and segments back to MinIO.
        *   Updates track metadata and status in MariaDB upon successful processing.
        *   Normalizes metadata (artist/album/genres/year) and handles missing entries.

*   **Web (`web`)**:
    *   **Technology**: React, Vite, `hls.js`.
    *   **Functionality**:
        *   User interface for searching music.
        *   Manages quick playlists (recently added, favorites - client-side).
        *   Provides queue management with play, queue, and remove actions.
        *   Features a mini-player with HLS playback capabilities using `hls.js`.

*   **Mobile (`mobile`)**:
    *   **Technology**: Flutter, `just_audio`.
    *   **Functionality**:
        *   Mobile client for LAN playback.
        *   Fetches up to 100 tracks from the API.
        *   Offers a simple playback queue with play/pause/next controls.
        *   Uses `just_audio` for HLS streaming and background playback.

*   **Database (MariaDB)**:
    *   **Location**: `database/schema.sql` defines the schema.
    *   **Functionality**: Stores track metadata, artist information, genre data, ingestion job status, and other application-related data.

*   **Object Storage (MinIO)**:
    *   **Functionality**: Stores master audio files and transcoded HLS renditions.

*   **Nginx**:
    *   **Functionality**: Acts as a reverse proxy.
        *   Proxies `/api` requests to the API service.
        *   Proxies `/media` requests to the MinIO object storage.
        *   Serves the web client.

## 3. Technology Stack

*   **Backend**: Node.js (Express.js), MariaDB, MinIO, `ffmpeg`.
*   **Frontend (Web)**: React, Vite, `hls.js`.
*   **Frontend (Mobile)**: Flutter, `just_audio`.
*   **Containerization/Orchestration**: Docker, Docker Compose.
*   **Web Server**: Nginx.

## 4. Key Data Flows and Interactions

1.  **Music Ingestion**:
    *   A user uploads an audio file to the API (`POST /api/v1/ingest/upload`).
    *   The API stores the original (master) file in MinIO.
    *   A new track entry is created in MariaDB, and an ingestion job is enqueued.
    *   The Worker service picks up the ingestion job.
    *   The Worker downloads the master file from MinIO.
    *   `ffmpeg` is used by the Worker to transcode the master file into multiple HLS renditions (e.g., 64kbps, 128kbps, 256kbps).
    *   The HLS playlists and segments are uploaded back to MinIO.
    *   The Worker updates the track's status and metadata in MariaDB to `ready`.

2.  **Music Playback**:
    *   Web or Mobile clients request a track for playback.
    *   The client receives an HLS URL (e.g., `/media/audio/hls/{trackId}/index.m3u8`).
    *   Nginx intercepts the `/media` request and proxies it to MinIO, which serves the HLS content.
    *   The client (using `hls.js` for web, `just_audio` for mobile) streams the HLS content.

## 5. Development and Deployment

*   **Prerequisites**: Docker, Docker Compose, `ffmpeg` (locally for non-containerized worker development).
*   **Environment Variables**: Configured via `.env` file (from `.env.example`) or Docker Compose environment settings.
*   **Database Setup**: `database/schema.sql` is used to initialize the MariaDB schema.
*   **Local Development**: Individual services can be run locally using `npm run dev` (for Node.js services and web) or `flutter run` (for mobile), provided MinIO and MariaDB are accessible.
*   **Containerized Deployment**: `docker compose up --build` starts all services.

## 6. Exposed Services (Default Ports)

*   **Web UI**: `http://localhost/` (proxied by Nginx)
*   **API**: `http://localhost/api/v1` (proxied by Nginx, internal port 8080)
*   **MinIO Console**: `http://localhost:9001` (user `minio`, password `minio123`)
*   **MariaDB**: `localhost:3306` (internal, exposed on 3307 externally by default)

## 7. Extensions

*   **youtube-queue (`extensions/youtube-queue`)**: A browser extension that likely interacts with the platform to queue YouTube videos.

This `GEMINI.md` file serves as a comprehensive guide to the Personal Music streaming platform, detailing its architecture, technologies, and operational flows.
