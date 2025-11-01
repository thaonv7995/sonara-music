import 'package:flutter/foundation.dart';

import 'track.dart';

enum PlaylistType {
  user,
  favorites,
  recent,
  offline,
  system,
}

class Playlist {
  final int? id;
  final String title;
  final PlaylistType type;
  final List<PlaylistItem> items;
  final DateTime createdAt;
  final DateTime? updatedAt;
  final DateTime? lastSyncedAt;
  final bool isLocal;
  final String? coverUrl;
  final String? description;

  Playlist({
    this.id,
    required this.title,
    this.type = PlaylistType.user,
    this.items = const [],
    DateTime? createdAt,
    this.updatedAt,
    this.lastSyncedAt,
    this.isLocal = false,
    this.coverUrl,
    this.description,
  }) : createdAt = createdAt ?? DateTime.now();

  Playlist copyWith({
    int? id,
    String? title,
    PlaylistType? type,
    List<PlaylistItem>? items,
    DateTime? createdAt,
    DateTime? updatedAt,
    DateTime? lastSyncedAt,
    bool? isLocal,
    String? coverUrl,
    String? description,
  }) {
    return Playlist(
      id: id ?? this.id,
      title: title ?? this.title,
      type: type ?? this.type,
      items: items ?? this.items,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      lastSyncedAt: lastSyncedAt ?? this.lastSyncedAt,
      isLocal: isLocal ?? this.isLocal,
      coverUrl: coverUrl ?? this.coverUrl,
      description: description ?? this.description,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'title': title,
      'type': type.index,
      'items': items.map((item) => item.toJson()).toList(),
      'createdAt': createdAt.toIso8601String(),
      'updatedAt': updatedAt?.toIso8601String(),
      'lastSyncedAt': lastSyncedAt?.toIso8601String(),
      'isLocal': isLocal,
      'coverUrl': coverUrl,
      'description': description,
    };
  }

  factory Playlist.fromJson(Map<String, dynamic> json) {
    return Playlist(
      id: json['id'] as int?,
      title: json['title'] as String,
      type: PlaylistType.values[json['type'] as int],
      items: (json['items'] as List<dynamic>)
          .map((e) => PlaylistItem.fromJson(e as Map<String, dynamic>))
          .toList(),
      createdAt: DateTime.parse(json['createdAt'] as String),
      updatedAt: json['updatedAt'] != null
          ? DateTime.parse(json['updatedAt'] as String)
          : null,
      lastSyncedAt: json['lastSyncedAt'] != null
          ? DateTime.parse(json['lastSyncedAt'] as String)
          : null,
      isLocal: json['isLocal'] as bool? ?? false,
      coverUrl: json['coverUrl'] as String?,
      description: json['description'] as String?,
    );
  }

  factory Playlist.fromApiJson(Map<String, dynamic> json) {
    return Playlist(
      id: json['id'] as int,
      title: json['title'] as String,
      type: _parsePlaylistType(json['type'] as String? ?? 'user'),
      items: (json['items'] as List<dynamic>?)
              ?.map((e) => PlaylistItem.fromApiJson(e as Map<String, dynamic>))
              .toList() ??
          [],
      createdAt: DateTime.parse(json['createdAt'] as String),
      updatedAt: json['updatedAt'] != null
          ? DateTime.parse(json['updatedAt'] as String)
          : null,
      isLocal: false,
      coverUrl: json['coverUrl'] as String?,
      description: json['description'] as String?,
    );
  }

  Map<String, dynamic> toApiJson() {
    return {
      if (id != null) 'id': id,
      'title': title,
      'type': _playlistTypeToString(type),
      'items': items.map((item) => item.toApiJson()).toList(),
      'description': description,
    };
  }

