import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:hive/hive.dart';
import 'package:path_provider/path_provider.dart';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:http/http.dart' as http;

import '../../shared/models/track.dart';

class OfflineTrack {
  final int id;
  final String title;
  final String artist;
  final String? album;
  final String localFilePath;
  final int durationSec;
  final DateTime downloadedAt;
  final String? coverPath;

  OfflineTrack({
    required this.id,
    required this.title,
    required this.artist,
    this.album,
    required this.localFilePath,
    required this.durationSec,
    required this.downloadedAt,
    this.coverPath,
  });

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'title': title,
      'artist': artist,
      'album': album,
      'localFilePath': localFilePath,
      'durationSec': durationSec,
      'downloadedAt': downloadedAt.toIso8601String(),
      'coverPath': coverPath,
    };
  }

  factory OfflineTrack.fromJson(Map<String, dynamic> json) {
    return OfflineTrack(
      id: json['id'] as int,
      title: json['title'] as String,
      artist: json['artist'] as String,
      album: json['album'] as String?,
      localFilePath: json['localFilePath'] as String,
      durationSec: json['durationSec'] as int,
      downloadedAt: DateTime.parse(json['downloadedAt'] as String),
      coverPath: json['coverPath'] as String?,
    );
  }

  Track toTrack() {
    return Track(
      id: id,
      title: title,
      artists: [TrackArtist(id: 0, name: artist)],
      albumTitle: album,
      durationSec: durationSec,
      status: 'ready',
      sourceType: 'offline',
      sourceRef: null,
      playback: TrackPlayback(
        type: 'file',
        url: 'file://$localFilePath',
      ),
      albumCoverUrl: coverPath != null ? 'file://$coverPath' : null,
    );
  }
}

enum DownloadStatus {
  queued,
  downloading,
  completed,
  failed,
  canceled,
}

class DownloadTask {
  final Track track;
  final String mediaUrl;
  final String? coverUrl;
  DownloadStatus status;
  double progress;
  String? error;
  Completer<OfflineTrack?> completer;

  DownloadTask({
    required this.track,
    required this.mediaUrl,
    this.coverUrl,
    this.status = DownloadStatus.queued,
    this.progress = 0.0,
    this.error,
  }) : completer = Completer<OfflineTrack?>();

  Future<OfflineTrack?> get future => completer.future;
}

class OfflineManager {
  static const String _boxName = 'offline_tracks';
  
  late Box<Map<dynamic, dynamic>> _box;
  final List<DownloadTask> _queue = [];
  bool _isProcessing = false;
  final _downloadStatusController = StreamController<List<DownloadTask>>.broadcast();
  final Connectivity _connectivity = Connectivity();
  StreamSubscription? _connectivitySubscription;
  bool _isOnline = true;
  
  Stream<List<DownloadTask>> get downloadStatusStream => _downloadStatusController.stream;
  
  List<DownloadTask> get downloadQueue => List.unmodifiable(_queue);
  
  bool get isOnline => _isOnline;

  OfflineManager() {
    _init();
  }

  Future<void> _init() async {
    // Initialize Hive
    final appDir = await getApplicationDocumentsDirectory();
    Hive.init(appDir.path);
    _box = await Hive.openBox<Map<dynamic, dynamic>>(_boxName);
    
    // Monitor connectivity
    _connectivitySubscription = _connectivity.onConnectivityChanged.listen((result) {
      _isOnline = result != ConnectivityResult.none;
      if (_isOnline && _queue.isNotEmpty && !_isProcessing) {
        _processQueue();
      }
    });
    
    // Check initial connectivity
    final connectivityResult = await _connectivity.checkConnectivity();
    _isOnline = connectivityResult != ConnectivityResult.none;
  }

  Future<List<OfflineTrack>> getAllTracks() async {
    final tracks = <OfflineTrack>[];
    
    for (final json in _box.values) {
      try {
        tracks.add(OfflineTrack.fromJson(Map<String, dynamic>.from(json)));
      } catch (e) {
        debugPrint('Error parsing offline track: $e');
      }
    }
    
    // Sort by most recently downloaded
    tracks.sort((a, b) => b.downloadedAt.compareTo(a.downloadedAt));
    
    return tracks;
  }

  Future<OfflineTrack?> getTrackById(int id) async {
    final json = _box.get(id.toString());
    if (json == null) return null;
    
    try {
      return OfflineTrack.fromJson(Map<String, dynamic>.from(json));
    } catch (e) {
      debugPrint('Error parsing offline track: $e');
      return null;
    }
  }

  Future<bool> isTrackDownloaded(int id) async {
    return _box.containsKey(id.toString());
  }

