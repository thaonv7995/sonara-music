import 'package:flutter/material.dart';
import 'package:audio_video_progress_bar/audio_video_progress_bar.dart';
import 'package:just_audio/just_audio.dart';
import 'package:flutter_animate/flutter_animate.dart';

import '../../core/audio/track_player_service.dart';

class PlayerControls extends StatelessWidget {
  final TrackPlayerService playerService;
  final bool showProgressBar;
  final bool miniPlayer;

  const PlayerControls({
    super.key,
    required this.playerService,
    this.showProgressBar = true,
    this.miniPlayer = false,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (showProgressBar) _buildProgressBar(),
        const SizedBox(height: 8),
        _buildControls(context),
      ],
    );
  }

  Widget _buildProgressBar() {
    return StreamBuilder<ProgressState>(
      stream: playerService.progressStateStream,
      builder: (context, snapshot) {
        final progressState = snapshot.data;
        final position = progressState?.current ?? Duration.zero;
        final buffered = progressState?.buffered ?? Duration.zero;
        final total = progressState?.total ?? Duration.zero;

        return ProgressBar(
          progress: position,
          buffered: buffered,
          total: total,
          onSeek: playerService.seek,
          barHeight: 4,
          baseBarColor: Colors.grey[600],
          bufferedBarColor: Colors.grey[400],
          progressBarColor: Theme.of(context).colorScheme.primary,
          thumbColor: Theme.of(context).colorScheme.primary,
          thumbGlowColor: Theme.of(context).colorScheme.primary.withValues(alpha: 0.3),
          timeLabelTextStyle: TextStyle(
            color: Colors.white.withValues(alpha: 0.9),
            fontWeight: FontWeight.w600,
            fontSize: 12,
          ),
          timeLabelPadding: 4,
        );
      },
    );
  }

  Widget _buildControls(BuildContext context) {
    return StreamBuilder<PlayerState>(
      stream: playerService.playerStateStream,
      builder: (context, snapshot) {
        final playerState = snapshot.data;
        final processingState = playerState?.processingState;
        final playing = playerState?.playing ?? false;

        return Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            if (!miniPlayer) ...[
              _buildShuffleButton(),
              const SizedBox(width: 12),
              _buildPreviousButton(),
              const SizedBox(width: 8),
            ],
            _buildPlayPauseButton(context, playing, processingState),
            const SizedBox(width: 8),
            _buildNextButton(),
            if (!miniPlayer) ...[
              const SizedBox(width: 12),
              _buildRepeatButton(),
            ],
          ],
        );
      },
    );
  }

  Widget _buildPreviousButton() {
    return StreamBuilder<SequenceState?>(
      stream: playerService.player.sequenceStateStream,
      builder: (context, snapshot) {
        final currentIndex = snapshot.data?.currentIndex ?? 0;
        final hasPrevious = currentIndex > 0;
        return IconButton(
          icon: const Icon(Icons.skip_previous_rounded),
          iconSize: miniPlayer ? 32 : 40,
          color: hasPrevious ? Colors.white : Colors.white.withValues(alpha: 0.3),
          onPressed: hasPrevious ? playerService.skipToPrevious : null,
        );
      },
    );
  }

  Widget _buildNextButton() {
    return StreamBuilder<SequenceState?>(
      stream: playerService.player.sequenceStateStream,
      builder: (context, snapshot) {
        final currentIndex = snapshot.data?.currentIndex ?? 0;
        final effectiveSequenceLength = snapshot.data?.effectiveSequence.length ?? 0;
        final hasNext = currentIndex < effectiveSequenceLength - 1;
        return IconButton(
          icon: const Icon(Icons.skip_next_rounded),
          iconSize: miniPlayer ? 32 : 40,
          color: hasNext ? Colors.white : Colors.white.withValues(alpha: 0.3),
          onPressed: hasNext ? playerService.skipToNext : null,
        );
      },
    );
  }

  Widget _buildPlayPauseButton(
    BuildContext context,
    bool playing,
    ProcessingState? processingState,
  ) {
    if (processingState == ProcessingState.loading ||
        processingState == ProcessingState.buffering) {
      return Container(
        margin: const EdgeInsets.all(8),
        width: miniPlayer ? 48 : 64,
        height: miniPlayer ? 48 : 64,
        child: CircularProgressIndicator(
          valueColor: AlwaysStoppedAnimation<Color>(
            Theme.of(context).colorScheme.primary,
          ),
        ),
      );
    } else if (playing) {
      return IconButton(
        icon: const Icon(Icons.pause_rounded),
        iconSize: miniPlayer ? 48 : 64,
        color: Colors.white,
        onPressed: playerService.pause,
      ).animate(onPlay: (controller) => controller.repeat())
        .shimmer(duration: 2.seconds, color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.3));
    } else {
      return IconButton(
        icon: const Icon(Icons.play_arrow_rounded),
        iconSize: miniPlayer ? 48 : 64,
        color: Colors.white,
        onPressed: playerService.play,
      );
    }
  }

  Widget _buildShuffleButton() {
    return StreamBuilder<bool>(
      stream: playerService.player.shuffleModeEnabledStream,
      builder: (context, snapshot) {
        final shuffleModeEnabled = snapshot.data ?? false;
        return IconButton(
          icon: Icon(
            Icons.shuffle_rounded,
            color: shuffleModeEnabled
                ? Theme.of(context).colorScheme.primary
                : Colors.white,
          ),
          iconSize: 24,
          onPressed: () {
            playerService.setShuffleModeEnabled(!shuffleModeEnabled);
          },
        );
      },
    );
  }

  Widget _buildRepeatButton() {
    return StreamBuilder<LoopMode>(
      stream: playerService.player.loopModeStream,
      builder: (context, snapshot) {
        final loopMode = snapshot.data ?? LoopMode.off;
        final icons = [
          Icons.repeat_rounded,
          Icons.repeat_rounded,
          Icons.repeat_one_rounded,
        ];
        final colors = [
          Colors.white,
          Theme.of(context).colorScheme.primary,
          Theme.of(context).colorScheme.primary,
        ];
        return IconButton(
          icon: Icon(
            icons[loopMode.index],
            color: colors[loopMode.index],
          ),
          iconSize: 24,
          onPressed: () {
            playerService.setLoopMode(LoopMode.values[
              (loopMode.index + 1) % LoopMode.values.length
            ]);
          },
        );
      },
    );
  }
}
