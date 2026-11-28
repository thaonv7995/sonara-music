---
title: Personal Music Product Requirements Document
kind: prd
tier: project
version: 1.0.0-draft
status: draft
implementation_status: partially_implemented
date: 2026-03-21
authors:
  - Codex
relations: []
---

## Overview
Personal Music is a self-hosted music library and playback product that lets authenticated users ingest audio from local uploads and supported external links, normalize and transcode that media in the background, organize it into playlists and mixes, and play it back across a web client, a browser extension workflow, and a partially migrated mobile client. The current codebase already implements the core ingest-to-playback loop, manual and automatic mix creation, account authentication, and operator health checks; this PRD defines the intended product experience around those capabilities and makes the remaining gaps explicit.

## Problem Statement
Personal audio collections are fragmented across local files, browser tabs, and third-party platforms such as YouTube and SoundCloud. Users who want control over ownership, playback quality, and library organization need a single system that can capture media from multiple entry points, process it into a reliable playback format, and expose a consistent library experience across devices. The current implementation solves much of the ingestion and playback pipeline, but product consistency is incomplete in areas such as mobile parity and per-user scoping for playlists, favorites, and listening analytics.

## Goals
1. Provide an authenticated personal library where users can register, sign in, and create or update tracks they own.
2. Support three primary ingestion flows: create-and-upload, one-step upload, and external link queueing for supported providers.
3. Convert uploaded audio into HLS playback assets with multiple bitrate variants so ready tracks and finished mixes can stream reliably from the web client.
4. Give users practical organization and discovery tools including search, filters, favorites, playlists, quick picks, recent plays, random picks, and analytics views.
5. Allow users to create both manual and automatic mixes using compatible source tracks and background audio analysis.
6. Extend library capture into the browser via a first-party extension that authenticates with the same backend and prevents duplicate ingest where possible.
7. Establish the Flutter mobile app as the second playback surface, with authentication, feed browsing, queue playback, and a clear path to parity with the web product.

## Non-Goals
- Building a licensed commercial streaming catalog or subscription marketplace.
- Delivering social features such as following users, comments, shared collaborative playlists, or public discovery feeds.
- Shipping lyrics, full offline sync, or complete theme-system parity as part of this PRD baseline; those exist only in planning documents today.
- Supporting desktop-native clients outside the browser and Flutter mobile app.
- Solving copyright, moderation, or external-provider policy enforcement beyond the current personal-use ingestion model.

## User Stories
As a listener, I want to register and sign in so that my library actions can be associated with my account.

As a collector, I want to upload an audio file directly so that my local music becomes streamable from my self-hosted library.

As a curator, I want to queue a YouTube or SoundCloud track from the browser so that I can capture music without manual downloads.

As a listener, I want to browse my library by search text, artist, genre, year, BPM, key, and energy so that I can find the right track quickly.

As a listener, I want ready tracks to play immediately in the web player so that I can listen without leaving the product.

As a listener, I want to favorite tracks and see quick-pick, recent, and random sections so that the app feels personalized.

As an organizer, I want to create playlists, add or remove tracks, and control track order so that I can structure playback intentionally.

As a DJ-style user, I want to create manual mixes and request automatic mixes so that I can generate longer listening sessions from compatible tracks.

As a power user, I want visibility into ingestion job state and system health so that I know whether uploads, transcodes, and mix jobs are progressing correctly.

As a mobile listener, I want to browse the same catalog and control playback from the Flutter app so that the product is not limited to desktop browsing.

## Acceptance Criteria
- [ ] Users can register, log in, refresh a session, log out, update their profile, and change their password through the API-backed authentication flow.
- [ ] Authenticated users can create a track shell and upload a supported audio file up to the current backend limit of 200 MB.
- [ ] Authenticated users can submit external links for ingestion, with provider auto-detection supporting at least YouTube and SoundCloud.
- [ ] Uploaded audio is processed by the worker into HLS playlists and segments at 64 kbps, 128 kbps, and 256 kbps, and track status is updated when processing completes or fails.
- [ ] Ready tracks expose playable stream metadata and can be started from the web client without manual URL construction.
- [ ] The web client provides authenticated navigation for Home, Explore, Library, Mixes, Playlists, Analytics, and Settings-related ingestion activity.
- [ ] Users can create, edit, delete, inspect, and reorder playlists, and can add or remove tracks from those playlists.
- [ ] Users can favorite and unfavorite tracks, record playback activity, and review aggregate listening statistics and popular tracks.
- [ ] Users can create manual mixes from a selected set of tracks and request automatically generated mixes using genre, artist, BPM, or energy filters.
- [ ] The browser extension can authenticate against the same backend, detect duplicates via source lookup, and queue both individual tracks and multi-track batches from supported providers.
- [ ] The mobile client can authenticate, fetch the shared track catalog, render the core discovery feed, and play the active queue using the app audio service.
- [ ] Playlist ownership, favorites, playback analytics, and related data visibility are consistently scoped to the signed-in user across backend APIs and all first-party clients.

