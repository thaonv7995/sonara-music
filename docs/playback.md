# Music Playback Process

This document explains how the system handles music playback via HLS (HTTP Live Streaming).

## Playback Flow Diagram

![Playback Flow](images/playback_flow.png)

## Overview

The platform uses HLS for adaptive bitrate streaming. This ensures smooth playback across different network conditions by serving the appropriate quality stream (e.g., 64kbps, 128kbps, 256kbps) to the client.

## Detailed Flow

1.  **Metadata Request**:
    *   The client (Web or Mobile) first requests track details from the API (e.g., `GET /api/v1/tracks/{id}`).
    *   The API returns metadata including the track ID, title, artist, and album.

2.  **Stream URL Construction**:
    *   The client constructs the HLS stream URL using the track ID.
    *   Format: `/media/audio/hls/{trackId}/index.m3u8`

3.  **Content Delivery**:
    *   The client requests the `.m3u8` playlist file.
    *   **Nginx** intercepts the request matching `/media` and proxies it to the **MinIO** storage service.
    *   MinIO serves the playlist file.
    *   The client parses the playlist and requests the appropriate `.ts` audio segments, which are also proxied through Nginx from MinIO.

4.  **Playback**:
    *   The client's audio player (hls.js for Web, just_audio for Mobile) buffers and plays the audio segments.
