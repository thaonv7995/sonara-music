import 'package:flutter/material.dart';

import '../../shared/models/track.dart';
import '../../core/state/app_state.dart';

class TrackTile extends StatelessWidget {
  const TrackTile({super.key, required this.track, required this.state});

  final Track track;
  final AppState state;

  @override
  Widget build(BuildContext context) {
    final isReady = track.status == 'ready' && track.playback != null && track.playback!.url.isNotEmpty;
    final isCurrent = state.current?.id == track.id;
    final isQueued = state.queue.any((item) => item.id == track.id);
    final isFavorite = state.favorites.any((item) => item.id == track.id);

    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;

    return Card(
      color: isCurrent ? colorScheme.primaryContainer.withValues(alpha: 0.3) : colorScheme.surfaceContainerHighest.withValues(alpha: 0.25),
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: isReady ? () => state.playTrack(track) : null,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              _Artwork(initials: _initials(track.title), isReady: isReady, isCurrent: isCurrent),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        Expanded(
                          child: Text(
                            track.title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.titleMedium?.copyWith(
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        if (isQueued)
                          Padding(
                            padding: const EdgeInsets.only(left: 8),
                            child: Text(
                              'In queue',
                              style: theme.textTheme.labelSmall?.copyWith(color: colorScheme.primary),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      track.artists.map((artist) => artist.name).join(', '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodyMedium?.copyWith(color: colorScheme.onSurfaceVariant),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      _formatDuration(track.durationSec),
                      style: theme.textTheme.bodySmall?.copyWith(color: colorScheme.onSurfaceVariant),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 16),
              Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IconButton(
                    tooltip: isQueued ? 'Already in queue' : 'Add to queue',
                    onPressed: isReady && !isQueued ? () => state.enqueueTrack(track) : null,
                    icon: const Icon(Icons.queue_music_rounded),
                  ),
                  IconButton(
                    tooltip: isFavorite ? 'Remove favourite' : 'Add to favourites',
                    onPressed: () => state.toggleFavorite(track.id),
                    icon: Icon(isFavorite ? Icons.favorite : Icons.favorite_border),
                    color: isFavorite ? colorScheme.secondary : null,
                  ),
                ],
              )
            ],
          ),
        ),
      ),
    );
  }

  String _initials(String title) {
    final words = title.trim().split(RegExp(r'\s+'));
    if (words.isEmpty) return '♪';
    if (words.length == 1) return words.first.substring(0, 1).toUpperCase();
    return (words.first.substring(0, 1) + words[1].substring(0, 1)).toUpperCase();
  }

  String _formatDuration(int? seconds) {
    if (seconds == null || seconds <= 0) return '0:00';
    final minutes = seconds ~/ 60;
    final remaining = seconds % 60;
    return '${minutes.toString()}:${remaining.toString().padLeft(2, '0')}';
  }
}

class _Artwork extends StatelessWidget {
  const _Artwork({required this.initials, required this.isReady, required this.isCurrent});

  final String initials;
  final bool isReady;
  final bool isCurrent;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    return AnimatedContainer(
      duration: const Duration(milliseconds: 250),
      width: 56,
      height: 56,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(18),
        color: isCurrent
            ? colorScheme.primaryContainer.withValues(alpha: 0.6)
            : colorScheme.surfaceContainerHighest.withValues(alpha: isReady ? 0.4 : 0.2),
        border: Border.all(
          color: isCurrent ? colorScheme.primary : colorScheme.surfaceTint.withValues(alpha: 0.3),
        ),
      ),
      child: Center(
        child: Text(
          initials,
          style: Theme.of(context).textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.bold,
                color: isCurrent ? colorScheme.onPrimaryContainer : colorScheme.primary,
              ),
        ),
      ),
    );
  }
}