## Success Metrics
- Ingestion reliability: at least 95% of upload and link-ingest jobs complete without manual requeueing.
- Time to playable track: median time from accepted ingest request to `ready` status remains below 5 minutes for standard-length tracks on a healthy worker.
- Playback start success: at least 98% of attempts to play `ready` tracks or `ready` mixes begin successfully on the first request.
- Organization engagement: at least 40% of active users create a playlist, favorite a track, or generate a mix within their first seven days.
- Capture adoption: at least 25% of new external-source ingest requests originate from the browser extension rather than manual API or web form entry.
- Privacy correctness: zero known incidents where one user's playlist, favorites, or analytics data is exposed as another user's personal data.

## Open Questions
- Should playlists, favorites, and analytics be strictly private by default per authenticated user, or is there an intended shared-library mode that the current backend behavior is approximating?
- Is the mobile client expected to reach web parity for playlist management, ingest controls, and analytics, or should it remain playback-first in the near term?
- For externally linked tracks, should the final product always normalize content into internal HLS assets, or is long-term external playback fallback acceptable?
- What operational limits should exist for concurrent uploads, queued mix jobs, and per-user storage usage?
- How should public playlists behave once per-user ownership is fully enforced: discoverable to everyone, share-by-link only, or disabled by default?

## Implementation Status

**Status:** partially_implemented
**Last verified:** 2026-03-21 by Codex

Source code partially implements this document.

| Requirement / Section | Status | Code Location |
|---|---|---|
| Authentication and session lifecycle | ✅ Done | `services/api/src/routes/auth.ts`, `services/api/src/services/userService.ts`, `web/src/contexts/AuthContext.tsx`, `web/src/components/Login.tsx`, `web/src/components/Register.tsx` |
| Owned track creation, upload, and link ingest | ✅ Done | `services/api/src/routes/tracks.ts`, `services/api/src/services/trackService.ts`, `services/worker/src/jobs/ingestUpload.ts` |
| HLS playback for ready tracks | ✅ Done | `services/api/src/services/trackService.ts`, `web/src/components/AudioPlayer.tsx`, `web/src/components/GaplessPlayer.tsx` |
| Web discovery, library, and queue experience | ✅ Done | `web/src/App.tsx`, `web/src/components/Home.tsx`, `web/src/components/Library.tsx` |
| Browser-extension capture from external providers | ✅ Done | `extensions/youtube-queue/manifest.json`, `extensions/youtube-queue/shared/api-client.js`, `extensions/youtube-queue/README.md` |
| Manual and auto mix creation plus worker-side processing | ✅ Done | `services/api/src/routes/mixes.ts`, `services/api/src/services/autoMixService.ts`, `services/worker/src/jobs/processMixJob.ts`, `web/src/components/MixCreator.tsx`, `web/src/components/MixGallery.tsx` |
| Playlist CRUD and playlist web UI | 🔄 In Progress | `services/api/src/routes/playlists.ts`, `services/api/src/services/playlistService.ts`, `web/src/components/Playlists.tsx`, `web/src/components/PlaylistDetail.tsx` |
| Favorites and analytics user experience | 🔄 In Progress | `services/api/src/routes/analytics.ts`, `services/api/src/services/analyticsService.ts`, `web/src/components/Analytics.tsx`, `web/src/hooks/useFavorites.ts` |
| Per-user scoping for playlists, favorites, and analytics | ❌ Not complete | `services/api/src/services/playlistService.ts`, `services/api/src/services/analyticsService.ts`, `database/migrations/005_add_authentication.sql` |
| Mobile parity with web product | 🔄 In Progress | `mobile-app/lib/app.dart`, `mobile-app/lib/features/feed/web_home_page.dart`, `mobile-app/lib/core/network/api_service.dart`, `docs/mobile_migration_checklist.md` |

### ⚠️ Drift from Code
The following discrepancies were detected between older repository documents and the current source code:
- Existing high-level docs emphasize a minimal upload/playback stack, while the codebase now also includes account authentication, explicit playlists, analytics, mixes, and track ownership; this PRD reflects the broader implemented scope.
- Earlier extension documentation focused on YouTube queueing, while the shipped extension supports both YouTube and SoundCloud plus batch playlist queueing and token refresh; this PRD reflects the current extension capability.
- Older mobile and database docs describe either a minimal playback client or pre-auth schema, while the codebase now contains a larger Flutter migration scaffold and post-auth schema changes; this PRD reflects the current implementation and marks parity gaps explicitly.
