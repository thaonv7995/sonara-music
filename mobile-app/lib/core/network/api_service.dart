import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

import '../constants/app_constants.dart';
import '../../shared/models/ingest_job.dart';
import '../../shared/models/playlist.dart';
import '../../shared/models/track.dart';

class ApiService {
  ApiService({http.Client? client, String? apiBase})
    : _client = client ?? http.Client(),
      _apiBase = (apiBase ?? AppConstants.apiBase).replaceFirst(
        RegExp(r'/+$'),
        '',
      );

  final http.Client _client;
  final String _apiBase;

  Uri _makeUri(String path, [Map<String, String>? query]) {
    final uri = Uri.parse('$_apiBase$path');
    return uri.replace(queryParameters: query);
  }

  // Tracks API
  Future<TrackListResponse> fetchTracks({
    int limit = 100,
    int page = 1,
    String? sortBy,
    String? sortOrder,
  }) async {
    final query = <String, String>{'limit': '$limit', 'page': '$page'};
    if (sortBy != null) query['sortBy'] = sortBy;
    if (sortOrder != null) query['sortOrder'] = sortOrder;

    final uri = _makeUri('/tracks', query);
    print('🔍 API Request: GET $uri');

    final response = await _client.get(
      uri,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
    );

    print('📡 API Response: ${response.statusCode}');
    print(
      '📄 Response Body: ${response.body.substring(0, response.body.length > 500 ? 500 : response.body.length)}...',
    );

    if (response.statusCode >= 200 && response.statusCode < 300) {
      try {
        final jsonData = jsonDecode(response.body) as Map<String, dynamic>;
        print('✅ JSON parsed successfully');
        final trackResponse = TrackListResponse.fromJson(jsonData);
        print(
          '📦 TrackListResponse: items=${trackResponse.items.length}, total=${trackResponse.total}',
        );
        return trackResponse;
      } catch (e, stackTrace) {
        print('❌ JSON parsing error: $e');
        print('❌ Stack trace: $stackTrace');
        throw ApiException('Failed to parse tracks response: $e');
      }
    }

    throw ApiException(
      'Failed to load tracks (${response.statusCode}): ${response.body}',
    );
  }

  // Playlist API
  Future<PlaylistListResponse> fetchPlaylists({
    int limit = 50,
    int page = 1,
  }) async {
    final query = <String, String>{'limit': '$limit', 'page': '$page'};

    final response = await _client.get(_makeUri('/playlists', query));

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return PlaylistListResponse.fromJson(
        jsonDecode(response.body) as Map<String, dynamic>,
      );
    }

