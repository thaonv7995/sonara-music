import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:glassmorphism/glassmorphism.dart';

import '../../shared/models/track.dart';
import '../../core/state/app_state.dart';
import '../../core/design_system/app_design_system.dart';
import '../../core/animations/micro_interactions.dart';
import '../../core/performance/performance_optimizer.dart';

/// 🎵 Enhanced TrackTile with Glassmorphism Effect
/// 
/// Modern track tile component with:
/// - Glassmorphism background effects
/// - Smooth animations and micro-interactions
/// - Better typography hierarchy
/// - Custom progress indicators
/// - Context menu (long press actions)
/// - Hover/press animations

class EnhancedTrackTile extends StatefulWidget {
  const EnhancedTrackTile({
    super.key,
    required this.track,
    required this.state,
    this.onTap,
    this.onLongPress,
    this.showProgress = false,
    this.progress = 0.0,
  });

  final Track track;
  final AppState state;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;
  final bool showProgress;
  final double progress; // 0.0 to 1.0

  @override
  State<EnhancedTrackTile> createState() => _EnhancedTrackTileState();
}

class _EnhancedTrackTileState extends State<EnhancedTrackTile>
    with TickerProviderStateMixin {
  late AnimationController _hoverController;
  late AnimationController _pressController;
  late Animation<double> _hoverAnimation;
  late Animation<double> _pressAnimation;

  @override
  void initState() {
    super.initState();
    _hoverController = AnimationController(
      duration: AppAnimations.quick,
      vsync: this,
    );
    _pressController = AnimationController(
      duration: AppAnimations.quick,
      vsync: this,
    );
    
    _hoverAnimation = Tween<double>(
      begin: 1.0,
      end: 1.02,
    ).animate(CurvedAnimation(
      parent: _hoverController,
      curve: AppAnimations.easeOut,
    ));
    
    _pressAnimation = Tween<double>(
      begin: 1.0,
      end: 0.98,
    ).animate(CurvedAnimation(
      parent: _pressController,
      curve: AppAnimations.easeOut,
    ));
  }

  @override
  void dispose() {
    _hoverController.dispose();
    _pressController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isReady = _isTrackReady();
    final isCurrent = _isCurrentTrack();
    final isQueued = _isTrackQueued();
    final isFavorite = _isTrackFavorite();

    return Semantics(
      label: 'Track: ${widget.track.title} by ${widget.track.artists.map((a) => a.name).join(', ')}',
      hint: isReady ? 'Tap to play' : 'Track not ready',
      button: true,
      enabled: isReady,
      child: MicroInteractions.animatedTrackTile(
        onPressed: widget.onTap ?? (isReady ? () => widget.state.playTrack(widget.track) : () {}),
        child: MicroInteractions.longPressHandler(
          onLongPress: widget.onLongPress ?? _showContextMenu,
          child: AnimatedBuilder(
            animation: Listenable.merge([_hoverAnimation, _pressAnimation]),
            builder: (context, child) {
              return Transform.scale(
                scale: _pressAnimation.value,
                child: Container(
                  margin: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.sm),
                  child: GlassmorphicContainer(
                    width: double.infinity,
                    height: 80,
                    borderRadius: AppRadius.xl,
                    blur: 10,
                    alignment: Alignment.bottomCenter,
                    border: 1,
                    linearGradient: AppGlassmorphism.glassGradient,
                    borderGradient: LinearGradient(
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                      colors: [
                        AppColors.glassPrimary.withAlpha(128),
                        AppColors.glassPrimary.withAlpha(64),
                      ],
                    ),
                    child: _buildContent(context, isReady, isCurrent, isQueued, isFavorite),
                  ),
                ),
              );
            },
          ),
        ),
      ),
    ).animate(
      delay: Duration(milliseconds: widget.track.id * 50), // Staggered animation
    ).fadeIn(
      duration: AppAnimations.normal,
      delay: Duration(milliseconds: widget.track.id * 50),
    ).slideX(
      begin: 0.1,
      duration: AppAnimations.normal,
      delay: Duration(milliseconds: widget.track.id * 50),
    );
  }

  Widget _buildContent(BuildContext context, bool isReady, bool isCurrent, bool isQueued, bool isFavorite) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: widget.onTap ?? (isReady ? () => widget.state.playTrack(widget.track) : null),
        onLongPress: widget.onLongPress ?? _showContextMenu,
        borderRadius: BorderRadius.circular(AppRadius.xl),
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.md),
          child: Row(
            children: [
              // Album art
              _buildAlbumArt(context, isCurrent),
              const SizedBox(width: AppSpacing.md),
              
              // Track info
              Expanded(
                child: _buildTrackInfo(context, isCurrent, isQueued),
              ),
              
              // Actions
              _buildActions(context, isReady, isQueued, isFavorite),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildAlbumArt(BuildContext context, bool isCurrent) {
    final colorScheme = Theme.of(context).colorScheme;
    
    return Container(
      width: 64,
      height: 64,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withAlpha(128),
            blurRadius: 8,
            spreadRadius: 0,
          ),
        ],
      ),
      child: Stack(
        children: [
          // Album art or initials
          Center(
            child: widget.track.albumCoverUrl != null
                ? ClipRRect(
                    borderRadius: BorderRadius.circular(AppRadius.lg),
                    child: OptimizedImage(
                      imageUrl: widget.track.albumCoverUrl!,
                      width: 64,
                      height: 64,
                      fit: BoxFit.cover,
                      errorWidget: _buildInitials(colorScheme),
                    ),
                  )
                : _buildInitials(colorScheme),
          ),
          
          // Play indicator
          if (isCurrent)
            Positioned(
              bottom: 4,
              right: 4,
              child: Container(
                width: 16,
                height: 16,
                decoration: BoxDecoration(
                  color: AppColors.primary,
                  shape: BoxShape.circle,
                ),
                child: const Icon(
                  Icons.play_arrow,
                  color: AppColors.surface,
                  size: 10,
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildInitials(ColorScheme colorScheme) {
    final initials = widget.track.title.isNotEmpty 
        ? widget.track.title[0].toUpperCase()
        : '?';
    
    return Container(
      width: 64,
      height: 64,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            AppColors.primary,
            AppColors.secondary,
            AppColors.tertiary,
          ],
        ),
      ),
      child: Center(
        child: Text(
          initials,
          style: AppTypography.displayMedium.copyWith(
            color: AppColors.surface,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
    );
  }

  Widget _buildTrackInfo(BuildContext context, bool isCurrent, bool isQueued) {
    final colorScheme = Theme.of(context).colorScheme;
    
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                widget.track.title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppTypography.titleMedium.copyWith(
                  fontWeight: FontWeight.w600,
                  color: isCurrent ? colorScheme.primary : colorScheme.onSurface,
                ),
              ),
            ),
            if (isQueued)
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppSpacing.sm,
                  vertical: AppSpacing.xs,
                ),
                decoration: BoxDecoration(
                  color: colorScheme.primary.withAlpha(51), // 20% opacity
                  borderRadius: BorderRadius.circular(AppRadius.sm),
                ),
                child: Text(
                  'QUEUED',
                  style: AppTypography.labelSmall.copyWith(
                    color: colorScheme.primary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
          ],
        ),
        const SizedBox(height: AppSpacing.xs),
        Text(
          widget.track.artists.map((artist) => artist.name).join(', '),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: AppTypography.bodyMedium.copyWith(
            color: colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: AppSpacing.xs),
        Row(
          children: [
            Text(
              _formatDuration(widget.track.durationSec ?? 0),
              style: AppTypography.bodySmall.copyWith(
                color: colorScheme.onSurfaceVariant,
              ),
            ),
            if (widget.track.albumTitle != null) ...[
              const SizedBox(width: AppSpacing.sm),
              Container(
                width: 4,
                height: 4,
                decoration: BoxDecoration(
                  color: colorScheme.onSurfaceVariant,
                  shape: BoxShape.circle,
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  widget.track.albumTitle!,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.bodySmall.copyWith(
                    color: colorScheme.onSurfaceVariant,
                  ),
                ),
              ),
            ],
          ],
        ),
      ],
    );
  }

  Widget _buildActions(BuildContext context, bool isReady, bool isQueued, bool isFavorite) {
    final colorScheme = Theme.of(context).colorScheme;

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        _ActionButton(
          icon: isQueued ? Icons.queue_music : Icons.queue_music_outlined,
          tooltip: isQueued ? 'Remove from queue' : 'Add to queue',
          onPressed: isReady ? () => _toggleQueue() : null,
          isActive: isQueued,
        ),
        const SizedBox(width: AppSpacing.xs),
        _ActionButton(
          icon: isFavorite ? Icons.favorite : Icons.favorite_border,
          tooltip: isFavorite ? 'Remove from favorites' : 'Add to favorites',
          onPressed: () => widget.state.toggleFavorite(widget.track.id),
          isActive: isFavorite,
          activeColor: colorScheme.secondary,
        ),
        const SizedBox(width: AppSpacing.xs),
        _ActionButton(
          icon: Icons.more_vert,
          tooltip: 'More options',
          onPressed: _showContextMenu,
        ),
      ],
    );
  }

  bool _isTrackReady() {
    return widget.track.playbackUrl != null && widget.track.playbackUrl!.isNotEmpty;
  }

  bool _isCurrentTrack() {
    return widget.state.current?.id == widget.track.id;
  }

  bool _isTrackQueued() {
    return widget.state.queue.any((track) => track.id == widget.track.id);
  }

  bool _isTrackFavorite() {
    return widget.state.favorites.contains(widget.track.id);
  }

  void _toggleQueue() {
    if (_isTrackQueued()) {
      widget.state.removeFromQueue(widget.track.id);
    } else {
      widget.state.enqueueTrack(widget.track);
    }
  }

  void _showContextMenu() {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (context) => _buildContextMenu(context),
    );
  }

  Widget _buildContextMenu(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    
    return Container(
      decoration: BoxDecoration(
        color: colorScheme.surface,
        borderRadius: const BorderRadius.vertical(
          top: Radius.circular(AppRadius.lg),
        ),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 40,
            height: 4,
            margin: const EdgeInsets.symmetric(vertical: AppSpacing.md),
            decoration: BoxDecoration(
              color: colorScheme.onSurfaceVariant.withAlpha(128),
              borderRadius: BorderRadius.circular(AppRadius.sm),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Column(
              children: [
                Text(
                  widget.track.title,
                  style: AppTypography.titleMedium.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: AppSpacing.sm),
                Text(
                  widget.track.artists.map((artist) => artist.name).join(', '),
                  style: AppTypography.bodyMedium.copyWith(
                    color: colorScheme.onSurfaceVariant,
                  ),
                  textAlign: TextAlign.center,
                ),
              ],
            ),
          ),
          const Divider(),
          _MenuItem(
            icon: Icons.play_arrow,
            title: 'Play Now',
            onTap: () {
              Navigator.pop(context);
              widget.state.playTrack(widget.track);
            },
          ),
          _MenuItem(
            icon: _isTrackQueued() ? Icons.queue_music : Icons.queue_music_outlined,
            title: _isTrackQueued() ? 'Remove from Queue' : 'Add to Queue',
            onTap: () {
              Navigator.pop(context);
              _toggleQueue();
            },
          ),
          _MenuItem(
            icon: _isTrackFavorite() ? Icons.favorite : Icons.favorite_border,
            title: _isTrackFavorite() ? 'Remove from Favorites' : 'Add to Favorites',
            onTap: () {
              Navigator.pop(context);
              widget.state.toggleFavorite(widget.track.id);
            },
          ),
          _MenuItem(
            icon: Icons.download,
            title: 'Download',
            onTap: () {
              Navigator.pop(context);
              // TODO: Implement download
            },
          ),
          _MenuItem(
            icon: Icons.share,
            title: 'Share',
            onTap: () {
              Navigator.pop(context);
              // TODO: Implement share
            },
          ),
          const SizedBox(height: AppSpacing.lg),
        ],
      ),
    );
  }

  String _formatDuration(int seconds) {
    final minutes = seconds ~/ 60;
    final remainingSeconds = seconds % 60;
    return '${minutes.toString().padLeft(2, '0')}:${remainingSeconds.toString().padLeft(2, '0')}';
  }
}

