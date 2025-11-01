import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:provider/provider.dart';

import '../../shared/models/track.dart';
import '../../core/audio/track_player_service.dart';
import '../../core/storage/offline_manager.dart';
import '../../shared/widgets/player_controls.dart';

class PlayerPage extends StatelessWidget {
  const PlayerPage({super.key});

  @override
  Widget build(BuildContext context) {
    final playerService = Provider.of<TrackPlayerService>(context);
    final offlineManager = Provider.of<OfflineManager>(context);

    return Scaffold(
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.keyboard_arrow_down),
          onPressed: () => Navigator.pop(context),
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.more_vert),
            onPressed: () => _showOptionsSheet(context),
          ),
        ],
      ),
      extendBodyBehindAppBar: true,
      body: Container(
        width: double.infinity,
        height: double.infinity,
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [
              Color(0xFF05070B),
              Color(0xFF0A0D14),
              Color(0xFF111722),
            ],
            stops: [0.0, 0.5, 1.0],
          ),
        ),
        child: StreamBuilder<int?>(
          stream: playerService.currentIndexStream,
          builder: (context, snapshot) {
            final currentTrack = playerService.currentTrack;
            if (currentTrack == null) {
              return const Center(
                child: Text('Không có bài hát nào đang phát'),
              );
            }

            return SingleChildScrollView(
              child: Column(
                children: [
                  const SizedBox(height: 100),
                  _buildAlbumArt(context, currentTrack),
                  const SizedBox(height: 40),
                  _buildTrackInfo(context, currentTrack),
                  const SizedBox(height: 40),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 24),
                    child: PlayerControls(
                      playerService: playerService,
                      showProgressBar: true,
                    ),
                  ),
                  const SizedBox(height: 20),
                  _buildExtraControls(context, playerService, currentTrack, offlineManager),
                  const SizedBox(height: 40),
                  _buildUpNextSection(context, playerService),
                ],
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _buildAlbumArt(BuildContext context, Track track) {
    return Hero(
      tag: 'album-art-${track.id}',
      child: Container(
        width: MediaQuery.of(context).size.width * 0.75,
        height: MediaQuery.of(context).size.width * 0.75,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(24),
          border: Border.all(
            color: const Color(0xFF334155),
            width: 2,
          ),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.4),
              blurRadius: 30,
              offset: const Offset(0, 15),
            ),
            BoxShadow(
              color: const Color(0xFF67BBFF).withValues(alpha: 0.1),
              blurRadius: 40,
              offset: const Offset(0, 20),
            ),
          ],
          image: track.albumCoverUrl != null
              ? DecorationImage(
                  image: NetworkImage(track.albumCoverUrl!),
                  fit: BoxFit.cover,
                )
              : null,
        ),
        child: track.albumCoverUrl == null
            ? Container(
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [Color(0xFF67BBFF), Color(0xFF4A90E2)],
                  ),
                  borderRadius: BorderRadius.circular(24),
                ),
                child: Center(
                  child: Text(
                    track.title[0].toUpperCase(),
                    style: const TextStyle(
                      fontSize: 80,
                      fontWeight: FontWeight.w700,
                      color: Color(0xFF0A0D14),
                    ),
                  ),
                ),
              )
            : null,
      ),
    ).animate().fadeIn(duration: 500.ms).slideY(
          begin: 0.1,
          end: 0,
          duration: 500.ms,
          curve: Curves.easeOutQuad,
        );
  }

  Widget _buildTrackInfo(BuildContext context, Track track) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 24),
      child: Column(
        children: [
          Text(
            track.title,
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 28,
              fontWeight: FontWeight.w700,
              color: Color(0xFFF1F5F9),
            ),
          ),
          const SizedBox(height: 8),
          Text(
            track.artists.map((artist) => artist.name).join(', '),
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w500,
              color: Color(0xFF94A3B8),
            ),
          ),
          if (track.albumTitle != null) ...[
            const SizedBox(height: 4),
            Text(
              track.albumTitle!,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w400,
                color: Color(0xFF64748B),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildExtraControls(BuildContext context, TrackPlayerService playerService, Track track, OfflineManager offlineManager) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 24),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: [
          StreamBuilder<double>(
            stream: playerService.player.speedStream,
            builder: (context, snapshot) {
              final speed = snapshot.data ?? 1.0;
              return IconButton(
                tooltip: 'Playback speed',
                onPressed: () => _showSpeedDialog(context, playerService),
                icon: Text(
                  '${speed}x',
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w600,
                    color: Color(0xFF67BBFF),
                  ),
                ),
              );
            },
          ),
          IconButton(
            tooltip: 'Download for offline',
            onPressed: () async {
              // TODO: Implement offline download
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Offline download coming soon')),
              );
            },
            icon: const Icon(Icons.cloud_download),
          ),
          IconButton(
            tooltip: 'Share',
            onPressed: () => _shareTrack(context, track),
            icon: const Icon(Icons.share_rounded),
          ),
        ],
      ),
    );
  }

  Widget _buildUpNextSection(BuildContext context, TrackPlayerService playerService) {
    return StreamBuilder<List<Track>>(
      stream: playerService.playlistStream,
      builder: (context, snapshot) {
        final playlist = snapshot.data ?? [];
        if (playlist.length <= 1) {
          return const SizedBox.shrink();
        }

        return Container(
          margin: const EdgeInsets.symmetric(horizontal: 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Up next',
                style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w700,
                  color: Color(0xFFF1F5F9),
                ),
              ),
              const SizedBox(height: 16),
              ...playlist.skip(1).take(3).map((track) => Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: const Color(0xFF0F172A),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: const Color(0xFF1E293B),
                    width: 1,
                  ),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 50,
                      height: 50,
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [Color(0xFF67BBFF), Color(0xFF4A90E2)],
                        ),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Center(
                        child: Text(
                          track.title[0].toUpperCase(),
                          style: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFF0A0D14),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            track.title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w600,
                              color: Color(0xFFF1F5F9),
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            track.artists.map((artist) => artist.name).join(', '),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 14,
                              color: Color(0xFF94A3B8),
                            ),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      onPressed: () => playerService.playTrack(track),
                      icon: const Icon(Icons.play_arrow_rounded),
                    ),
                  ],
                ),
              )),
            ],
          ),
        );
      },
    );
  }

  void _showSpeedDialog(BuildContext context, TrackPlayerService playerService) {
    showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Playback Speed'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            StreamBuilder<double>(
              stream: playerService.player.speedStream,
              builder: (context, snapshot) {
                final currentSpeed = snapshot.data ?? 1.0;
                return Column(
                  children: [0.5, 0.75, 1.0, 1.25, 1.5, 2.0].map((speed) {
                    return ListTile(
                      title: Text('${speed}x'),
                      leading: Icon(
                        currentSpeed == speed ? Icons.radio_button_checked : Icons.radio_button_unchecked,
                        color: currentSpeed == speed ? Theme.of(context).colorScheme.primary : null,
                      ),
                      onTap: () {
                        playerService.setSpeed(speed);
                        Navigator.of(context).pop();
                      },
                    );
                  }).toList(),
                );
              },
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Cancel'),
          ),
        ],
      ),
    );
  }

  void _showOptionsSheet(BuildContext context) {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF0F1522),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text(
                'Track Options',
                style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w700,
                  color: Color(0xFFF1F5F9),
                ),
              ),
              const SizedBox(height: 20),
              ListTile(
                leading: const Icon(Icons.queue_music_rounded),
                title: const Text('Add to Queue'),
                onTap: () {
                  Navigator.of(context).pop();
                  // TODO: Implement add to queue
                },
              ),
              ListTile(
                leading: const Icon(Icons.favorite_border_rounded),
                title: const Text('Add to Favorites'),
                onTap: () {
                  Navigator.of(context).pop();
                  // TODO: Implement add to favorites
                },
              ),
              ListTile(
                leading: const Icon(Icons.share_rounded),
                title: const Text('Share Track'),
                onTap: () {
                  Navigator.of(context).pop();
                  // TODO: Implement share
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _shareTrack(BuildContext context, Track track) {
    // TODO: Implement share functionality
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Sharing ${track.title}')),
    );
  }
}
