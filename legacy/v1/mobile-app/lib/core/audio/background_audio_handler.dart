import 'package:audio_service/audio_service.dart';
import 'package:just_audio/just_audio.dart';

import '../../shared/models/track.dart';
import '../../core/audio/track_player_service.dart';

class BackgroundAudioHandler extends BaseAudioHandler {
  BackgroundAudioHandler(this._playerService) {
    _init();
  }

  final TrackPlayerService _playerService;

  void _init() {
    // Listen to player state changes and update media item
    _playerService.playerStateStream.listen((state) {
      final currentTrack = _playerService.currentTrack;
      if (currentTrack != null) {
        final newMediaItem = _createMediaItem(currentTrack);
        mediaItem.add(newMediaItem);
      }
    });

    // Listen to progress changes
    _playerService.progressStateStream.listen((progress) {
      playbackState.add(PlaybackState(
        controls: [
          MediaControl.skipToPrevious,
          MediaControl.play,
          MediaControl.pause,
          MediaControl.skipToNext,
          MediaControl.stop,
        ],
        systemActions: const {
          MediaAction.seek,
          MediaAction.seekForward,
          MediaAction.seekBackward,
        },
        androidCompactActionIndices: const [0, 1, 2],
        processingState: _getProcessingState(_playerService.player.processingState),
        playing: _playerService.player.playing,
        speed: _playerService.player.speed,
        bufferedPosition: progress.buffered,
      ));
    });
  }

  MediaItem _createMediaItem(Track track) {
    final artistNames = track.artists.map((artist) => artist.name).join(', ');
    return MediaItem(
      id: track.id.toString(),
      title: track.title,
      artist: artistNames.isEmpty ? null : artistNames,
      album: track.albumTitle,
      duration: track.durationSec != null
          ? Duration(seconds: track.durationSec!)
          : null,
      artUri: track.albumCoverUrl != null ? Uri.parse(track.albumCoverUrl!) : null,
      extras: {
        'trackId': track.id,
        'status': track.status,
        if (track.sourceType != null) 'sourceType': track.sourceType,
      },
    );
  }

  AudioProcessingState _getProcessingState(ProcessingState state) {
    switch (state) {
      case ProcessingState.idle:
        return AudioProcessingState.idle;
      case ProcessingState.loading:
        return AudioProcessingState.loading;
      case ProcessingState.buffering:
        return AudioProcessingState.buffering;
      case ProcessingState.ready:
        return AudioProcessingState.ready;
      case ProcessingState.completed:
        return AudioProcessingState.completed;
    }
  }

  @override
  Future<void> play() async {
    await _playerService.play();
  }

  @override
  Future<void> pause() async {
    await _playerService.pause();
  }

  @override
  Future<void> stop() async {
    await _playerService.stop();
  }

  @override
  Future<void> seek(Duration position) async {
    await _playerService.seek(position);
  }

  @override
  Future<void> skipToNext() async {
    await _playerService.skipToNext();
  }

  @override
  Future<void> skipToPrevious() async {
    await _playerService.skipToPrevious();
  }

  @override
  Future<void> setRepeatMode(AudioServiceRepeatMode repeatMode) async {
    LoopMode loopMode;
    switch (repeatMode) {
      case AudioServiceRepeatMode.none:
        loopMode = LoopMode.off;
        break;
      case AudioServiceRepeatMode.one:
        loopMode = LoopMode.one;
        break;
      case AudioServiceRepeatMode.all:
        loopMode = LoopMode.all;
        break;
      case AudioServiceRepeatMode.group:
        loopMode = LoopMode.all;
        break;
    }
    await _playerService.setLoopMode(loopMode);
  }

  @override
  Future<void> setShuffleMode(AudioServiceShuffleMode shuffleMode) async {
    await _playerService.setShuffleModeEnabled(shuffleMode == AudioServiceShuffleMode.all);
  }

  @override
  Future<void> setSpeed(double speed) async {
    await _playerService.setSpeed(speed);
  }

  @override
  Future<void> customAction(String name, [Map<String, dynamic>? extras]) async {
    switch (name) {
      case 'playTrack':
        if (extras != null && extras['track'] is Track) {
          await _playerService.playTrack(extras['track'] as Track);
        }
        break;
      default:
        super.customAction(name, extras);
    }
  }
}