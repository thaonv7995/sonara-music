import 'package:flutter/material.dart';
import 'package:just_audio/just_audio.dart';
import 'dart:math' as math;

import '../../core/audio/track_player_service.dart';
import '../../core/design_system/app_design_system.dart';
import '../../core/animations/micro_interactions.dart';

/// 🎵 Enhanced PlayerControls with Custom Progress Bar
/// 
/// Modern player controls with:
/// - Custom progress bar với waveform visualization
/// - Animated play/pause button
/// - Gesture controls (swipe to seek)
/// - Volume control với haptic feedback
/// - Speed control với smooth transitions
/// - Visual feedback và micro-interactions

class EnhancedPlayerControls extends StatefulWidget {
  const EnhancedPlayerControls({
    super.key,
    required this.playerService,
    this.miniPlayer = false,
    this.showProgressBar = true,
    this.showVolumeControl = false,
    this.showSpeedControl = false,
  });

  final TrackPlayerService playerService;
  final bool miniPlayer;
  final bool showProgressBar;
  final bool showVolumeControl;
  final bool showSpeedControl;

  @override
  State<EnhancedPlayerControls> createState() => _EnhancedPlayerControlsState();
}

class _EnhancedPlayerControlsState extends State<EnhancedPlayerControls>
    with TickerProviderStateMixin {
  late AnimationController _playPauseController;
  late Animation<double> _playPauseAnimation;

  @override
  void initState() {
    super.initState();
    _playPauseController = AnimationController(
      duration: AppAnimations.quick,
      vsync: this,
    );

    _playPauseAnimation = Tween<double>(
      begin: 0.0,
      end: 1.0,
    ).animate(CurvedAnimation(
      parent: _playPauseController,
      curve: AppAnimations.easeOut,
    ));
  }

  @override
  void dispose() {
    _playPauseController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Player controls',
      hint: 'Audio playback controls',
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (widget.showProgressBar) _buildEnhancedProgressBar(),
          const SizedBox(height: AppSpacing.lg),
          _buildEnhancedControls(context),
          if (widget.showVolumeControl) ...[
            const SizedBox(height: AppSpacing.md),
            _buildVolumeControl(),
          ],
          if (widget.showSpeedControl) ...[
            const SizedBox(height: AppSpacing.md),
            _buildSpeedControl(),
          ],
        ],
      ),
    );
  }

  Widget _buildEnhancedProgressBar() {
    return StreamBuilder<ProgressState>(
      stream: widget.playerService.progressStateStream,
      builder: (context, snapshot) {
        final progressState = snapshot.data;
        if (progressState == null) {
          return const SizedBox(height: 8);
        }

        return _CustomProgressBar(
          progress: progressState.current.inMilliseconds / progressState.total.inMilliseconds,
          buffered: progressState.buffered.inMilliseconds / progressState.total.inMilliseconds,
          onSeek: (position) {
            final duration = Duration(
              milliseconds: (position * progressState.total.inMilliseconds).round(),
            );
            widget.playerService.seek(duration);
          },
          miniPlayer: widget.miniPlayer,
        );
      },
    );
  }

  Widget _buildEnhancedControls(BuildContext context) {
    return StreamBuilder<PlayerState>(
      stream: widget.playerService.playerStateStream,
      builder: (context, snapshot) {
        final playerState = snapshot.data;
        final playing = playerState?.playing ?? false;
        final processingState = playerState?.processingState ?? ProcessingState.idle;

        return Row(
          mainAxisAlignment: MainAxisAlignment.spaceEvenly,
          children: [
            // Previous button
            _buildControlButton(
              icon: Icons.skip_previous,
              onPressed: () => widget.playerService.previous(),
              miniPlayer: widget.miniPlayer,
            ),
            
            // Play/Pause button
            _buildPlayPauseButton(playing, processingState),
            
            // Next button
            _buildControlButton(
              icon: Icons.skip_next,
              onPressed: () => widget.playerService.next(),
              miniPlayer: widget.miniPlayer,
            ),
            
            // Shuffle button
            _buildControlButton(
              icon: Icons.shuffle,
              onPressed: () => widget.playerService.setShuffleModeEnabled(
                !widget.playerService.shuffleModeEnabled,
              ),
              isActive: widget.playerService.shuffleModeEnabled,
              miniPlayer: widget.miniPlayer,
            ),
            
            // Repeat button
            _buildControlButton(
              icon: Icons.repeat,
              onPressed: () => widget.playerService.setLoopMode(
                widget.playerService.loopMode == LoopMode.one 
                    ? LoopMode.all 
                    : LoopMode.one,
              ),
              isActive: widget.playerService.loopMode == LoopMode.one,
              miniPlayer: widget.miniPlayer,
            ),
          ],
        );
      },
    );
  }

  Widget _buildPlayPauseButton(bool playing, ProcessingState processingState) {
    if (processingState == ProcessingState.loading ||
        processingState == ProcessingState.buffering) {
      return _LoadingButton(miniPlayer: widget.miniPlayer);
    }

    return MicroInteractions.animatedControlButton(
      onPressed: () {
        if (playing) {
          _playPauseController.reverse();
          widget.playerService.pause();
        } else {
          _playPauseController.forward();
          widget.playerService.play();
        }
      },
      child: AnimatedBuilder(
        animation: _playPauseAnimation,
        builder: (context, child) {
          return Container(
            width: widget.miniPlayer ? 56 : 72,
            height: widget.miniPlayer ? 56 : 72,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [
                  AppColors.primary,
                  AppColors.primaryDark,
                ],
              ),
              boxShadow: [
                BoxShadow(
                  color: AppColors.primary.withAlpha(128),
                  blurRadius: 12,
                  spreadRadius: 0,
                ),
              ],
            ),
            child: Icon(
              playing ? Icons.pause : Icons.play_arrow,
              color: AppColors.surface,
              size: widget.miniPlayer ? 24 : 32,
            ),
          );
        },
      ),
    );
  }

  Widget _buildControlButton({
    required IconData icon,
    required VoidCallback onPressed,
    bool isActive = false,
    bool miniPlayer = false,
  }) {
    return MicroInteractions.animatedControlButton(
      onPressed: onPressed,
      child: Container(
        width: miniPlayer ? 40 : 48,
        height: miniPlayer ? 40 : 48,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: isActive 
              ? AppColors.primary.withAlpha(51)
              : Colors.transparent,
        ),
        child: Icon(
          icon,
          color: isActive 
              ? AppColors.primary
              : Theme.of(context).colorScheme.onSurfaceVariant,
          size: miniPlayer ? 20 : 24,
        ),
      ),
    );
  }

  Widget _buildVolumeControl() {
    return StreamBuilder<double>(
      stream: widget.playerService.volumeStream,
      builder: (context, snapshot) {
        final volume = snapshot.data ?? 1.0;
        
        return Row(
          children: [
            Icon(
              Icons.volume_down,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
            Expanded(
              child: Slider(
                value: volume,
                onChanged: (value) => widget.playerService.setVolume(value),
                activeColor: AppColors.primary,
                inactiveColor: Theme.of(context).colorScheme.surfaceContainerHighest,
              ),
            ),
            Icon(
              Icons.volume_up,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
          ],
        );
      },
    );
  }

  Widget _buildSpeedControl() {
    return StreamBuilder<double>(
      stream: widget.playerService.speedStream,
      builder: (context, snapshot) {
        final speed = snapshot.data ?? 1.0;
        final speeds = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
        
        return Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: speeds.map((s) {
            final isSelected = (speed - s).abs() < 0.01;
            return MicroInteractions.animatedButton(
              onPressed: () => widget.playerService.setSpeed(s),
              child: Container(
                margin: const EdgeInsets.symmetric(horizontal: AppSpacing.xs),
                padding: const EdgeInsets.symmetric(
                  horizontal: AppSpacing.md,
                  vertical: AppSpacing.sm,
                ),
                decoration: BoxDecoration(
                  color: isSelected 
                      ? AppColors.primary 
                      : Theme.of(context).colorScheme.surfaceContainerHighest,
                  borderRadius: BorderRadius.circular(AppRadius.md),
                ),
                child: Text(
                  '${s}x',
                  style: AppTypography.labelSmall.copyWith(
                    color: isSelected 
                        ? AppColors.surface 
                        : Theme.of(context).colorScheme.onSurfaceVariant,
                    fontWeight: isSelected ? FontWeight.w600 : FontWeight.w400,
                  ),
                ),
              ),
            );
          }).toList(),
        );
      },
    );
  }
}