/// 🎯 Action Button Component
class _ActionButton extends StatelessWidget {
  const _ActionButton({
    required this.icon,
    required this.tooltip,
    required this.onPressed,
    this.isActive = false,
    this.activeColor,
  });

  final IconData icon;
  final String tooltip;
  final VoidCallback? onPressed;
  final bool isActive;
  final Color? activeColor;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    
    return Tooltip(
      message: tooltip,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onPressed,
          borderRadius: BorderRadius.circular(AppRadius.md),
          child: Container(
            width: 32,
            height: 32,
            decoration: BoxDecoration(
              color: isActive 
                  ? (activeColor ?? colorScheme.primary).withAlpha(51)
                  : Colors.transparent,
              borderRadius: BorderRadius.circular(AppRadius.md),
            ),
            child: Icon(
              icon,
              size: 16,
              color: isActive 
                  ? (activeColor ?? colorScheme.primary)
                  : colorScheme.onSurfaceVariant,
            ),
          ),
        ),
      ),
    );
  }
}

/// 📝 Menu Item Component
class _MenuItem extends StatelessWidget {
  const _MenuItem({
    required this.icon,
    required this.title,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.lg,
            vertical: AppSpacing.md,
          ),
          child: Row(
            children: [
              Icon(
                icon,
                size: 20,
                color: colorScheme.onSurfaceVariant,
              ),
              const SizedBox(width: AppSpacing.md),
              Text(
                title,
                style: AppTypography.bodyMedium,
              ),
            ],
          ),
        ),
      ),
    );
  }
}