    throw ApiException('Failed to load playlists (${response.statusCode})');
  }

  Future<Playlist> getPlaylist(int id) async {
    final response = await _client.get(_makeUri('/playlists/$id'));

    if (response.statusCode >= 200 && response.statusCode < 300) {
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      return Playlist.fromApiJson(data);
    }

    throw ApiException('Failed to load playlist (${response.statusCode})');
  }

  Future<List<PlaylistItem>> getPlaylistTracks(int id) async {
    final response = await _client.get(_makeUri('/playlists/$id/tracks'));

    if (response.statusCode >= 200 && response.statusCode < 300) {
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      final items = data['items'] as List<dynamic>;
      return items
          .map((item) => PlaylistItem.fromApiJson(item as Map<String, dynamic>))
          .toList();
    }

    throw ApiException(
      'Failed to load playlist tracks (${response.statusCode})',
    );
  }

  Future<Playlist> createPlaylist(String title, {String? description}) async {
    final response = await _client.post(
      _makeUri('/playlists'),
      headers: {HttpHeaders.contentTypeHeader: 'application/json'},
      body: jsonEncode({'title': title, 'description': description}),
    );

    if (response.statusCode >= 200 && response.statusCode < 300) {
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      return Playlist.fromApiJson(data);
    }

    throw ApiException('Failed to create playlist (${response.statusCode})');
  }

  Future<Playlist> updatePlaylist(
    int id,
    String title, {
    String? description,
  }) async {
    final response = await _client.put(
      _makeUri('/playlists/$id'),
      headers: {HttpHeaders.contentTypeHeader: 'application/json'},
      body: jsonEncode({'title': title, 'description': description}),
    );

    if (response.statusCode >= 200 && response.statusCode < 300) {
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      return Playlist.fromApiJson(data);
    }

    throw ApiException('Failed to update playlist (${response.statusCode})');
  }

  Future<void> deletePlaylist(int id) async {
    final response = await _client.delete(_makeUri('/playlists/$id'));

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return;
    }

    throw ApiException('Failed to delete playlist (${response.statusCode})');
  }

  Future<void> addTrackToPlaylist(int playlistId, int trackId) async {
    final response = await _client.post(
      _makeUri('/playlists/$playlistId/tracks'),
      headers: {HttpHeaders.contentTypeHeader: 'application/json'},
      body: jsonEncode({'trackId': trackId}),
    );

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return;
    }

    throw ApiException(
      'Failed to add track to playlist (${response.statusCode})',
    );
  }

  Future<void> removeTrackFromPlaylist(int playlistId, int trackId) async {
    final response = await _client.delete(
      _makeUri('/playlists/$playlistId/tracks/$trackId'),
    );

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return;
    }

    throw ApiException(
      'Failed to remove track from playlist (${response.statusCode})',
    );
  }

  // Ingestion API
  Future<IngestionJobListResponse> fetchIngestionJobs({
    int limit = 20,
    int page = 1,
  }) async {
    final response = await _client.get(
      _makeUri('/ingest/jobs', {'limit': '$limit', 'page': '$page'}),
    );

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return IngestionJobListResponse.fromJson(
        jsonDecode(response.body) as Map<String, dynamic>,
      );
    }

    throw ApiException(
      'Failed to load ingestion jobs (${response.statusCode})',
    );
  }

  Future<String?> uploadLocalTrack({
    required String filePath,
    String? title,
  }) async {
    final request = http.MultipartRequest('POST', _makeUri('/ingest/upload'));

    final file = await http.MultipartFile.fromPath('file', filePath);
    request.files.add(file);

    if (title != null && title.isNotEmpty) {
      request.fields['title'] = title;
    }

    final streamedResponse = await _client.send(request);
    final response = await http.Response.fromStream(streamedResponse);

    if (response.statusCode >= 200 && response.statusCode < 300) {
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      return data['jobId']?.toString();
    }

    throw ApiException('Upload failed (${response.statusCode})');
  }

  Future<String?> ingestExternalLink({
    required String url,
    String? title,
    String? note,
    String license = 'personal',
  }) async {
    final response = await _client.post(
      _makeUri('/ingest/link'),
      headers: {HttpHeaders.contentTypeHeader: 'application/json'},
      body: jsonEncode({
        'url': url,
        if (title != null && title.isNotEmpty) 'title': title,
        if (note != null && note.isNotEmpty) 'note': note,
        'license': license,
      }),
    );

    if (response.statusCode >= 200 && response.statusCode < 300) {
      if (response.body.isEmpty) return null;
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      final jobId = data['jobId'];
      final status = data['status'] as String?;
      final message = data['message'] ?? status;
      if (jobId != null) {
        if (status == 'already_queued') return 'Link already queued (#$jobId)';
        if (status == 'requeued') return 'Link requeued (#$jobId)';
        return 'Link queued (#$jobId)';
      }
      if (message is String) return message;
      return null;
    }

    throw ApiException('Link ingestion failed (${response.statusCode})');
  }

  void dispose() {
    _client.close();
  }
}

class ApiException implements Exception {
  final String message;
  ApiException(this.message);

  @override
  String toString() => 'ApiException: $message';
}