  static PlaylistType _parsePlaylistType(String type) {
    switch (type.toLowerCase()) {
      case 'favorites':
        return PlaylistType.favorites;
      case 'recent':
        return PlaylistType.recent;
      case 'offline':
        return PlaylistType.offline;
      case 'system':
        return PlaylistType.system;
      case 'user':
      default:
        return PlaylistType.user;
    }
  }

  static String _playlistTypeToString(PlaylistType type) {
    switch (type) {
      case PlaylistType.favorites:
        return 'favorites';
      case PlaylistType.recent:
        return 'recent';
      case PlaylistType.offline:
        return 'offline';
      case PlaylistType.system:
        return 'system';
      case PlaylistType.user:
        return 'user';
    }
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    
    return other is Playlist &&
        other.id == id &&
        other.title == title &&
        other.type == type &&
        listEquals(other.items, items) &&
        other.createdAt == createdAt &&
        other.updatedAt == updatedAt &&
        other.lastSyncedAt == lastSyncedAt &&
        other.isLocal == isLocal &&
        other.coverUrl == coverUrl &&
        other.description == description;
  }

  @override
  int get hashCode {
    return id.hashCode ^
        title.hashCode ^
        type.hashCode ^
        items.hashCode ^
        createdAt.hashCode ^
        updatedAt.hashCode ^
        lastSyncedAt.hashCode ^
        isLocal.hashCode ^
        coverUrl.hashCode ^
        description.hashCode;
  }
}

class PlaylistItem {
  final int trackId;
  final int position;
  final DateTime addedAt;
  final Track? track;

  PlaylistItem({
    required this.trackId,
    required this.position,
    DateTime? addedAt,
    this.track,
  }) : addedAt = addedAt ?? DateTime.now();

  PlaylistItem copyWith({
    int? trackId,
    int? position,
    DateTime? addedAt,
    Track? track,
  }) {
    return PlaylistItem(
      trackId: trackId ?? this.trackId,
      position: position ?? this.position,
      addedAt: addedAt ?? this.addedAt,
      track: track ?? this.track,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'trackId': trackId,
      'position': position,
      'addedAt': addedAt.toIso8601String(),
      'track': track?.toJson(),
    };
  }

  factory PlaylistItem.fromJson(Map<String, dynamic> json) {
    return PlaylistItem(
      trackId: json['trackId'] as int,
      position: json['position'] as int,
      addedAt: DateTime.parse(json['addedAt'] as String),
      track: json['track'] != null
          ? Track.fromJson(json['track'] as Map<String, dynamic>)
          : null,
    );
  }

  Map<String, dynamic> toApiJson() {
    return {
      'trackId': trackId,
      'position': position,
    };
  }

  factory PlaylistItem.fromApiJson(Map<String, dynamic> json) {
    return PlaylistItem(
      trackId: json['trackId'] as int,
      position: json['position'] as int,
      addedAt: json['addedAt'] != null
          ? DateTime.parse(json['addedAt'] as String)
          : null,
      track: json['track'] != null
          ? Track.fromJson(json['track'] as Map<String, dynamic>)
          : null,
    );
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
  
    return other is PlaylistItem &&
        other.trackId == trackId &&
        other.position == position &&
        other.addedAt == addedAt &&
        other.track == track;
  }

  @override
  int get hashCode {
    return trackId.hashCode ^
        position.hashCode ^
        addedAt.hashCode ^
        track.hashCode;
  }
}

class PlaylistListResponse {
  final List<Playlist> items;
  final int total;
  final int page;
  final int limit;

  PlaylistListResponse({
    required this.items,
    required this.total,
    required this.page,
    required this.limit,
  });

  factory PlaylistListResponse.fromJson(Map<String, dynamic> json) {
    return PlaylistListResponse(
      items: (json['items'] as List<dynamic>)
          .map((e) => Playlist.fromApiJson(e as Map<String, dynamic>))
          .toList(),
      total: json['total'] as int,
      page: json['page'] as int,
      limit: json['limit'] as int,
    );
  }
}
