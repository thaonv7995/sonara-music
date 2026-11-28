import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import '../../core/design_system/app_design_system.dart';
import '../models/track.dart';

/// 🎵 Modern Track Card - Spotify-Inspired
///
/// Features:
/// - Album artwork with fallback
/// - Play button overlay (appears on hover/press)
/// - Favorite badge indicator
/// - Better typography hierarchy
/// - Metadata display (year, duration)
/// - Hover lift effect with shadow
/// - Playing state indicator
/// - Smooth animations
class ModernTrackCard extends StatefulWidget {
  final Track track;
  final bool isPlaying;
  final bool isFavorite;
  final VoidCallback? onTap;
  final VoidCallback? onPlayPause;
  final VoidCallback? onFavoriteToggle;
  final bool compact;

  const ModernTrackCard({
    super.key,
    required this.track,
    this.isPlaying = false,
    this.isFavorite = false,
    this.onTap,
    this.onPlayPause,
    this.onFavoriteToggle,
    this.compact = false,
  });

  @override
  State<ModernTrackCard> createState() => _ModernTrackCardState();
}

class _ModernTrackCardState extends State<ModernTrackCard> {
  bool _isHovered = false;
  bool _isPressed = false;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: widget.onTap,
      onTapDown: (_) => setState(() => _isPressed = true),
      onTapUp: (_) => setState(() => _isPressed = false),
      onTapCancel: () => setState(() => _isPressed = false),
      onLongPressStart: (_) => setState(() => _isPressed = true),
      onLongPressEnd: (_) => setState(() => _isPressed = false),
      child: MouseRegion(
        onEnter: (_) => setState(() => _isHovered = true),
        onExit: (_) => setState(() => _isHovered = false),
        child: AnimatedContainer(
          duration: AppAnimations.quick,
          curve: AppAnimations.smooth,
          transform: (_isHovered || _isPressed)
              ? (Matrix4.identity()..translate(0.0, -4.0))
              : Matrix4.identity(),
          decoration: BoxDecoration(
            color: _isPressed
                ? AppColors.surfaceActive
                : _isHovered
                    ? AppColors.surfaceHover
                    : AppColors.surfaceContainer,
            borderRadius: BorderRadius.circular(AppRadius.card),
            boxShadow: (_isHovered || _isPressed)
                ? AppShadows.cardHover
                : [AppShadows.small],
          ),
          child: widget.compact ? _buildCompactCard() : _buildFullCard(),
        ),
      ),
    );
  }

  Widget _buildFullCard() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Album artwork with play button overlay
        _buildArtworkSection(),

        // Track info
        Padding(
          padding: const EdgeInsets.all(AppSpacing.md),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Track title
              Text(
                widget.track.title,
                style: AppTypography.titleMedium.copyWith(
                  color: AppColors.textPrimary,
                  fontWeight: FontWeight.w600,
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),

              const SizedBox(height: AppSpacing.xs),

              // Artist name
              if (widget.track.artists.isNotEmpty)
                Text(
                  widget.track.artists.first.name,
                  style: AppTypography.bodySmall.copyWith(
                    color: AppColors.textSecondary,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),

              const SizedBox(height: AppSpacing.sm),

              // Metadata row (duration)
              Row(
                children: [
                  if (widget.track.durationSec != null) ...[
                    const Icon(
                      Icons.access_time,
                      size: 12,
                      color: AppColors.textTertiary,
                    ),
                    const SizedBox(width: AppSpacing.xs),
                    Text(
                      _formatDurationSeconds(widget.track.durationSec!),
                      style: AppTypography.bodySmall.copyWith(
                        color: AppColors.textTertiary,
                      ),
                    ),
                  ],
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildCompactCard() {
    return Padding(
      padding: const EdgeInsets.all(AppSpacing.sm),
      child: Row(
        children: [
          // Album artwork with play button
          _buildArtworkSection(size: 56),

          const SizedBox(width: AppSpacing.md),

          // Track info
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  widget.track.title,
                  style: AppTypography.bodyMedium.copyWith(
                    color: AppColors.textPrimary,
                    fontWeight: FontWeight.w600,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                if (widget.track.artists.isNotEmpty) ...[
                  const SizedBox(height: AppSpacing.xs),
                  Text(
                    widget.track.artists.first.name,
                    style: AppTypography.bodySmall.copyWith(
                      color: AppColors.textSecondary,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ],
            ),
          ),

          // Favorite button
          if (widget.onFavoriteToggle != null)
            IconButton(
              icon: Icon(
                widget.isFavorite ? Icons.favorite : Icons.favorite_border,
                color: widget.isFavorite ? AppColors.accent : AppColors.textSecondary,
              ),
              onPressed: widget.onFavoriteToggle,
            ),
        ],
      ),
    );
  }

  Widget _buildArtworkSection({double? size}) {
    final artworkSize = size ?? double.infinity;
    final hasArtwork = widget.track.albumCoverUrl != null;

    return AspectRatio(
      aspectRatio: size != null ? 1 : 1,
      child: Stack(
        children: [
          // Album artwork or fallback
          Container(
            width: artworkSize,
            height: artworkSize,
            decoration: BoxDecoration(
              color: AppColors.surfaceElevated,
              borderRadius: BorderRadius.circular(AppRadius.card),
              image: hasArtwork
                  ? DecorationImage(
                      image: NetworkImage(widget.track.albumCoverUrl!),
                      fit: BoxFit.cover,
                    )
                  : null,
            ),
            child: !hasArtwork
                ? const Icon(
                    Icons.music_note,
                    size: 64,
                    color: AppColors.textTertiary,
                  )
                : null,
          ),

          // Gradient overlay (appears on hover)
          if (_isHovered || _isPressed || widget.isPlaying)
            Positioned.fill(
              child: Container(
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(AppRadius.card),
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: AppColors.overlayGradient,
                  ),
                ),
              ),
            )
                .animate()
                .fadeIn(duration: AppAnimations.quick)
                .scale(
                  begin: const Offset(0.95, 0.95),
                  end: const Offset(1.0, 1.0),
                  duration: AppAnimations.quick,
                ),

          // Play/Pause button (appears on hover or when playing)
          if (_isHovered || _isPressed || widget.isPlaying)
            Positioned.fill(
              child: Center(
                child: GestureDetector(
                  onTap: widget.onPlayPause,
                  child: Container(
                    width: 56,
                    height: 56,
                    decoration: BoxDecoration(
                      color: AppColors.accent,
                      shape: BoxShape.circle,
                      boxShadow: [AppShadows.accentMedium],
                    ),
                    child: const Icon(
                      Icons.play_arrow,
                      color: Colors.black,
                      size: 32,
                    ),
                  ),
                ),
              ),
            )
                .animate()
                .fadeIn(duration: AppAnimations.quick)
                .scale(
                  begin: const Offset(0.8, 0.8),
                  end: const Offset(1.0, 1.0),
                  duration: AppAnimations.quick,
                  curve: AppAnimations.snappy,
                ),

          // Playing indicator (pulsing animation)
          if (widget.isPlaying && !(_isHovered || _isPressed))
            Positioned(
              top: AppSpacing.sm,
              right: AppSpacing.sm,
              child: Container(
                padding: const EdgeInsets.all(AppSpacing.xs),
                decoration: BoxDecoration(
                  color: AppColors.accent,
                  shape: BoxShape.circle,
                ),
                child: const Icon(
                  Icons.equalizer,
                  size: 16,
                  color: Colors.black,
                ),
              ),
            )
                .animate(
                  onPlay: (controller) => controller.repeat(),
                )
                .fadeIn(duration: AppAnimations.slow)
                .then()
                .fadeOut(duration: AppAnimations.slow),

          // Favorite badge
          if (widget.isFavorite && size == null)
            Positioned(
              top: AppSpacing.sm,
              right: AppSpacing.sm,
              child: Container(
                padding: const EdgeInsets.all(AppSpacing.xs),
                decoration: BoxDecoration(
                  color: AppColors.overlayBlack,
                  borderRadius: BorderRadius.circular(AppRadius.sm),
                ),
                child: const Icon(
                  Icons.favorite,
                  size: 16,
                  color: AppColors.accent,
                ),
              ),
            ),
        ],
      ),
    );
  }

  String _formatDurationSeconds(int durationSec) {
    final minutes = durationSec ~/ 60;
    final seconds = durationSec % 60;
    return '$minutes:${seconds.toString().padLeft(2, '0')}';
  }
}

/// 🎵 Modern Track List Item - Horizontal Layout
///
/// Optimized for list views with horizontal layout
class ModernTrackListItem extends StatefulWidget {
  final Track track;
  final bool isPlaying;
  final bool isFavorite;
  final VoidCallback? onTap;
  final VoidCallback? onPlayPause;
  final VoidCallback? onFavoriteToggle;
  final VoidCallback? onMoreOptions;

  const ModernTrackListItem({
    super.key,
    required this.track,
    this.isPlaying = false,
    this.isFavorite = false,
    this.onTap,
    this.onPlayPause,
    this.onFavoriteToggle,
    this.onMoreOptions,
  });

  @override
  State<ModernTrackListItem> createState() => _ModernTrackListItemState();
}

class _ModernTrackListItemState extends State<ModernTrackListItem> {
  bool _isHovered = false;

  @override
  Widget build(BuildContext context) {
    return MouseRegion(
      onEnter: (_) => setState(() => _isHovered = true),
      onExit: (_) => setState(() => _isHovered = false),
      child: AnimatedContainer(
        duration: AppAnimations.quick,
        curve: AppAnimations.smooth,
        decoration: BoxDecoration(
          color: _isHovered
              ? AppColors.surfaceHover
              : widget.isPlaying
                  ? AppColors.surfaceContainerHigh
                  : Colors.transparent,
          borderRadius: BorderRadius.circular(AppRadius.sm),
        ),
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            onTap: widget.onTap,
            borderRadius: BorderRadius.circular(AppRadius.sm),
            child: Padding(
              padding: const EdgeInsets.symmetric(
                horizontal: AppSpacing.md,
                vertical: AppSpacing.sm,
              ),
              child: Row(
                children: [
                  // Play indicator or index
                  SizedBox(
                    width: 32,
                    child: widget.isPlaying
                        ? Icon(
                            Icons.equalizer,
                            color: AppColors.accent,
                            size: 20,
                          )
                              .animate(
                                onPlay: (controller) => controller.repeat(),
                              )
                              .fadeIn(duration: AppAnimations.slow)
                              .then()
                              .fadeOut(duration: AppAnimations.slow)
                        : _isHovered
                            ? IconButton(
                                icon: const Icon(Icons.play_arrow),
                                color: AppColors.textPrimary,
                                iconSize: 20,
                                padding: EdgeInsets.zero,
                                constraints: const BoxConstraints(),
                                onPressed: widget.onPlayPause,
                              )
                            : null,
                  ),

                  const SizedBox(width: AppSpacing.md),

                  // Album artwork
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: AppColors.surfaceElevated,
                      borderRadius: BorderRadius.circular(AppRadius.sm),
                      image: widget.track.albumCoverUrl != null
                          ? DecorationImage(
                              image: NetworkImage(widget.track.albumCoverUrl!),
                              fit: BoxFit.cover,
                            )
                          : null,
                    ),
                    child: widget.track.albumCoverUrl == null
                        ? const Icon(
                            Icons.music_note,
                            size: 20,
                            color: AppColors.textTertiary,
                          )
                        : null,
                  ),

                  const SizedBox(width: AppSpacing.md),

                  // Track info
                  Expanded(
                    flex: 2,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          widget.track.title,
                          style: AppTypography.bodyMedium.copyWith(
                            color: widget.isPlaying
                                ? AppColors.accent
                                : AppColors.textPrimary,
                            fontWeight: widget.isPlaying
                                ? FontWeight.w600
                                : FontWeight.w500,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        if (widget.track.artists.isNotEmpty)
                          Text(
                            widget.track.artists.first.name,
                            style: AppTypography.bodySmall.copyWith(
                              color: AppColors.textSecondary,
                            ),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                      ],
                    ),
                  ),

                  const SizedBox(width: AppSpacing.md),

                  // Album name (if available)
                  if (widget.track.albumTitle != null)
                    Expanded(
                      flex: 1,
                      child: Text(
                        widget.track.albumTitle!,
                        style: AppTypography.bodySmall.copyWith(
                          color: AppColors.textSecondary,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),

                  const SizedBox(width: AppSpacing.md),

                  // Favorite button
                  if (widget.onFavoriteToggle != null)
                    IconButton(
                      icon: Icon(
                        widget.isFavorite
                            ? Icons.favorite
                            : Icons.favorite_border,
                        color: widget.isFavorite
                            ? AppColors.accent
                            : AppColors.textSecondary,
                        size: 20,
                      ),
                      onPressed: widget.onFavoriteToggle,
                    ),

                  // Duration
                  if (widget.track.durationSec != null)
                    SizedBox(
                      width: 48,
                      child: Text(
                        _formatDurationSeconds(widget.track.durationSec!),
                        style: AppTypography.bodySmall.copyWith(
                          color: AppColors.textTertiary,
                        ),
                        textAlign: TextAlign.right,
                      ),
                    ),

                  // More options
                  if (widget.onMoreOptions != null)
                    IconButton(
                      icon: const Icon(
                        Icons.more_vert,
                        color: AppColors.textSecondary,
                        size: 20,
                      ),
                      onPressed: widget.onMoreOptions,
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  String _formatDurationSeconds(int durationSec) {
    final minutes = durationSec ~/ 60;
    final seconds = durationSec % 60;
    return '$minutes:${seconds.toString().padLeft(2, '0')}';
  }
}