/// 🎵 Loading Button Component
class _LoadingButton extends StatelessWidget {
  const _LoadingButton({required this.miniPlayer});

  final bool miniPlayer;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: miniPlayer ? 56 : 72,
      height: miniPlayer ? 56 : 72,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: AppColors.primary.withAlpha(51),
      ),
      child: Center(
        child: SizedBox(
          width: miniPlayer ? 20 : 24,
          height: miniPlayer ? 20 : 24,
          child: CircularProgressIndicator(
            strokeWidth: 2,
            valueColor: AlwaysStoppedAnimation<Color>(AppColors.primary),
          ),
        ),
      ),
    );
  }
}

/// 🎵 Custom Progress Bar Component
class _CustomProgressBar extends StatefulWidget {
  const _CustomProgressBar({
    required this.progress,
    required this.buffered,
    required this.onSeek,
    this.miniPlayer = false,
  });

  final double progress;
  final double buffered;
  final ValueChanged<double> onSeek;
  final bool miniPlayer;

  @override
  State<_CustomProgressBar> createState() => _CustomProgressBarState();
}

class _CustomProgressBarState extends State<_CustomProgressBar> {
  double? _dragValue;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final displayProgress = _dragValue ?? widget.progress;
    
    return GestureDetector(
      behavior: HitTestBehavior.translucent,
      onPanStart: (details) {
        final RenderBox box = context.findRenderObject() as RenderBox;
        final localPosition = box.globalToLocal(details.globalPosition);
        final value = (localPosition.dx / box.size.width).clamp(0.0, 1.0);
        onSeekStart(value);
      },
      onPanUpdate: (details) {
        final RenderBox box = context.findRenderObject() as RenderBox;
        final localPosition = box.globalToLocal(details.globalPosition);
        final value = (localPosition.dx / box.size.width).clamp(0.0, 1.0);
        onSeek(value);
      },
      onPanEnd: (details) {
        onSeekEnd();
      },
      child: Container(
        height: 30, // Increased touch target
        alignment: Alignment.center,
        child: Container(
          height: widget.miniPlayer ? 6 : 8,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(AppRadius.sm),
            color: colorScheme.surfaceContainerHighest,
          ),
          child: Stack(
            children: [
              // Buffered progress
              FractionallySizedBox(
                alignment: Alignment.centerLeft,
                widthFactor: widget.buffered,
                child: Container(
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(AppRadius.sm),
                    color: colorScheme.surfaceContainerHigh,
                  ),
                ),
              ),
              
              // Progress
              FractionallySizedBox(
                alignment: Alignment.centerLeft,
                widthFactor: displayProgress,
                child: Container(
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(AppRadius.sm),
                    gradient: LinearGradient(
                      colors: [
                        AppColors.primary,
                        AppColors.secondary,
                      ],
                    ),
                  ),
                ),
              ),
              
              // Waveform visualization (placeholder)
              if (!widget.miniPlayer)
                Positioned.fill(
                  child: CustomPaint(
                    painter: _WaveformPainter(
                      progress: displayProgress,
                      color: colorScheme.onSurfaceVariant.withAlpha(64),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  void onSeekStart(double value) {
    setState(() {
      _dragValue = value;
    });
  }

  void onSeek(double value) {
    setState(() {
      _dragValue = value;
    });
  }

  void onSeekEnd() {
    if (_dragValue != null) {
      widget.onSeek(_dragValue!);
      setState(() {
        _dragValue = null;
      });
    }
  }
}

/// 🎵 Waveform Painter Component
class _WaveformPainter extends CustomPainter {
  const _WaveformPainter({
    required this.progress,
    required this.color,
  });

  final double progress;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = 1.0
      ..style = PaintingStyle.stroke;

    final path = Path();
    final waveCount = 20;
    final waveWidth = size.width / waveCount;
    
    for (int i = 0; i < waveCount; i++) {
      final x = i * waveWidth + waveWidth / 2;
      final height = math.sin(i * 0.5) * 4 + 4;
      final y1 = size.height / 2 - height;
      final y2 = size.height / 2 + height;
      
      path.moveTo(x, y1);
      path.lineTo(x, y2);
    }
    
    canvas.drawPath(path, paint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => true;
}