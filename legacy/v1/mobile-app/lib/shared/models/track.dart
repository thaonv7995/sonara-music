import 'dart:convert';

class TrackListResponse {
  TrackListResponse({required this.items, required this.total, required this.limit, required this.page});

  factory TrackListResponse.fromJson(Map<String, dynamic> json) => TrackListResponse(
        items: (json['items'] as List<dynamic>).map((item) => Track.fromJson(item as Map<String, dynamic>)).toList(),
        total: json['total'] as int? ?? 0,
        limit: json['limit'] as int? ?? 0,
        page: json['page'] as int? ?? 1,
      );

  factory TrackListResponse.fromJsonString(String body) =>
      TrackListResponse.fromJson(json.decode(body) as Map<String, dynamic>);

  final List<Track> items;
  final int total;
  final int limit;
  final int page;
}

class Track {
  Track({
    required this.id,
    required this.title,
    required this.status,
    this.artists = const [],
    this.genres = const [],
    this.playback,
    this.durationSec,
    this.albumTitle,
    this.albumCoverUrl,
    this.sourceType,
    this.sourceRef,
    this.createdAt,
  });

  factory Track.fromJson(Map<String, dynamic> json) => Track(
        id: json['id'] as int,
        title: (json['title'] as String?) ?? 'Untitled',
        status: (json['status'] as String?) ?? 'pending',
        artists: (json['artists'] as List<dynamic>? ?? [])
            .map((artist) => TrackArtist.fromJson(artist as Map<String, dynamic>))
            .toList(),
        genres: (json['genres'] as List<dynamic>? ?? [])
            .map((genre) => TrackGenre.fromJson(genre as Map<String, dynamic>))
            .toList(),
        playback: json['playback'] == null
            ? null
            : TrackPlayback.fromJson(json['playback'] as Map<String, dynamic>),
        durationSec: json['durationSec'] as int?,
        albumTitle: json['album'] is Map<String, dynamic>
            ? (json['album']['title'] as String?)
            : json['album'] as String?,
        albumCoverUrl: json['album'] is Map<String, dynamic>
            ? (json['album']['coverKey'] as String?)
            : json['albumCoverUrl'] as String?,
        sourceType: json['sourceType'] as String?,
        sourceRef: json['sourceRef'] as String?,
        createdAt: json['createdAt'] as String?,
      );

  final int id;
  final String title;
  final String status;
  final List<TrackArtist> artists;
  final List<TrackGenre> genres;
  final TrackPlayback? playback;
  String? get playbackUrl => playback?.url;
  final int? durationSec;
  final String? albumTitle;
  final String? albumCoverUrl;
  final String? sourceType;
  final String? sourceRef;
  final String? createdAt;

  Map<String, dynamic> toJson() => {
        'id': id,
        'title': title,
        'status': status,
        'artists': artists.map((a) => a.toJson()).toList(),
        'genres': genres.map((g) => g.toJson()).toList(),
        'playback': playback?.toJson(),
        'durationSec': durationSec,
        'album': albumTitle,
        'albumCoverUrl': albumCoverUrl,
        'sourceType': sourceType,
        'sourceRef': sourceRef,
        'createdAt': createdAt,
      };
}

class TrackArtist {
  TrackArtist({required this.id, required this.name, this.role});

  factory TrackArtist.fromJson(Map<String, dynamic> json) => TrackArtist(
        id: json['id'] as int? ?? -1,
        name: (json['name'] as String?) ?? 'Unknown Artist',
        role: json['role'] as String?,
      );

  final int id;
  final String name;
  final String? role;

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'role': role,
      };
}

class TrackGenre {
  TrackGenre({required this.id, required this.name});

  factory TrackGenre.fromJson(Map<String, dynamic> json) => TrackGenre(
        id: json['id'] as int? ?? -1,
        name: (json['name'] as String?) ?? 'Unknown Genre',
      );

  final int id;
  final String name;

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
      };
}

class TrackPlayback {
  TrackPlayback({required this.type, required this.url});

  factory TrackPlayback.fromJson(Map<String, dynamic> json) => TrackPlayback(
        type: (json['type'] as String?) ?? 'external',
        url: (json['url'] as String?) ?? '',
      );

  final String type;
  final String url;

  Map<String, dynamic> toJson() => {
        'type': type,
        'url': url,
      };
}
