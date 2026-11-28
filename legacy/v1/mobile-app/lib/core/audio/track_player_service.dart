import 'dart:async';

import 'package:audio_service/audio_service.dart';
import 'package:flutter/foundation.dart';
import 'package:just_audio/just_audio.dart';
import 'package:just_audio_background/just_audio_background.dart';
import 'package:rxdart/rxdart.dart';

import '../../shared/models/track.dart';
import 'background_audio_handler.dart';

class ProgressState {
  final Duration current;
  final Duration buffered;
  final Duration total;

  ProgressState({
    required this.current,
    required this.buffered,
    required this.total,
  });
}

class TrackPlayerService {
  TrackPlayerService() {
    _init();
  }

  final AudioPlayer _player = AudioPlayer();
  BackgroundAudioHandler? _backgroundHandler;
  final BehaviorSubject<List<Track>> _playlistSubject = BehaviorSubject.seeded([]);
  final String _mediaBase = const String.fromEnvironment(
    'MEDIA_BASE',
    defaultValue: 'https://api-be-music.thaonv.site',
  );
  
  Stream<ProgressState> get progressStateStream =>
      Rx.combineLatest3<Duration, Duration, Duration?, ProgressState>(
        _player.positionStream,
        _player.bufferedPositionStream,
        _player.durationStream,
        (position, bufferedPosition, duration) => ProgressState(
          current: position,
          buffered: bufferedPosition,
          total: duration ?? Duration.zero,
        ),
      );

  Stream<PlayerState> get playerStateStream => _player.playerStateStream;
  
  bool get shuffleModeEnabled => _player.shuffleModeEnabled;
  LoopMode get loopMode => _player.loopMode;
  Stream<double> get volumeStream => _player.volumeStream;
  Stream<double> get speedStream => _player.speedStream;
  
  List<Track> get queue => _playlistSubject.value;
  
  ValueStream<List<Track>> get playlistStream => _playlistSubject.stream;
  
  BehaviorSubject<int?> currentIndexStream = BehaviorSubject.seeded(null);
  
  AudioPlayer get player => _player;
  
  List<Track> get playlist => _playlistSubject.value;
  
  Track? get currentTrack => currentIndexStream.value != null && 
                           currentIndexStream.value! < playlist.length ? 
                           playlist[currentIndexStream.value!] : null;

  Future<void> _init() async {
    // Initialize background audio handler
    _backgroundHandler = BackgroundAudioHandler(this);
    
    // Set up background audio handling
    _player.playbackEventStream.listen((event) {}, onError: (Object e, StackTrace st) {
      if (e is PlayerException) {
        debugPrint('Error code: ${e.code}');
        debugPrint('Error message: ${e.message}');
      } else {
        debugPrint('An error occurred: $e');
      }
    });
    
    // Listen for index changes
    _player.currentIndexStream.listen((index) {
      if (index != null) {
        currentIndexStream.add(index);
      }
    });
  }

  Future<void> setPlaylist(List<Track> tracks, {int initialIndex = 0}) async {
    if (tracks.isEmpty) return;
    
    _playlistSubject.add(tracks);
    
    final audioSource = ConcatenatingAudioSource(
      children: tracks.map((track) => _createAudioSource(track)).toList(),
    );
    
    await _player.setAudioSource(audioSource, initialIndex: initialIndex);
    // Explicitly update currentIndexStream
    currentIndexStream.add(initialIndex);
    print('🎵 TrackPlayerService: Set playlist with ${tracks.length} tracks, playing index $initialIndex');
  }
  
  Future<void> addTrack(Track track) async {
    final currentTracks = List<Track>.from(_playlistSubject.value);
    currentTracks.add(track);
    _playlistSubject.add(currentTracks);
    
    final audioSource = _createAudioSource(track);
    if (_player.audioSource is ConcatenatingAudioSource) {
      await (_player.audioSource as ConcatenatingAudioSource).add(audioSource);
    }
  }
  
  Future<void> removeTrack(int index) async {
    if (index < 0 || index >= _playlistSubject.value.length) return;
    
    final currentTracks = List<Track>.from(_playlistSubject.value);
    currentTracks.removeAt(index);
    _playlistSubject.add(currentTracks);
    
    if (_player.audioSource is ConcatenatingAudioSource) {
      await (_player.audioSource as ConcatenatingAudioSource).removeAt(index);
    }
  }
  
