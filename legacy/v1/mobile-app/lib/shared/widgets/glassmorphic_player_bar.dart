import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:audio_video_progress_bar/audio_video_progress_bar.dart';
import '../../core/design_system/app_design_system.dart';
import '../models/track.dart';

/// 🎵 Glassmorphic Player Bar - Spotify-Inspired
///
/// Features:
/// - Blur background effect (glassmorphism)
/// - Smooth slide-up animation
/// - Mini waveform visualization
/// - Quick actions (like, play/pause)
/// - Responsive to gestures
/// - Now Playing info
class GlassmorphicPlayerBar extends StatefulWidget {
  final Track? currentTrack;
  final bool isPlaying;
  final Duration currentPosition;
  final Duration? bufferedPosition;
  final Duration totalDuration;
  final VoidCallback? onPlayPause;
  final VoidCallback? onNext;
  final VoidCallback? onPrevious;
  final VoidCallback? onTap;
  final ValueChanged<Duration>? onSeek;
  final bool isFavorite;
  final VoidCallback? onFavoriteToggle;

  const GlassmorphicPlayerBar({
    super.key,
    this.currentTrack,
    this.isPlaying = false,
    this.currentPosition = Duration.zero,
    this.bufferedPosition,
    this.totalDuration = Duration.zero,
    this.onPlayPause,
    this.onNext,
    this.onPrevious,
    this.onTap,
    this.onSeek,
    this.isFavorite = false,
    this.onFavoriteToggle,
  });

  @override
  State<GlassmorphicPlayerBar> createState() => _GlassmorphicPlayerBarState();
}

