import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import '../constants/app_constants.dart';
import '../../shared/models/ingest_job.dart';
import '../../shared/models/playlist.dart';
import '../../shared/models/track.dart';
import '../../shared/models/user.dart';

class ApiService {
  ApiService({http.Client? client, String? apiBase})
    : _client = client ?? http.Client(),
      _apiBase = (apiBase ?? AppConstants.apiBase).replaceFirst(
        RegExp(r'/+$'),
        '',
      );

  final http.Client _client;
  final String _apiBase;
  
  static const String _accessTokenKey = 'accessToken';
  static const String _refreshTokenKey = 'refreshToken';
  
  String? _accessToken;
  String? _refreshToken;
  User? _currentUser;

  User? get currentUser => _currentUser;
  bool get isAuthenticated => _accessToken != null;

  Future<void> init() async {
    final prefs = await SharedPreferences.getInstance();
    _accessToken = prefs.getString(_accessTokenKey);
    _refreshToken = prefs.getString(_refreshTokenKey);
    
    if (_accessToken != null) {
      try {
        await fetchCurrentUser();
      } catch (e) {
        print('Failed to fetch current user on init: $e');
        // Token might be expired, try refresh or logout?
        // For now, just clear if it fails hard (401)
      }
    }
  }

  Future<void> _saveTokens(String accessToken, String refreshToken) async {
    _accessToken = accessToken;
    _refreshToken = refreshToken;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_accessTokenKey, accessToken);
    await prefs.setString(_refreshTokenKey, refreshToken);
  }

  Future<void> _clearTokens() async {
    _accessToken = null;
    _refreshToken = null;
    _currentUser = null;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_accessTokenKey);
    await prefs.remove(_refreshTokenKey);
  }

  Uri _makeUri(String path, [Map<String, String>? query]) {
    final uri = Uri.parse('$_apiBase$path');
    return uri.replace(queryParameters: query);
  }

  Map<String, String> _getHeaders([Map<String, String>? extra]) {
    final headers = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
    
    if (_accessToken != null) {
      headers['Authorization'] = 'Bearer $_accessToken';
    }
    
    if (extra != null) {
      headers.addAll(extra);
    }
    
    return headers;
  }

  dynamic _handleResponse(http.Response response) {
    print('📡 API Response: ${response.statusCode} for ${response.request?.url}');
    
    if (response.statusCode >= 200 && response.statusCode < 300) {
      if (response.body.isEmpty) return null;
      
      try {
        final json = jsonDecode(response.body);
        
        // Handle wrapped response { success: true, data: ... }
        if (json is Map<String, dynamic> && json.containsKey('success') && json.containsKey('data')) {
          if (json['success'] == true) {
            return json['data'];
          } else {
             throw ApiException(json['error']?['message'] ?? 'API Error');
          }
        }
        
        // Handle unwrapped response (legacy/mixed)
        return json;
      } catch (e) {
        print('❌ JSON parsing error: $e');
        throw ApiException('Failed to parse response: $e');
      }
    } else if (response.statusCode == 401) {
      // TODO: Handle token refresh
      _clearTokens();
      throw ApiException('Unauthorized');
    }
    
    throw ApiException('Request failed (${response.statusCode}): ${response.body}');
  }

  // Auth API
  Future<User> login(String username, String password) async {
    final response = await _client.post(
      _makeUri('/auth/login'),
      headers: _getHeaders(),
      body: jsonEncode({'emailOrUsername': username, 'password': password}),
    );

    final data = _handleResponse(response);
    final user = User.fromJson(data['user']);
    final accessToken = data['accessToken'];
    final refreshToken = data['refreshToken'];
    
    await _saveTokens(accessToken, refreshToken);
    _currentUser = user;
    
    return user;
  }

  Future<void> logout() async {
    if (_refreshToken != null) {
      try {
        await _client.post(
          _makeUri('/auth/logout'),
          headers: _getHeaders(),
          body: jsonEncode({'refreshToken': _refreshToken}),
        );
      } catch (e) {
        // Ignore error on logout
      }
    }
    await _clearTokens();
  }

  Future<User> fetchCurrentUser() async {
    final response = await _client.get(
      _makeUri('/auth/me'),
      headers: _getHeaders(),
    );
    final data = _handleResponse(response);
    _currentUser = User.fromJson(data['user']);
    return _currentUser!;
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

    final response = await _client.get(uri, headers: _getHeaders());
    final data = _handleResponse(response);
    
    return TrackListResponse.fromJson(data);
  }

  // Playlist API
  Future<PlaylistListResponse> fetchPlaylists({
    int limit = 50,
    int page = 1,
  }) async {
    final query = <String, String>{'limit': '$limit', 'page': '$page'};

    final response = await _client.get(_makeUri('/playlists', query), headers: _getHeaders());
    final data = _handleResponse(response);
    
    return PlaylistListResponse.fromJson(data);
  }

  Future<Playlist> getPlaylist(int id) async {
    final response = await _client.get(_makeUri('/playlists/$id'), headers: _getHeaders());
    final data = _handleResponse(response);
    return Playlist.fromApiJson(data);
  }

  Future<List<PlaylistItem>> getPlaylistTracks(int id) async {
    final response = await _client.get(_makeUri('/playlists/$id/tracks'), headers: _getHeaders());
    final data = _handleResponse(response);
    
    // data is { playlist: ..., tracks: [...] } or just [...]?
    // Based on playlists.ts: data: { playlist, tracks }
    // But getPlaylistTracks returns { playlist, tracks: any[] }
    
    // Wait, playlists.ts:
    // res.json({ success: true, data: { playlist, tracks } })
    
    // So data here is { playlist: ..., tracks: [...] }
    
    if (data is Map<String, dynamic> && data.containsKey('tracks')) {
       final items = data['tracks'] as List<dynamic>;
       return items
          .map((item) => PlaylistItem.fromApiJson(item as Map<String, dynamic>))
          .toList();
    } else if (data is List) {
       // Fallback if it returns list
       return data
          .map((item) => PlaylistItem.fromApiJson(item as Map<String, dynamic>))
          .toList();
    }
    
    return [];
  }

  Future<Playlist> createPlaylist(String title, {String? description}) async {
    final response = await _client.post(
      _makeUri('/playlists'),
      headers: _getHeaders(),
      body: jsonEncode({'title': title, 'description': description}),
    );
    final data = _handleResponse(response);
    return Playlist.fromApiJson(data);
  }

  Future<Playlist> updatePlaylist(
    int id,
    String title, {
    String? description,
  }) async {
    final response = await _client.patch( // Changed to PATCH to match API
      _makeUri('/playlists/$id'),
      headers: _getHeaders(),
      body: jsonEncode({'title': title, 'description': description}),
    );
    final data = _handleResponse(response);
    return Playlist.fromApiJson(data);
  }

  Future<void> deletePlaylist(int id) async {
    final response = await _client.delete(_makeUri('/playlists/$id'), headers: _getHeaders());
    _handleResponse(response);
  }

  Future<void> addTrackToPlaylist(int playlistId, int trackId) async {
    final response = await _client.post(
      _makeUri('/playlists/$playlistId/tracks'),
      headers: _getHeaders(),
      body: jsonEncode({'trackId': trackId}),
    );
    _handleResponse(response);
  }

  Future<void> removeTrackFromPlaylist(int playlistId, int trackId) async {
    final response = await _client.delete(
      _makeUri('/playlists/$playlistId/tracks/$trackId'),
      headers: _getHeaders(),
    );
    _handleResponse(response);
  }

  // Ingestion API
  Future<IngestionJobListResponse> fetchIngestionJobs({
    int limit = 20,
    int page = 1,
  }) async {
    final response = await _client.get(
      _makeUri('/ingest/jobs', {'limit': '$limit', 'page': '$page'}),
      headers: _getHeaders(),
    );
    final data = _handleResponse(response);
    return IngestionJobListResponse.fromJson(data);
  }

  Future<String?> uploadLocalTrack({
    required String filePath,
    String? title,
  }) async {
    final request = http.MultipartRequest('POST', _makeUri('/ingest/upload'));
    request.headers.addAll(_getHeaders()); // Add auth headers

    final file = await http.MultipartFile.fromPath('file', filePath);
    request.files.add(file);

    if (title != null && title.isNotEmpty) {
      request.fields['title'] = title;
    }

    final streamedResponse = await _client.send(request);
    final response = await http.Response.fromStream(streamedResponse);
    final data = _handleResponse(response);
    
    return data['jobId']?.toString();
  }

  Future<String?> ingestExternalLink({
    required String url,
    String? title,
    String? note,
    String license = 'personal',
  }) async {
    final response = await _client.post(
      _makeUri('/ingest/link'),
      headers: _getHeaders(),
      body: jsonEncode({
        'url': url,
        if (title != null && title.isNotEmpty) 'title': title,
        if (note != null && note.isNotEmpty) 'note': note,
        'license': license,
      }),
    );

    final data = _handleResponse(response);
    if (data == null) return null;
    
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
