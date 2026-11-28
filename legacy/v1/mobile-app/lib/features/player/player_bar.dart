import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:just_audio/just_audio.dart';

import '../../core/audio/track_player_service.dart';

class PlayerBar extends StatelessWidget {
  const PlayerBar({super.key});

  @override
  Widget build(BuildContext context) {
    final playerService = context.watch<TrackPlayerService>();

    return Container(
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            Color(0xFF0A0D14),
            Color(0xFF111722),
          ],
        ),
        borderRadius: const BorderRadius.only(
          topLeft: Radius.circular(28),
          topRight: Radius.circular(28),
        ),
        border: const Border(
          top: BorderSide(
            color: Color(0xFF334155),
            width: 1,
          ),
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.4),
            offset: const Offset(0, -8),
            blurRadius: 24,
          ),
        ],
      ),
      padding: const EdgeInsets.fromLTRB(24, 20, 24, 28),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          StreamBuilder<int?>(
            stream: playerService.currentIndexStream,
            builder: (context, snapshot) {
              final current = playerService.currentTrack;
              return Row(
                children: [
                  Container(
                    width: 56,
                    height: 56,
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        colors: [Color(0xFF67BBFF), Color(0xFF4A90E2)],
                      ),
                      borderRadius: BorderRadius.circular(16),
                      boxShadow: [
                        BoxShadow(
                          color: const Color(0xFF67BBFF).withValues(alpha: 0.3),
                          blurRadius: 12,
                          offset: const Offset(0, 4),
                        ),
                      ],
                    ),
                    child: Center(
                      child: Text(
                        _initials(current?.title ?? '♪'),
                        style: const TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w700,
                          color: Color(0xFF0A0D14),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 20),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          current?.title ?? 'Nothing playing',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFFF1F5F9),
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          current == null
                              ? 'Select a track to start playback'
                              : current.artists.map((artist) => artist.name).join(', '),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: Color(0xFF94A3B8),
                            fontSize: 14,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              );
            },
          ),
          const SizedBox(height: 20),
          StreamBuilder<ProgressState>(
            stream: playerService.progressStateStream,
            builder: (context, snapshot) {
              final current = snapshot.data?.current ?? Duration.zero;
              final total = snapshot.data?.total ?? Duration.zero;
              final sliderValue = total.inMilliseconds <= 0
                  ? 0.0
                  : (current.inMilliseconds / total.inMilliseconds).clamp(0.0, 1.0);
              return Row(
                children: [
                  SizedBox(
                    width: 48,
                    child: Text(
                      _formatTime(current.inSeconds.toDouble()),
                      style: const TextStyle(
                        fontFeatures: [FontFeature.tabularFigures()],
                        color: Color(0xFF94A3B8),
                        fontSize: 12,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                  Expanded(
                    child: SliderTheme(
                      data: SliderTheme.of(context).copyWith(
                        activeTrackColor: const Color(0xFF67BBFF),
                        inactiveTrackColor: const Color(0xFF334155),
                        thumbColor: const Color(0xFF67BBFF),
                        overlayColor: const Color(0xFF67BBFF).withValues(alpha: 0.2),
                        trackHeight: 4,
                        thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 8),
                      ),
                      child: Slider(
                        value: sliderValue.isNaN ? 0 : sliderValue,
                        onChanged: (value) {
                          if (total > Duration.zero) {
                            final target = Duration(
                                milliseconds:
                                    (total.inMilliseconds * value).round());
                            playerService.seek(target);
                          }
                        },
                      ),
                    ),
                  ),
                  SizedBox(
                    width: 48,
                    child: Text(
                      _formatTime(total.inSeconds.toDouble()),
                      textAlign: TextAlign.end,
                      style: const TextStyle(
                        fontFeatures: [FontFeature.tabularFigures()],
                        color: Color(0xFF94A3B8),
                        fontSize: 12,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                ],
              );
            },
          ),
          const SizedBox(height: 20),
          StreamBuilder<SequenceState?>(
            stream: playerService.player.sequenceStateStream,
            builder: (context, seqSnapshot) {
              final sequence = seqSnapshot.data;
              final currentIndex = sequence?.currentIndex ?? 0;
              final length = sequence?.effectiveSequence.length ?? 0;
              final hasPrevious = currentIndex > 0;
              final hasNext = currentIndex < length - 1;
              return StreamBuilder<PlayerState>(
                stream: playerService.playerStateStream,
                builder: (context, stateSnapshot) {
                  final playerState = stateSnapshot.data;
                  final processing = playerState?.processingState;
                  final isBuffering = processing == ProcessingState.loading ||
                      processing == ProcessingState.buffering;
                  final isPlaying = playerState?.playing ?? false;
                  final hasCurrent = playerService.currentTrack != null;
                  return Row(
                    mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                    children: [
                      Container(
                        decoration: BoxDecoration(
                          color: const Color(0xFF1E293B),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(
                            color: const Color(0xFF334155),
                            width: 1,
                          ),
                        ),
                        child: IconButton(
                          tooltip: 'Previous',
                          onPressed: hasPrevious ? playerService.skipToPrevious : null,
                          icon: const Icon(Icons.skip_previous_rounded),
                          color: hasPrevious ? const Color(0xFF67BBFF) : const Color(0xFF64748B),
                        ),
                      ),
                      Container(
                        decoration: BoxDecoration(
                          gradient: const LinearGradient(
                            colors: [Color(0xFF67BBFF), Color(0xFF4A90E2)],
                          ),
                          borderRadius: BorderRadius.circular(20),
                          boxShadow: [
                            BoxShadow(
                              color: const Color(0xFF67BBFF).withValues(alpha: 0.4),
                              blurRadius: 16,
                              offset: const Offset(0, 6),
                            ),
                          ],
                        ),
                        child: FilledButton(
                          onPressed: isBuffering || !hasCurrent
                              ? null
                              : () {
                                  if (isPlaying) {
                                    playerService.pause();
                                  } else {
                                    playerService.play();
                                  }
                                },
                          style: FilledButton.styleFrom(
                            minimumSize: const Size(72, 72),
                            shape: const CircleBorder(),
                            backgroundColor: Colors.transparent,
                            foregroundColor: const Color(0xFF0A0D14),
                          ),
                          child: isBuffering
                              ? const SizedBox(
                                  height: 32,
                                  width: 32,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 3,
                                    valueColor: AlwaysStoppedAnimation<Color>(Color(0xFF0A0D14)),
                                  ),
                                )
                              : Icon(
                                  isPlaying ? Icons.pause_rounded : Icons.play_arrow_rounded,
                                  size: 36,
                                ),
                        ),
                      ),
                      Container(
                        decoration: BoxDecoration(
                          color: const Color(0xFF1E293B),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(
                            color: const Color(0xFF334155),
                            width: 1,
                          ),
                        ),
                        child: IconButton(
                          tooltip: 'Next',
                          onPressed: hasNext ? playerService.skipToNext : null,
                          icon: const Icon(Icons.skip_next_rounded),
                          color: hasNext ? const Color(0xFF67BBFF) : const Color(0xFF64748B),
                        ),
                      ),
                      StreamBuilder<LoopMode>(
                        stream: playerService.player.loopModeStream,
                        builder: (context, loopSnapshot) {
                          final loopMode = loopSnapshot.data ?? LoopMode.off;
                          final isRepeatOne = loopMode == LoopMode.one;
                          return Container(
                            decoration: BoxDecoration(
                              color: isRepeatOne ? const Color(0xFF67BBFF).withValues(alpha: 0.1) : const Color(0xFF1E293B),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(
                                color: isRepeatOne ? const Color(0xFF67BBFF) : const Color(0xFF334155),
                                width: 1,
                              ),
                            ),
                            child: IconButton(
                              tooltip: 'Repeat current',
                              onPressed: hasCurrent
                                  ? () {
                                      final next = isRepeatOne ? LoopMode.off : LoopMode.one;
                                      playerService.setLoopMode(next);
                                    }
                                  : null,
                              icon: const Icon(Icons.repeat_one_rounded),
                              color: isRepeatOne ? const Color(0xFF67BBFF) : const Color(0xFF94A3B8),
                            ),
                          );
                        },
                      ),
                      Container(
                        decoration: BoxDecoration(
                          color: const Color(0xFF1E293B),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(
                            color: const Color(0xFF334155),
                            width: 1,
                          ),
                        ),
                        child: IconButton(
                          tooltip: 'Queue',
                          onPressed: () => _showQueueSheet(context),
                          icon: const Icon(Icons.queue_music_rounded),
                          color: const Color(0xFF67BBFF),
                        ),
                      ),
                    ],
                  );
                },
              );
            },
          ),
        ],
      ),
    );
  }

  String _initials(String value) {
    final words = value.trim().split(RegExp(r'\s+'));
    if (words.isEmpty) return '♪';
    if (words.length == 1) return words.first.substring(0, 1).toUpperCase();
    return (words.first.substring(0, 1) + words[1].substring(0, 1)).toUpperCase();
  }

  String _formatTime(double seconds) {
    if (seconds <= 0 || seconds.isNaN || seconds.isInfinite) return '0:00';
    final total = seconds.floor();
    final minutes = total ~/ 60;
    final remaining = total % 60;
    return '${minutes.toString()}:${remaining.toString().padLeft(2, '0')}';
  }

  void _showQueueSheet(BuildContext context) {
    // TODO: Implement queue sheet
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Queue sheet coming soon')),
    );
  }
}