class _GlassmorphicPlayerBarState extends State<GlassmorphicPlayerBar>
    with SingleTickerProviderStateMixin {
  late AnimationController _animationController;
  late Animation<double> _slideAnimation;

  @override
  void initState() {
    super.initState();
    _animationController = AnimationController(
      vsync: this,
      duration: AppAnimations.slow,
    );
    _slideAnimation = CurvedAnimation(
      parent: _animationController,
      curve: AppAnimations.smooth,
    );

    // Animate in when track is set
    if (widget.currentTrack != null) {
      _animationController.forward();
    }
  }

  @override
  void didUpdateWidget(GlassmorphicPlayerBar oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.currentTrack != null && oldWidget.currentTrack == null) {
      _animationController.forward();
    } else if (widget.currentTrack == null && oldWidget.currentTrack != null) {
      _animationController.reverse();
    }
  }

  @override
  void dispose() {
    _animationController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (widget.currentTrack == null) {
      return const SizedBox.shrink();
    }

    return SlideTransition(
      position: Tween<Offset>(
        begin: const Offset(0, 1),
        end: Offset.zero,
      ).animate(_slideAnimation),
      child: Container(
        height: 90,
        decoration: BoxDecoration(
          boxShadow: AppShadows.playerBar,
        ),
        child: ClipRRect(
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 10, sigmaY: 10),
            child: Container(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    AppColors.surfaceContainerHigh.withAlpha((0.95 * 255).toInt()),
                    AppColors.surface.withAlpha((0.95 * 255).toInt()),
                  ],
                ),
                border: Border(
                  top: BorderSide(
                    color: AppColors.border,
                    width: 1,
                  ),
                ),
              ),
              child: Material(
                color: Colors.transparent,
                child: InkWell(
                  onTap: widget.onTap,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.md,
                      vertical: AppSpacing.sm,
                    ),
                    child: Column(
                      children: [
                        // Progress bar
                        _buildProgressBar(),

                        const SizedBox(height: AppSpacing.sm),

                        // Main player controls row
                        Row(
                          children: [
                            // Album artwork
                            _buildAlbumArtwork(),

                            const SizedBox(width: AppSpacing.md),

                            // Track info
                            Expanded(child: _buildTrackInfo()),

                            const SizedBox(width: AppSpacing.md),

                            // Player controls
                            _buildPlayerControls(),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildProgressBar() {
    return SizedBox(
      height: 3,
      child: ProgressBar(
        progress: widget.currentPosition,
        buffered: widget.bufferedPosition ?? widget.currentPosition,
        total: widget.totalDuration,
        onSeek: widget.onSeek,
        barHeight: 3.0,
        thumbRadius: 0.0,
        thumbGlowRadius: 0.0,
        baseBarColor: AppColors.playerProgressBackground,
        progressBarColor: AppColors.accent,
        bufferedBarColor: AppColors.playerProgressBackground.withAlpha((0.5 * 255).toInt()),
        timeLabelLocation: TimeLabelLocation.none,
      ),
    );
  }

  Widget _buildAlbumArtwork() {
    final hasArtwork = widget.currentTrack?.albumCoverUrl != null;

    return Hero(
      tag: 'player_artwork_${widget.currentTrack!.id}',
      child: Container(
        width: 56,
        height: 56,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(AppRadius.sm),
          color: AppColors.surfaceElevated,
          image: hasArtwork
              ? DecorationImage(
                  image: NetworkImage(widget.currentTrack!.albumCoverUrl!),
                  fit: BoxFit.cover,
                )
              : null,
          boxShadow: const [AppShadows.small],
        ),
        child: !hasArtwork
            ? const Icon(
                Icons.music_note,
                color: AppColors.textTertiary,
                size: 28,
              )
            : null,
      ),
    );
  }

  Widget _buildTrackInfo() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Text(
          widget.currentTrack!.title,
          style: AppTypography.titleSmall.copyWith(
            color: AppColors.textPrimary,
            fontWeight: FontWeight.w600,
          ),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        const SizedBox(height: 2),
        if (widget.currentTrack!.artists.isNotEmpty)
          Text(
            widget.currentTrack!.artists.first.name,
            style: AppTypography.bodySmall.copyWith(
              color: AppColors.textSecondary,
            ),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
      ],
    );
  }

  Widget _buildPlayerControls() {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        // Favorite button
        if (widget.onFavoriteToggle != null)
          IconButton(
            icon: Icon(
              widget.isFavorite ? Icons.favorite : Icons.favorite_border,
              color: widget.isFavorite ? AppColors.accent : AppColors.textSecondary,
              size: 24,
            ),
            onPressed: widget.onFavoriteToggle,
            tooltip: 'Favorite',
          ),

        // Previous button
        if (widget.onPrevious != null)
          IconButton(
            icon: const Icon(
              Icons.skip_previous,
              color: AppColors.textPrimary,
              size: 32,
            ),
            onPressed: widget.onPrevious,
            tooltip: 'Previous',
          ),

        // Play/Pause button
        Container(
          width: 48,
          height: 48,
          decoration: BoxDecoration(
            color: AppColors.accent,
            shape: BoxShape.circle,
            boxShadow: [AppShadows.accentSmall],
          ),
          child: IconButton(
            icon: Icon(
              widget.isPlaying ? Icons.pause : Icons.play_arrow,
              color: Colors.black,
              size: 28,
            ),
            onPressed: widget.onPlayPause,
            tooltip: widget.isPlaying ? 'Pause' : 'Play',
          ),
        )
            .animate(
              onPlay: (controller) => widget.isPlaying ? controller.repeat() : null,
            )
            .scale(
              begin: const Offset(1.0, 1.0),
              end: const Offset(1.05, 1.05),
              duration: const Duration(milliseconds: 800),
              curve: Curves.easeInOut,
            ),

        // Next button
        if (widget.onNext != null)
          IconButton(
            icon: const Icon(
              Icons.skip_next,
              color: AppColors.textPrimary,
              size: 32,
            ),
            onPressed: widget.onNext,
            tooltip: 'Next',
          ),
      ],
    );
  }
}

/// 🎵 Compact Player Bar - Minimal Design
///
/// A more compact version for smaller screens or minimal UI
class CompactPlayerBar extends StatelessWidget {
  final Track? currentTrack;
  final bool isPlaying;
  final VoidCallback? onPlayPause;
  final VoidCallback? onTap;

  const CompactPlayerBar({
    super.key,
    this.currentTrack,
    this.isPlaying = false,
    this.onPlayPause,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    if (currentTrack == null) {
      return const SizedBox.shrink();
    }

    return Container(
      height: 64,
      decoration: BoxDecoration(
        color: AppColors.surfaceContainerHigh,
        border: Border(
          top: BorderSide(
            color: AppColors.border,
            width: 1,
          ),
        ),
        boxShadow: AppShadows.playerBar,
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.md,
              vertical: AppSpacing.sm,
            ),
            child: Row(
              children: [
                // Album artwork
                Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(AppRadius.sm),
                    color: AppColors.surfaceElevated,
                    image: currentTrack!.albumCoverUrl != null
                        ? DecorationImage(
                            image: NetworkImage(currentTrack!.albumCoverUrl!),
                            fit: BoxFit.cover,
                          )
                        : null,
                  ),
                  child: currentTrack!.albumCoverUrl == null
                      ? const Icon(
                          Icons.music_note,
                          color: AppColors.textTertiary,
                          size: 24,
                        )
                      : null,
                ),

                const SizedBox(width: AppSpacing.md),

                // Track info
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        currentTrack!.title,
                        style: AppTypography.bodyMedium.copyWith(
                          color: AppColors.textPrimary,
                          fontWeight: FontWeight.w600,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      if (currentTrack!.artists.isNotEmpty)
                        Text(
                          currentTrack!.artists.first.name,
                          style: AppTypography.bodySmall.copyWith(
                            color: AppColors.textSecondary,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                    ],
                  ),
                ),

                // Play/Pause button
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: AppColors.accent,
                    shape: BoxShape.circle,
                  ),
                  child: IconButton(
                    icon: Icon(
                      isPlaying ? Icons.pause : Icons.play_arrow,
                      color: Colors.black,
                      size: 24,
                    ),
                    padding: EdgeInsets.zero,
                    onPressed: onPlayPause,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
