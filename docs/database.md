# Database Schema

This document outlines the database schema for the Personal Music Streaming Platform, using MariaDB.

## Schema Diagram

```mermaid
erDiagram
    tracks ||--o{ track_genres : "has"
    genres ||--o{ track_genres : "belongs to"
    artists ||--|{ albums : "releases"
    artists ||--|{ tracks : "performs"
    albums ||--|{ tracks : "contains"

    tracks {
        uuid id PK
        varchar title
        uuid artist_id FK
        uuid album_id FK
        int duration
        enum status "pending, processing, ready, failed"
        timestamp created_at
    }

    artists {
        uuid id PK
        varchar name
        text bio
    }

    albums {
        uuid id PK
        varchar title
        uuid artist_id FK
        int release_year
    }

    genres {
        uuid id PK
        varchar name
    }

    track_genres {
        uuid track_id FK
        uuid genre_id FK
    }
```

## Tables

### `tracks`
Stores information about individual music tracks.
*   `id`: Unique identifier (UUID).
*   `title`: Title of the track.
*   `artist_id`: Foreign key linking to the `artists` table.
*   `album_id`: Foreign key linking to the `albums` table.
*   `duration`: Duration of the track in seconds.
*   `status`: Current state of the track (`pending`, `processing`, `ready`, `failed`).
*   `created_at`: Timestamp of when the track was added.

### `artists`
Stores information about artists.
*   `id`: Unique identifier (UUID).
*   `name`: Name of the artist.
*   `bio`: Biography or description of the artist.

### `albums`
Stores information about albums.
*   `id`: Unique identifier (UUID).
*   `title`: Title of the album.
*   `artist_id`: Foreign key linking to the `artists` table.
*   `release_year`: Year the album was released.

### `genres`
Stores music genres.
*   `id`: Unique identifier (UUID).
*   `name`: Name of the genre (e.g., Rock, Pop, Jazz).

### `track_genres` (Junction Table)
Manages the many-to-many relationship between tracks and genres.
*   `track_id`: Foreign key to `tracks`.
*   `genre_id`: Foreign key to `genres`.