  Future<void> moveTrack(int currentIndex, int newIndex) async {
    if (currentIndex < 0 || currentIndex >= _playlistSubject.value.length ||
        newIndex < 0 || newIndex >= _playlistSubject.value.length) {
      return;
    }
    
    final currentTracks = List<Track>.from(_playlistSubject.value);
    final track = currentTracks.removeAt(currentIndex);
    currentTracks.insert(newIndex, track);
    _playlistSubject.add(currentTracks);
    
    if (_player.audioSource is ConcatenatingAudioSource) {
      await (_player.audioSource as ConcatenatingAudioSource).move(currentIndex, newIndex);
    }
  }
  
  Future<void> playTrack(Track track) async {
    final currentTracks = List<Track>.from(_playlistSubject.value);
    final index = currentTracks.indexWhere((t) => t.id == track.id);
    
    int targetIndex;
    
    if (index != -1) {
      // Track is already in playlist, just skip to it
      targetIndex = index;
      await _player.seek(Duration.zero, index: index);
      await _player.play();
    } else {
      // Add track to playlist and play it
      currentTracks.add(track);
      _playlistSubject.add(currentTracks);
      targetIndex = currentTracks.length - 1;
      
      if (_player.audioSource == null) {
        await setPlaylist(currentTracks, initialIndex: targetIndex);
      } else {
        final audioSource = _createAudioSource(track);
        if (_player.audioSource is ConcatenatingAudioSource) {
          await (_player.audioSource as ConcatenatingAudioSource).add(audioSource);
        }
        await _player.seek(Duration.zero, index: targetIndex);
      }
      
      await _player.play();
    }
    
    // Explicitly update currentIndexStream to ensure UI updates
    currentIndexStream.add(targetIndex);
    print('🎵 TrackPlayerService: Playing track ${track.id} at index $targetIndex');
  }
  
  AudioSource _createAudioSource(Track track) {
    // Create audio source based on track type
    if (track.playback?.type == 'hls') {
      final url = _resolveMediaUrl(track.playback!.url);
      return HlsAudioSource(
        Uri.parse(url),
        tag: MediaItem(
          id: track.id.toString(),
          title: track.title,
          artist: track.artists.map((a) => a.name).join(', '),
          album: track.albumTitle ?? 'Unknown Album',
          duration: Duration(seconds: track.durationSec ?? 0),
          artUri: track.albumCoverUrl != null ? Uri.parse(track.albumCoverUrl!) : null,
        ),
      );
    } else if (track.playback?.url.startsWith('file:') == true) {
      // Local file
      return AudioSource.file(
        track.playback!.url.replaceFirst('file://', ''),
        tag: MediaItem(
          id: track.id.toString(),
          title: track.title,
          artist: track.artists.map((a) => a.name).join(', '),
          album: track.albumTitle ?? 'Unknown Album',
          duration: Duration(seconds: track.durationSec ?? 0),
        ),
      );
    } else {
      // Regular audio source
      final url = _resolveMediaUrl(track.playback?.url ?? '');
      return AudioSource.uri(
        Uri.parse(url),
        tag: MediaItem(
          id: track.id.toString(),
          title: track.title,
          artist: track.artists.map((a) => a.name).join(', '),
          album: track.albumTitle ?? 'Unknown Album',
          duration: Duration(seconds: track.durationSec ?? 0),
          artUri: track.albumCoverUrl != null ? Uri.parse(track.albumCoverUrl!) : null,
        ),
      );
    }
  }
  
  String _resolveMediaUrl(String url) {
    if (url.startsWith('http')) return url;
    if (url.startsWith('file:')) return url;
    
    final base = _mediaBase.replaceFirst(RegExp(r'/+$'), '');
    if (!url.startsWith('/')) {
      return '$base/$url';
    }
    return '$base$url';
  }
  
  Future<void> play() => _player.play();
  
  Future<void> pause() => _player.pause();
  
  Future<void> stop() => _player.stop();
  
  Future<void> previous() async {
    await _player.seekToPrevious();
  }

  Future<void> next() async {
    await _player.seekToNext();
  }

  Future<void> setShuffleModeEnabled(bool enabled) async {
    await _player.setShuffleModeEnabled(enabled);
  }

  Future<void> setLoopMode(LoopMode mode) async {
    await _player.setLoopMode(mode);
  }

  Future<void> setVolume(double volume) async {
    await _player.setVolume(volume);
  }

  Future<void> setSpeed(double speed) async {
    await _player.setSpeed(speed);
  }

  Future<void> seek(Duration position) => _player.seek(position);
  
  Future<void> skipToNext() => _player.seekToNext();
  
  Future<void> skipToPrevious() => _player.seekToPrevious();
  
  Future<void> dispose() async {
    await _backgroundHandler?.stop();
    await _player.dispose();
    await _playlistSubject.close();
    await currentIndexStream.close();
  }
}
