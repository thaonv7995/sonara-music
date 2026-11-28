import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:glassmorphism/glassmorphism.dart';
import 'package:just_audio/just_audio.dart';
import 'dart:ui';
import 'dart:math' as math;

import '../../core/audio/track_player_service.dart';
import '../../core/state/app_state.dart';
import '../../core/design_system/app_design_system.dart';
import '../../shared/widgets/enhanced_player_controls.dart';

/// 🎵 Enhanced PlayerBar with Blur Background Effect
/// 
/// Modern player bar with:
/// - Blur background effect với glassmorphism
/// - Smooth slide-up animation
/// - Mini waveform visualization
/// - Quick actions (like, add to playlist)
/// - Gesture controls và haptic feedback

class EnhancedPlayerBar extends StatefulWidget {
  const EnhancedPlayerBar({super.key});

  @override
  State<EnhancedPlayerBar> createState() => _EnhancedPlayerBarState();
}

class _EnhancedPlayerBarState extends State<EnhancedPlayerBar>
    with TickerProviderStateMixin {
  late AnimationController _slideController;
  late AnimationController _waveformController;
  late Animation<Offset> _slideAnimation;
  late Animation<double> _waveformAnimation;
  
  bool _isExpanded = false;

  @override
  void initState() {
    super.initState();
    _slideController = AnimationController(
      duration: AppAnimations.slow,
      vsync: this,
    );
    _waveformController = AnimationController(
      duration: const Duration(seconds: 3),
      vsync: this,
    );
    
    _slideAnimation = Tween<Offset>(
      begin: const Offset(0, 1),
      end: Offset.zero,
    ).animate(CurvedAnimation(
      parent: _slideController,
      curve: AppAnimations.easeOut,
    ));
    
    _waveformAnimation = Tween<double>(
      begin: 0.0,
      end: 1.0,
    ).animate(CurvedAnimation(
      parent: _waveformController,
      curve: Curves.easeInOut,
    ));
    
    _slideController.forward();
    _waveformController.repeat();
  }

  @override
  void dispose() {
    _slideController.dispose();
    _waveformController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final playerService = context.watch<TrackPlayerService>();
    // Also watch AppState to get current track
    final appState = context.watch<AppState>();
    final currentTrack = playerService.currentTrack ?? appState.current;

    // Debug log
    if (currentTrack != null) {
      print('🎵 EnhancedPlayerBar: Displaying track ${currentTrack.id} - ${currentTrack.title}');
    }

    if (currentTrack == null) {
      return const SizedBox.shrink();
    }

    return SlideTransition(
      position: _slideAnimation,
      child: Container(
        decoration: BoxDecoration(
          borderRadius: const BorderRadius.only(
            topLeft: Radius.circular(AppRadius.xxxl),
            topRight: Radius.circular(AppRadius.xxxl),
          ),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withAlpha(128),
              offset: const Offset(0, -8),
              blurRadius: 32,
              spreadRadius: 0,
            ),
          ],
        ),
        child: ClipRRect(
          borderRadius: const BorderRadius.only(
            topLeft: Radius.circular(AppRadius.xxxl),
            topRight: Radius.circular(AppRadius.xxxl),
          ),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 20, sigmaY: 20),
            child: _isExpanded 
                ? GlassmorphicContainer(
                    width: double.infinity,
                    height: 200,
                    borderRadius: AppRadius.xxxl,
                    blur: 20,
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
                    child: _buildContent(context, playerService, currentTrack),
                  )
                : Container(
                    width: double.infinity,
                    constraints: const BoxConstraints(minHeight: 0),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.only(
                        topLeft: Radius.circular(AppRadius.xxxl),
                        topRight: Radius.circular(AppRadius.xxxl),
                      ),
                      gradient: AppGlassmorphism.glassGradient,
                      border: Border.all(
                        color: AppColors.glassPrimary.withAlpha(64),
                        width: 1,
                      ),
                    ),
                    child: _buildContent(context, playerService, currentTrack),
                  ),
          ),
        ),
      ),
    );
  }

  Widget _buildContent(BuildContext context, TrackPlayerService playerService, currentTrack) {
    return SafeArea(
      top: false,
      bottom: true,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.md,
          AppSpacing.sm,
          AppSpacing.md,
          AppSpacing.md,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            // Drag handle
            _buildDragHandle(),
            const SizedBox(height: AppSpacing.xs),
            
            // Track info (compact)
            _buildTrackInfo(context, currentTrack),
            const SizedBox(height: AppSpacing.xs),
            
            // Mini waveform progress (smaller)
            SizedBox(
              height: 16,
              child: _buildMiniWaveform(context, playerService),
            ),
            const SizedBox(height: AppSpacing.xs),
            
            // Controls (compact)
            _buildControls(context, playerService),
            
            if (_isExpanded) ...[
              const SizedBox(height: AppSpacing.md),
              _buildExpandedContent(context, playerService),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildDragHandle() {
    return GestureDetector(
      onTap: () {
        setState(() {
          _isExpanded = !_isExpanded;
        });
      },
      child: Container(
        width: 40,
        height: 4,
        decoration: BoxDecoration(
          color: Theme.of(context).colorScheme.onSurfaceVariant.withAlpha(128),
          borderRadius: BorderRadius.circular(AppRadius.sm),
        ),
      ),
    );
  }

  Widget _buildTrackInfo(BuildContext context, currentTrack) {
    final colorScheme = Theme.of(context).colorScheme;
    
    return Row(
      children: [
        // Album art (smaller)
        SizedBox(
          width: 40,
          height: 40,
          child: _buildAlbumArt(context, currentTrack),
        ),
        const SizedBox(width: AppSpacing.sm),
        
        // Track details
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                currentTrack.title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppTypography.titleSmall.copyWith(
                  fontWeight: FontWeight.w600,
                  color: colorScheme.onSurface,
                  fontSize: 14,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                currentTrack.artists.map((artist) => artist.name).join(', '),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppTypography.bodySmall.copyWith(
                  color: colorScheme.onSurfaceVariant,
                  fontSize: 12,
                ),
              ),
            ],
          ),
        ),
        
        // Quick actions (compact)
        _buildQuickActions(context, currentTrack),
      ],
    );
  }

  Widget _buildAlbumArt(BuildContext context, currentTrack) {
    return Container(
      width: 40,
      height: 40,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppRadius.lg),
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
            blurRadius: 16,
            spreadRadius: 0,
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        child: currentTrack.albumCoverUrl != null
            ? Image.network(
                currentTrack.albumCoverUrl!,
                width: 40,
                height: 40,
                fit: BoxFit.cover,
                errorBuilder: (context, error, stackTrace) => _buildInitials(currentTrack.title),
              )
            : _buildInitials(currentTrack.title),
      ),
    );
  }

  Widget _buildInitials(String title) {
    final initials = _getInitials(title);
    return Center(
      child: Text(
        initials,
        style: AppTypography.titleSmall.copyWith(
          fontWeight: FontWeight.bold,
          color: AppColors.surface,
          fontSize: 16,
        ),
      ),
    );
  }

  Widget _buildQuickActions(BuildContext context, currentTrack) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        _QuickActionButton(
          icon: Icons.favorite_border,
          tooltip: 'Add to favorites',
          onPressed: () {
            // TODO: Implement favorite toggle
          },
        ),
        const SizedBox(width: AppSpacing.xs),
        _QuickActionButton(
          icon: Icons.more_vert,
          tooltip: 'More options',
          onPressed: () {
            _showMoreOptions(context, currentTrack);
          },
        ),
      ],
    );
  }

  Widget _buildMiniWaveform(BuildContext context, TrackPlayerService playerService) {
    return StreamBuilder<ProgressState>(
      stream: playerService.progressStateStream,
      builder: (context, snapshot) {
        final progressState = snapshot.data;
        final position = progressState?.current ?? Duration.zero;
        final total = progressState?.total ?? Duration.zero;
        final progress = total.inMilliseconds > 0 
            ? position.inMilliseconds / total.inMilliseconds 
            : 0.0;

        return SizedBox(
          height: 12,
          child: Stack(
            children: [
              // Background waveform
              AnimatedBuilder(
                animation: _waveformAnimation,
                builder: (context, child) {
                  return CustomPaint(
                    painter: _MiniWaveformPainter(
                      progress: progress,
                      animation: _waveformAnimation.value,
                      color: Theme.of(context).colorScheme.surfaceContainerHighest,
                    ),
                    size: Size.infinite,
                  );
                },
              ),
              // Progress waveform
              AnimatedBuilder(
                animation: _waveformAnimation,
                builder: (context, child) {
                  return CustomPaint(
                    painter: _MiniWaveformPainter(
                      progress: progress,
                      animation: _waveformAnimation.value,
                      color: AppColors.primary,
                      showProgress: true,
                    ),
                    size: Size.infinite,
                  );
                },
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildControls(BuildContext context, TrackPlayerService playerService) {
    final appState = context.watch<AppState>();
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceEvenly,
      mainAxisSize: MainAxisSize.min,
      children: [
        _buildControlButton(
          icon: Icons.skip_previous_rounded,
          tooltip: 'Previous',
          onPressed: appState.history.isNotEmpty ? () => appState.skipPrevious() : null,
        ),
        _buildPlayPauseButton(context, playerService),
        _buildControlButton(
          icon: Icons.skip_next_rounded,
          tooltip: 'Next',
          onPressed: () => appState.skipNext(),
        ),
        _buildControlButton(
          icon: Icons.queue_music_rounded,
          tooltip: 'Queue',
          onPressed: () => _showQueueSheet(context),
        ),
      ],
    );
  }

  Widget _buildControlButton({
    required IconData icon,
    required String tooltip,
    VoidCallback? onPressed,
    bool isActive = false,
    bool miniPlayer = false,
  }) {
    return Tooltip(
      message: tooltip,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(AppRadius.md),
          onTap: onPressed,
          child: Container(
            width: 48, // Minimum touch target size
            height: 48,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(AppRadius.md),
              color: Colors.transparent, // Transparent to keep the hit area but not show background unless needed
            ),
            child: Center(
              child: Container(
                width: 32,
                height: 32,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(AppRadius.md),
                  color: Theme.of(context).colorScheme.surfaceContainerHighest.withAlpha(51),
                ),
                child: Icon(
                  icon,
                  size: 18,
                  color: Theme.of(context).colorScheme.onSurface,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildPlayPauseButton(BuildContext context, TrackPlayerService playerService) {
    return StreamBuilder<PlayerState>(
      stream: playerService.playerStateStream,
      builder: (context, snapshot) {
        final playerState = snapshot.data;
        final processingState = playerState?.processingState;
        final playing = playerState?.playing ?? false;
        final isBuffering = processingState == ProcessingState.loading ||
            processingState == ProcessingState.buffering;

        return GestureDetector(
          onTap: () {
            if (isBuffering) return;
            if (playing) {
              playerService.pause();
            } else {
              playerService.play();
            }
          },
          child: Container(
            width: 40,
            height: 40,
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
            child: Center(
              child: isBuffering
                  ? SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        valueColor: AlwaysStoppedAnimation<Color>(AppColors.surface),
                      ),
                    )
                  : Icon(
                      playing ? Icons.pause_rounded : Icons.play_arrow_rounded,
                      size: 22,
                      color: AppColors.surface,
                    ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildExpandedContent(BuildContext context, TrackPlayerService playerService) {
    return EnhancedPlayerControls(
      playerService: playerService,
      miniPlayer: true,
      showVolumeControl: true,
      showSpeedControl: true,
    );
  }

  void _showMoreOptions(BuildContext context, currentTrack) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (context) => _MoreOptionsSheet(track: currentTrack),
    );
  }

  void _showQueueSheet(BuildContext context) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (context) => _QueueSheet(),
    );
  }

  String _getInitials(String title) {
    final words = title.trim().split(RegExp(r'\s+'));
    if (words.isEmpty) return '♪';
    if (words.length == 1) return words.first.substring(0, 1).toUpperCase();
    return (words.first.substring(0, 1) + words[1].substring(0, 1)).toUpperCase();
  }
}

/// 🎵 Mini Waveform Painter
class _MiniWaveformPainter extends CustomPainter {
  const _MiniWaveformPainter({
    required this.progress,
    required this.animation,
    required this.color,
    this.showProgress = false,
  });

  final double progress;
  final double animation;
  final Color color;
  final bool showProgress;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = 2
      ..style = PaintingStyle.stroke;

    final path = Path();
    final barWidth = 2.0;
    final barSpacing = 1.0;
    final maxHeight = size.height * 0.8;
    
    for (double x = 0; x < size.width; x += barWidth + barSpacing) {
      final normalizedX = x / size.width;
      
      if (showProgress && normalizedX > progress) break;
      
      // Generate pseudo-random height based on position and animation
      final seed = (x * 0.1 + animation * 10).toInt();
      final random = math.Random(seed);
      final height = random.nextDouble() * maxHeight;
      
      final y = (size.height - height) / 2;
      
      path.moveTo(x, y);
      path.lineTo(x, y + height);
    }
    
    canvas.drawPath(path, paint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => true;
}

/// 🔘 Quick Action Button
class _QuickActionButton extends StatelessWidget {
  const _QuickActionButton({
    required this.icon,
    required this.tooltip,
    required this.onPressed,
  });

  final IconData icon;
  final String tooltip;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(AppRadius.md),
          onTap: onPressed,
          child: Container(
            width: 28,
            height: 28,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(AppRadius.md),
              color: Theme.of(context).colorScheme.surfaceContainerHighest.withAlpha(51),
            ),
            child: Icon(
              icon,
              size: 16,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
          ),
        ),
      ),
    );
  }
}

/// 📋 More Options Sheet
class _MoreOptionsSheet extends StatelessWidget {
  const _MoreOptionsSheet({required this.track});

  final track;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    
    return Container(
      margin: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: colorScheme.surface,
        borderRadius: BorderRadius.circular(AppRadius.xl),
        boxShadow: [AppShadows.large],
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          // Header
          Container(
            padding: const EdgeInsets.all(AppSpacing.lg),
            decoration: BoxDecoration(
              border: Border(
                bottom: BorderSide(
                  color: colorScheme.surfaceContainerHighest,
                  width: 1,
                ),
              ),
            ),
            child: Row(
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(AppRadius.md),
                  child: track.albumCoverUrl != null
                      ? Image.network(
                          track.albumCoverUrl!,
                          width: 48,
                          height: 48,
                          fit: BoxFit.cover,
                        )
                      : Container(
                          width: 48,
                          height: 48,
                          decoration: BoxDecoration(
                            color: colorScheme.primary,
                            borderRadius: BorderRadius.circular(AppRadius.md),
                          ),
                          child: Icon(
                            Icons.music_note,
                            color: colorScheme.onPrimary,
                          ),
                        ),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        track.title,
                        style: AppTypography.titleMedium,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      Text(
                        track.artists.map((a) => a.name).join(', '),
                        style: AppTypography.bodyMedium.copyWith(
                          color: colorScheme.onSurfaceVariant,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          // Menu items
          _MenuItem(
            icon: Icons.favorite_border,
            title: 'Add to favorites',
            onTap: () => Navigator.pop(context),
          ),
          _MenuItem(
            icon: Icons.playlist_add,
            title: 'Add to playlist',
            onTap: () => Navigator.pop(context),
          ),
          _MenuItem(
            icon: Icons.download,
            title: 'Download',
            onTap: () => Navigator.pop(context),
          ),
          _MenuItem(
            icon: Icons.share,
            title: 'Share',
            onTap: () => Navigator.pop(context),
          ),
        ],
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

/// 📋 Queue Sheet
class _QueueSheet extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    
    return Container(
      margin: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: colorScheme.surface,
        borderRadius: BorderRadius.circular(AppRadius.xl),
        boxShadow: [AppShadows.large],
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          // Header
          Container(
            padding: const EdgeInsets.all(AppSpacing.lg),
            decoration: BoxDecoration(
              border: Border(
                bottom: BorderSide(
                  color: colorScheme.surfaceContainerHighest,
                  width: 1,
                ),
              ),
            ),
            child: Row(
              children: [
                Icon(
                  Icons.queue_music_rounded,
                  color: colorScheme.primary,
                ),
                const SizedBox(width: AppSpacing.md),
                Text(
                  'Queue',
                  style: AppTypography.titleMedium,
                ),
                const Spacer(),
                TextButton(
                  onPressed: () => Navigator.pop(context),
                  child: Text('Clear'),
                ),
              ],
            ),
          ),
          // Queue items
          Container(
            height: 300,
            child: ListView.builder(
              itemCount: 0, // TODO: Get actual queue count
              itemBuilder: (context, index) {
                return ListTile(
                  leading: CircleAvatar(
                    backgroundColor: colorScheme.primary,
                    child: Text('${index + 1}'),
                  ),
                  title: Text('Track ${index + 1}'),
                  subtitle: Text('Artist ${index + 1}'),
                  trailing: IconButton(
                    icon: Icon(Icons.close),
                    onPressed: () {
                      // TODO: Remove from queue
                    },
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