  Future<OfflineTrack?> downloadTrack(Track track, String mediaUrl, {String? coverUrl}) async {
    if (await isTrackDownloaded(track.id)) {
      return getTrackById(track.id);
    }
    
    final task = DownloadTask(
      track: track,
      mediaUrl: mediaUrl,
      coverUrl: coverUrl,
    );
    
    _queue.add(task);
    _downloadStatusController.add(_queue);
    
    if (_isOnline && !_isProcessing) {
      _processQueue();
    }
    
    return task.future;
  }

  Future<void> _processQueue() async {
    if (_queue.isEmpty || _isProcessing || !_isOnline) return;
    
    _isProcessing = true;
    final task = _queue.first;
    task.status = DownloadStatus.downloading;
    _downloadStatusController.add(_queue);
    
    try {
      // Create directory for offline tracks
      final appDir = await getApplicationDocumentsDirectory();
      final offlineDir = Directory('${appDir.path}/offline_tracks');
      if (!await offlineDir.exists()) {
        await offlineDir.create(recursive: true);
      }
      
      // Download audio file
      final trackId = task.track.id;
      final audioFileName = '$trackId.m3u8';
      final audioFilePath = '${offlineDir.path}/$audioFileName';
      
      final audioFile = File(audioFilePath);
      final audioResponse = await http.get(Uri.parse(task.mediaUrl));
      
      if (audioResponse.statusCode != 200) {
        throw Exception('Failed to download audio: ${audioResponse.statusCode}');
      }
      
      await audioFile.writeAsBytes(audioResponse.bodyBytes);
      task.progress = 0.7;
      _downloadStatusController.add(_queue);
      
      // Download cover image if available
      String? coverPath;
      if (task.coverUrl != null) {
        try {
          final coverFileName = '$trackId.jpg';
          coverPath = '${offlineDir.path}/$coverFileName';
          
          final coverFile = File(coverPath);
          final coverResponse = await http.get(Uri.parse(task.coverUrl!));
          
          if (coverResponse.statusCode == 200) {
            await coverFile.writeAsBytes(coverResponse.bodyBytes);
          } else {
            coverPath = null;
          }
        } catch (e) {
          debugPrint('Error downloading cover: $e');
          coverPath = null;
        }
      }
      
      task.progress = 0.9;
      _downloadStatusController.add(_queue);
      
      // Create offline track record
      final offlineTrack = OfflineTrack(
        id: trackId,
        title: task.track.title,
        artist: task.track.artists.map((a) => a.name).join(', '),
        album: task.track.albumTitle,
        localFilePath: audioFilePath,
        durationSec: task.track.durationSec ?? 0,
        downloadedAt: DateTime.now(),
        coverPath: coverPath,
      );
      
      // Save to Hive
      await _box.put(trackId.toString(), offlineTrack.toJson());
      
      task.status = DownloadStatus.completed;
      task.progress = 1.0;
      _downloadStatusController.add(_queue);
      
      task.completer.complete(offlineTrack);
    } catch (e) {
      debugPrint('Download error: $e');
      task.status = DownloadStatus.failed;
      task.error = e.toString();
      task.completer.complete(null);
      _downloadStatusController.add(_queue);
    } finally {
      _queue.removeAt(0);
      _isProcessing = false;
      
      // Process next item in queue
      if (_queue.isNotEmpty) {
        _processQueue();
      }
    }
  }

  Future<void> cancelDownload(int trackId) async {
    final index = _queue.indexWhere((task) => task.track.id == trackId);
    if (index == -1) return;
    
    final task = _queue[index];
    if (task.status == DownloadStatus.queued || task.status == DownloadStatus.downloading) {
      task.status = DownloadStatus.canceled;
      task.completer.complete(null);
      _queue.removeAt(index);
      _downloadStatusController.add(_queue);
    }
  }

  Future<void> deleteTrack(int trackId) async {
    final offlineTrack = await getTrackById(trackId);
    if (offlineTrack == null) return;
    
    // Delete audio file
    try {
      final audioFile = File(offlineTrack.localFilePath);
      if (await audioFile.exists()) {
        await audioFile.delete();
      }
    } catch (e) {
      debugPrint('Error deleting audio file: $e');
    }
    
    // Delete cover file
    if (offlineTrack.coverPath != null) {
      try {
        final coverFile = File(offlineTrack.coverPath!);
        if (await coverFile.exists()) {
          await coverFile.delete();
        }
      } catch (e) {
        debugPrint('Error deleting cover file: $e');
      }
    }
    
    // Remove from Hive
    await _box.delete(trackId.toString());
  }

  Future<void> dispose() async {
    await _downloadStatusController.close();
    await _connectivitySubscription?.cancel();
    await _box.close();
  }
}
