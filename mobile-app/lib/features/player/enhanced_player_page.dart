import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:glassmorphism/glassmorphism.dart';
import 'package:just_audio/just_audio.dart';
import 'dart:ui';

import '../../shared/models/track.dart';
import '../../core/audio/track_player_service.dart';
import '../../core/state/app_state.dart';
import '../../core/storage/offline_manager.dart';
import '../../core/design_system/app_design_system.dart';

/// 🎵 Enhanced PlayerPage với Immersive Experience
/// 
/// Full-screen player với:
/// - Dynamic background từ album art
/// - Animated album art transitions
/// - Immersive full-screen experience
/// - Lyrics display integration
/// - Up-next queue display
/// - Gesture controls (swipe to dismiss)
/// - Blur effects và glassmorphism

class EnhancedPlayerPage extends StatefulWidget {
  const EnhancedPlayerPage({super.key});

  @override
  State<EnhancedPlayerPage> createState() => _EnhancedPlayerPageState();
}

class _EnhancedPlayerPageState extends State<EnhancedPlayerPage>
    with TickerProviderStateMixin {
  late AnimationController _albumArtController;
  late AnimationController _backgroundController;
  late AnimationController _lyricsController;
  late Animation<double> _albumArtAnimation;
  late Animation<double> _backgroundAnimation;
  late Animation<double> _lyricsAnimation;
  
  bool _showLyrics = false;
  bool _showQueue = false;
  String? _currentAlbumArtUrl;

  @override
  void initState() {
    super.initState();
    _albumArtController = AnimationController(
      duration: AppAnimations.slow,
      vsync: this,
    );
    _backgroundController = AnimationController(
      duration: AppAnimations.slow,
      vsync: this,
    );
    _lyricsController = AnimationController(
      duration: AppAnimations.normal,
      vsync: this,
    );
    
    _albumArtAnimation = Tween<double>(
      begin: 0.0,
      end: 1.0,
    ).animate(CurvedAnimation(
      parent: _albumArtController,
      curve: AppAnimations.easeInOut,
    ));
    
    _backgroundAnimation = Tween<double>(
      begin: 0.0,
      end: 1.0,
    ).animate(CurvedAnimation(
      parent: _backgroundController,
      curve: AppAnimations.easeInOut,
    ));
    
    _lyricsAnimation = Tween<double>(
      begin: 0.0,
      end: 1.0,
    ).animate(CurvedAnimation(
      parent: _lyricsController,
      curve: AppAnimations.easeInOut,
    ));
    
    _albumArtController.forward();
    _backgroundController.forward();
  }

  @override
  void dispose() {
    _albumArtController.dispose();
    _backgroundController.dispose();
    _lyricsController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final playerService = Provider.of<TrackPlayerService>(context);
    final offlineManager = Provider.of<OfflineManager>(context);

    return Scaffold(
      extendBodyBehindAppBar: true,
      body: StreamBuilder<int?>(
        stream: playerService.currentIndexStream,
        builder: (context, snapshot) {
          final currentTrack = playerService.currentTrack;
          
          if (currentTrack == null) {
            return _buildEmptyState();
          }

          // Update album art animation when track changes
          if (_currentAlbumArtUrl != currentTrack.albumCoverUrl) {
            _currentAlbumArtUrl = currentTrack.albumCoverUrl;
            _albumArtController.reset();
            _albumArtController.forward();
          }

          return _buildPlayerContent(context, currentTrack, playerService, offlineManager);
        },
      ),
    );
  }

  Widget _buildEmptyState() {
    return Container(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            AppColors.background,
            AppColors.surface,
          ],
        ),
      ),
      child: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(
              Icons.music_note,
              size: 80,
              color: AppColors.onSurfaceVariant,
            ),
            const SizedBox(height: AppSpacing.lg),
            Text(
              'No track selected',
              style: AppTypography.headlineMedium.copyWith(
                color: AppColors.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              'Select a track to start playing',
              style: AppTypography.bodyLarge.copyWith(
                color: AppColors.onSurfaceVariant,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildPlayerContent(BuildContext context, Track currentTrack, TrackPlayerService playerService, OfflineManager offlineManager) {
    return GestureDetector(
      onPanUpdate: (details) {
        // Swipe down to dismiss
        if (details.delta.dy > 0) {
          Navigator.pop(context);
        }
      },
      child: Container(
        width: double.infinity,
        height: double.infinity,
        child: Stack(
          children: [
            // Dynamic Background
            _buildDynamicBackground(currentTrack),
            
            // Content
            SafeArea(
              child: Column(
                children: [
                  // App Bar
                  _buildAppBar(context, currentTrack),
                  
                  // Main Content
                  Expanded(
                    child: _showLyrics 
                        ? _buildLyricsView(currentTrack)
                        : _buildMainContent(context, currentTrack, playerService),
                  ),
                  
                  // Controls
                  _buildControls(context, playerService),
                  
                  // Queue (if shown)
                  if (_showQueue) _buildQueueView(playerService),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildDynamicBackground(Track currentTrack) {
    return AnimatedBuilder(
      animation: _backgroundAnimation,
      builder: (context, child) {
        return Container(
          width: double.infinity,
          height: double.infinity,
          child: Stack(
            children: [
              // Album Art Background
              if (currentTrack.albumCoverUrl != null)
                Positioned.fill(
                  child: Image.network(
                    currentTrack.albumCoverUrl!,
                    fit: BoxFit.cover,
                    errorBuilder: (context, error, stackTrace) => _buildGradientBackground(),
                  ),
                ),
              
              // Gradient Overlay
              Positioned.fill(
                child: Container(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [
                        Colors.black.withAlpha(128),
                        Colors.black.withAlpha(179),
                        Colors.black.withAlpha(230),
                      ],
                      stops: const [0.0, 0.5, 1.0],
                    ),
                  ),
                ),
              ),
              
              // Blur Effect
              Positioned.fill(
                child: BackdropFilter(
                  filter: ImageFilter.blur(sigmaX: 20, sigmaY: 20),
                  child: Container(
                    color: Colors.transparent,
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildGradientBackground() {
    return Container(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            AppColors.primary.withAlpha(128),
            AppColors.secondary.withAlpha(128),
            AppColors.tertiary.withAlpha(128),
          ],
        ),
      ),
    );
  }

  Widget _buildAppBar(BuildContext context, Track currentTrack) {
    return Padding(
      padding: const EdgeInsets.all(AppSpacing.lg),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          // Back Button
          GlassmorphicContainer(
            width: 44,
            height: 44,
            borderRadius: AppRadius.lg,
            blur: 10,
            alignment: Alignment.center,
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
            child: IconButton(
              icon: const Icon(Icons.keyboard_arrow_down),
              color: AppColors.surface,
              onPressed: () => Navigator.pop(context),
            ),
          ),
          
          // Track Info
          Expanded(
            child: Column(
              children: [
                Text(
                  'Now Playing',
                  style: AppTypography.labelMedium.copyWith(
                    color: AppColors.surface.withAlpha(179),
                  ),
                ),
                Text(
                  currentTrack.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.titleMedium.copyWith(
                    color: AppColors.surface,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
          
          // More Options
          GlassmorphicContainer(
            width: 44,
            height: 44,
            borderRadius: AppRadius.lg,
            blur: 10,
            alignment: Alignment.center,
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
            child: IconButton(
              icon: const Icon(Icons.more_vert),
              color: AppColors.surface,
              onPressed: () => _showOptionsSheet(context, currentTrack),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildMainContent(BuildContext context, Track currentTrack, TrackPlayerService playerService) {
    return Column(
      children: [
        const Spacer(),
        
        // Album Art
        _buildAlbumArt(currentTrack),
        
        const Spacer(),
        
        // Track Info
        _buildTrackInfo(context, currentTrack),
        
        const SizedBox(height: AppSpacing.xl),
      ],
    );
  }

  Widget _buildAlbumArt(Track currentTrack) {
    return AnimatedBuilder(
      animation: _albumArtAnimation,
      builder: (context, child) {
        return Transform.scale(
          scale: _albumArtAnimation.value,
          child: Container(
            width: 300,
            height: 300,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(AppRadius.xxxl),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withAlpha(128),
                  blurRadius: 40,
                  spreadRadius: 0,
                ),
              ],
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(AppRadius.xxxl),
              child: currentTrack.albumCoverUrl != null
                  ? Image.network(
                      currentTrack.albumCoverUrl!,
                      width: 300,
                      height: 300,
                      fit: BoxFit.cover,
                      errorBuilder: (context, error, stackTrace) => _buildAlbumArtFallback(currentTrack),
                    )
                  : _buildAlbumArtFallback(currentTrack),
            ),
          ),
        );
      },
    );
  }

  Widget _buildAlbumArtFallback(Track currentTrack) {
    final initials = _getInitials(currentTrack.title);
    return Container(
      width: 300,
      height: 300,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppRadius.xxxl),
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
          style: AppTypography.displayLarge.copyWith(
            color: AppColors.surface,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
    );
  }

  Widget _buildTrackInfo(BuildContext context, Track currentTrack) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.xl),
      child: Column(
        children: [
          Text(
            currentTrack.title,
            textAlign: TextAlign.center,
            style: AppTypography.headlineMedium.copyWith(
              color: AppColors.surface,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          Text(
            currentTrack.artists.map((artist) => artist.name).join(', '),
            textAlign: TextAlign.center,
            style: AppTypography.titleMedium.copyWith(
              color: AppColors.surface.withAlpha(179),
            ),
          ),
          if (currentTrack.albumTitle != null) ...[
            const SizedBox(height: AppSpacing.xs),
            Text(
              currentTrack.albumTitle!,
              textAlign: TextAlign.center,
              style: AppTypography.bodyLarge.copyWith(
                color: AppColors.surface.withAlpha(128),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildControls(BuildContext context, TrackPlayerService playerService) {
    return Padding(
      padding: const EdgeInsets.all(AppSpacing.lg),
      child: Column(
        children: [
          // Progress Bar
          _buildProgressBar(playerService),
          
          const SizedBox(height: AppSpacing.lg),
          
          // Control Buttons
          _buildControlButtons(context, playerService),
          
          const SizedBox(height: AppSpacing.lg),
          
          // Additional Controls
          _buildAdditionalControls(context, playerService),
        ],
      ),
    );
  }

  Widget _buildProgressBar(TrackPlayerService playerService) {
    return StreamBuilder<ProgressState>(
      stream: playerService.progressStateStream,
      builder: (context, snapshot) {
        final progressState = snapshot.data;
        final position = progressState?.current ?? Duration.zero;
        final total = progressState?.total ?? Duration.zero;
        final progress = total.inMilliseconds > 0 
            ? position.inMilliseconds / total.inMilliseconds 
            : 0.0;

        return Column(
          children: [
            // Time Labels
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    _formatDuration(position),
                    style: AppTypography.bodySmall.copyWith(
                      color: AppColors.surface.withAlpha(179),
                    ),
                  ),
                  Text(
                    _formatDuration(total),
                    style: AppTypography.bodySmall.copyWith(
                      color: AppColors.surface.withAlpha(179),
                    ),
                  ),
                ],
              ),
            ),
            
            const SizedBox(height: AppSpacing.sm),
            
            // Progress Slider
            SliderTheme(
              data: SliderTheme.of(context).copyWith(
                activeTrackColor: AppColors.primary,
                inactiveTrackColor: AppColors.surface.withAlpha(51),
                thumbColor: AppColors.primary,
                overlayColor: AppColors.primary.withAlpha(51),
                trackHeight: 4,
                thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 8),
              ),
              child: Slider(
                value: progress,
                onChanged: (value) {
                  if (total > Duration.zero) {
                    final target = Duration(
                      milliseconds: (total.inMilliseconds * value).round(),
                    );
                    playerService.seek(target);
                  }
                },
              ),
            ),
          ],
        );
      },
    );
  }

  Widget _buildControlButtons(BuildContext context, TrackPlayerService playerService) {
    final appState = context.watch<AppState>();
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceEvenly,
      children: [
        // Shuffle
        _buildControlButton(
          icon: Icons.shuffle,
          onPressed: () {
            // TODO: Toggle shuffle
          },
        ),
        
        // Previous
        _buildControlButton(
          icon: Icons.skip_previous,
          size: 32,
          onPressed: appState.history.isNotEmpty ? () => appState.skipPrevious() : null,
        ),
        
        // Play/Pause
        _buildPlayPauseButton(context, playerService),
        
        // Next
        _buildControlButton(
          icon: Icons.skip_next,
          size: 32,
          onPressed: () => appState.skipNext(),
        ),
        
        // Repeat
        _buildControlButton(
          icon: Icons.repeat,
          onPressed: () {
            // TODO: Toggle repeat
          },
        ),
      ],
    );
  }

  Widget _buildControlButton({
    required IconData icon,
    required VoidCallback onPressed,
    double size = 24,
  }) {
    return GlassmorphicContainer(
      width: 48,
      height: 48,
      borderRadius: AppRadius.lg,
      blur: 10,
      alignment: Alignment.center,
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
      child: IconButton(
        icon: Icon(icon),
        iconSize: size,
        color: AppColors.surface,
        onPressed: onPressed,
      ),
    );
  }

  Widget _buildPlayPauseButton(BuildContext context, TrackPlayerService playerService) {
    return StreamBuilder<PlayerState>(
      stream: playerService.playerStateStream,
      builder: (context, snapshot) {
        final playerState = snapshot.data;
        final playing = playerState?.playing ?? false;
        final processingState = playerState?.processingState;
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
            width: 72,
            height: 72,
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
                  blurRadius: 20,
                  spreadRadius: 0,
                ),
              ],
            ),
            child: Center(
              child: isBuffering
                  ? SizedBox(
                      width: 32,
                      height: 32,
                      child: CircularProgressIndicator(
                        strokeWidth: 3,
                        valueColor: AlwaysStoppedAnimation<Color>(AppColors.surface),
                      ),
                    )
                  : Icon(
                      playing ? Icons.pause_rounded : Icons.play_arrow_rounded,
                      size: 36,
                      color: AppColors.surface,
                    ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildAdditionalControls(BuildContext context, TrackPlayerService playerService) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceEvenly,
      children: [
        // Lyrics
        _buildAdditionalButton(
          icon: Icons.lyrics,
          label: 'Lyrics',
          onPressed: () {
            setState(() {
              _showLyrics = !_showLyrics;
              if (_showLyrics) {
                _lyricsController.forward();
              } else {
                _lyricsController.reverse();
              }
            });
          },
        ),
        
        // Queue
        _buildAdditionalButton(
          icon: Icons.queue_music,
          label: 'Queue',
          onPressed: () {
            setState(() {
              _showQueue = !_showQueue;
            });
          },
        ),
        
        // Download
        _buildAdditionalButton(
          icon: Icons.download,
          label: 'Download',
          onPressed: () {
            // TODO: Download track
          },
        ),
      ],
    );
  }

  Widget _buildAdditionalButton({
    required IconData icon,
    required String label,
    required VoidCallback onPressed,
  }) {
    return GestureDetector(
      onTap: onPressed,
      child: Column(
        children: [
          GlassmorphicContainer(
            width: 48,
            height: 48,
            borderRadius: AppRadius.lg,
            blur: 10,
            alignment: Alignment.center,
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
            child: Icon(
              icon,
              color: AppColors.surface,
              size: 20,
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            label,
            style: AppTypography.bodySmall.copyWith(
              color: AppColors.surface.withAlpha(179),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildLyricsView(Track currentTrack) {
    return AnimatedBuilder(
      animation: _lyricsAnimation,
      builder: (context, child) {
        return Opacity(
          opacity: _lyricsAnimation.value,
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Column(
              children: [
                Text(
                  'Lyrics',
                  style: AppTypography.headlineSmall.copyWith(
                    color: AppColors.surface,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: AppSpacing.lg),
                Expanded(
                  child: Center(
                    child: Text(
                      'Lyrics not available',
                      style: AppTypography.bodyLarge.copyWith(
                        color: AppColors.surface.withAlpha(179),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildQueueView(TrackPlayerService playerService) {
    return Container(
      height: 200,
      margin: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: AppColors.surface.withAlpha(51),
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(
          color: AppColors.surface.withAlpha(51),
          width: 1,
        ),
      ),
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Up Next',
                  style: AppTypography.titleMedium.copyWith(
                    color: AppColors.surface,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.close),
                  color: AppColors.surface,
                  onPressed: () {
                    setState(() {
                      _showQueue = false;
                    });
                  },
                ),
              ],
            ),
          ),
          Expanded(
            child: ListView.builder(
              itemCount: playerService.queue.length,
              itemBuilder: (context, index) {
                final track = playerService.queue[index];
                return ListTile(
                  leading: CircleAvatar(
                    backgroundColor: AppColors.primary,
                    child: Text('${index + 1}'),
                  ),
                  title: Text(
                    track.title,
                    style: AppTypography.bodyMedium.copyWith(
                      color: AppColors.surface,
                    ),
                  ),
                  subtitle: Text(
                    track.artists.map((a) => a.name).join(', '),
                    style: AppTypography.bodySmall.copyWith(
                      color: AppColors.surface.withAlpha(179),
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  void _showOptionsSheet(BuildContext context, Track currentTrack) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (context) => _OptionsSheet(track: currentTrack),
    );
  }

  String _formatDuration(Duration duration) {
    final minutes = duration.inMinutes;
    final seconds = duration.inSeconds % 60;
    return '${minutes.toString().padLeft(2, '0')}:${seconds.toString().padLeft(2, '0')}';
  }

  String _getInitials(String title) {
    final words = title.trim().split(RegExp(r'\s+'));
    if (words.isEmpty) return '♪';
    if (words.length == 1) return words.first.substring(0, 1).toUpperCase();
    return (words.first.substring(0, 1) + words[1].substring(0, 1)).toUpperCase();
  }
}

/// 📋 Options Sheet Component
class _OptionsSheet extends StatelessWidget {
  const _OptionsSheet({required this.track});

  final Track track;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: AppColors.surface,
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
                  color: AppColors.surfaceContainerHighest,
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
                            color: AppColors.primary,
                            borderRadius: BorderRadius.circular(AppRadius.md),
                          ),
                          child: Icon(
                            Icons.music_note,
                            color: AppColors.surface,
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
                          color: AppColors.onSurfaceVariant,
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
                color: AppColors.onSurfaceVariant,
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
