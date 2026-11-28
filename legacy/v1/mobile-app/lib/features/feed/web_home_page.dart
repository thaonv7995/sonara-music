import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/state/app_state.dart';
import '../../core/design_system/app_design_system.dart';
import '../../shared/models/track.dart';
import '../../shared/widgets/modern_track_card.dart';
import '../player/enhanced_player_bar.dart';

/// 🏠 Home Page matching web app structure
/// 
/// Sections:
/// - Quick picks (horizontal scroll, max 8)
/// - Favourites (if selectedFilter is 'For you')
/// - Newly Added (if selectedFilter is 'For you')
/// - Random Picks (horizontal scroll, max 8)
/// - All tracks (based on selectedFilter)

class WebHomePage extends StatefulWidget {
  const WebHomePage({super.key});

  @override
  State<WebHomePage> createState() => _WebHomePageState();
}

class _WebHomePageState extends State<WebHomePage> {
  static const _filters = <String>[
    'For you',
    'Favourites',
    'Recently played',
    'Queue',
  ];
  
  late final ScrollController _scrollController;
  final _loaderRef = <int, GlobalKey>{};
  int _currentPage = 1;

  @override
  void initState() {
    super.initState();
    _scrollController = ScrollController();
    _scrollController.addListener(_onScroll);
  }

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  void _onScroll() {
    final state = context.read<AppState>();
    if (_scrollController.position.pixels >= 
        _scrollController.position.maxScrollExtent * 0.8) {
      if (state.hasMoreTracks && !state.loading) {
        state.loadTracks(loadMore: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Consumer<AppState>(
        builder: (context, state, child) {
          return CustomScrollView(
            controller: _scrollController,
            slivers: [
              // Header with Search
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Personal Music',
                        style: AppTypography.displaySmall.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              
              // Filter Tabs
              SliverToBoxAdapter(
                child: Container(
                  height: 60,
                  padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                  child: ListView.builder(
                    scrollDirection: Axis.horizontal,
                    itemCount: _filters.length,
                    itemBuilder: (context, index) {
                      final filter = _filters[index];
                      final isSelected = state.selectedFilter == filter;
                      
                      return Padding(
                        padding: const EdgeInsets.only(right: AppSpacing.md),
                        child: GestureDetector(
                          onTap: () => state.setSelectedFilter(filter),
                          child: AnimatedContainer(
                            duration: AppAnimations.quick,
                            padding: const EdgeInsets.symmetric(
                              horizontal: AppSpacing.lg,
                              vertical: AppSpacing.sm,
                            ),
                            decoration: BoxDecoration(
                              color: isSelected
                                  ? AppColors.primary
                                  : Theme.of(context).colorScheme.surfaceContainerHighest,
                              borderRadius: BorderRadius.circular(AppRadius.lg),
                            ),
                            child: Center(
                              child: Text(
                                filter,
                                style: AppTypography.labelLarge.copyWith(
                                  color: isSelected 
                                      ? AppColors.surface 
                                      : Theme.of(context).colorScheme.onSurfaceVariant,
                                  fontWeight: isSelected ? FontWeight.w600 : FontWeight.w400,
                                ),
                              ),
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
              ),
              
              // Quick picks (only for 'For you')
              if (state.selectedFilter == 'For you' && state.quickPickTracks.isNotEmpty)
                _buildHorizontalSection(
                  title: 'Quick picks',
                  tracks: state.quickPickTracks,
                  state: state,
                  onReload: state.reloadQuickPicks,
                ),
              
              // Favourites (only for 'For you')
              if (state.selectedFilter == 'For you' && state.readyFavourites.isNotEmpty)
                _buildGridSection(
                  title: 'Favourites',
                  tracks: state.readyFavourites,
                  state: state,
                ),
              
              // Newly Added (only for 'For you')
              if (state.selectedFilter == 'For you' && state.newlyAddedTracks.isNotEmpty)
                _buildGridSection(
                  title: 'Newly Added',
                  tracks: state.newlyAddedTracks,
                  state: state,
                ),
              
              // Random Picks (only for 'For you')
              if (state.selectedFilter == 'For you' && state.randomTracks.isNotEmpty)
                _buildHorizontalSection(
                  title: 'Random Picks',
                  tracks: state.randomTracks,
                  state: state,
                  onReload: state.reloadRandomPicks,
                ),
              
              // All tracks section header
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.only(
                    top: AppSpacing.xl,
                    left: AppSpacing.lg,
                    right: AppSpacing.lg,
                    bottom: AppSpacing.md,
                  ),
                  child: Text(
                    state.selectedFilter == 'For you' ? 'All tracks' : state.selectedFilter,
                    style: AppTypography.headlineSmall.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ),

              // All tracks grid
              _buildAllTracksGrid(state),
              
              // Bottom padding
              const SliverToBoxAdapter(
                child: SizedBox(height: AppSpacing.xxl),
              ),
            ],
          );
        },
      ),
      bottomNavigationBar: const EnhancedPlayerBar(),
    );
  }

  Widget _buildHorizontalSection({
    required String title,
    required List<Track> tracks,
    required AppState state,
    VoidCallback? onReload,
  }) {
    return SliverToBoxAdapter(
      child: Padding(
        padding: const EdgeInsets.only(
          top: AppSpacing.xl,
          left: AppSpacing.lg,
          right: AppSpacing.lg,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  title,
                  style: AppTypography.headlineSmall.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                if (onReload != null)
                  IconButton(
                    icon: const Icon(Icons.shuffle, size: 18),
                    onPressed: onReload,
                    tooltip: 'Shuffle tracks',
                  ),
              ],
            ),
            const SizedBox(height: AppSpacing.md),
            SizedBox(
              height: 200,
              child: ListView.builder(
                scrollDirection: Axis.horizontal,
                itemCount: tracks.length,
                itemBuilder: (context, index) {
                  final track = tracks[index];
                  return Padding(
                    padding: const EdgeInsets.only(right: AppSpacing.md),
                    child: SizedBox(
                      width: 140,
                      child: ModernTrackCard(
                        track: track,
                        isPlaying: state.current?.id == track.id && state.isPlaying,
                        isFavorite: state.favorites.any((t) => t.id == track.id),
                        onTap: () => state.playTrack(track),
                        onPlayPause: () => state.playTrack(track),
                        onFavoriteToggle: () => state.toggleFavorite(track.id),
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildGridSection({
    required String title,
    required List<Track> tracks,
    required AppState state,
  }) {
    return SliverPadding(
      padding: const EdgeInsets.only(
        top: AppSpacing.xl,
        left: AppSpacing.lg,
        right: AppSpacing.lg,
      ),
      sliver: SliverMainAxisGroup(
        slivers: [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.md),
              child: Text(
                title,
                style: AppTypography.headlineSmall.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ),
          SliverGrid(
            gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
              maxCrossAxisExtent: 200, // Responsive grid
              childAspectRatio: 0.75,
              crossAxisSpacing: AppSpacing.md,
              mainAxisSpacing: AppSpacing.md,
            ),
            delegate: SliverChildBuilderDelegate(
              (context, index) {
                final track = tracks[index];
                return ModernTrackCard(
                  track: track,
                  isPlaying: state.current?.id == track.id && state.isPlaying,
                  isFavorite: state.favorites.any((t) => t.id == track.id),
                  onTap: () => state.playTrack(track),
                  onPlayPause: () => state.playTrack(track),
                  onFavoriteToggle: () => state.toggleFavorite(track.id),
                );
              },
              childCount: tracks.length,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildAllTracksGrid(AppState state) {
    final feedTracks = state.feedTracks;
    
    // Show loading only on initial load (no tracks at all)
    if (state.loading && state.tracks.isEmpty && !state.initialized) {
      return const SliverToBoxAdapter(
        child: Center(
          child: Padding(
            padding: EdgeInsets.all(AppSpacing.xl),
            child: CircularProgressIndicator(),
          ),
        ),
      );
    }
    
    // If we have tracks (even if feedTracks is empty due to filter), show them
    if (state.tracks.isNotEmpty && feedTracks.isEmpty && !state.loading) {
      // Empty state due to filter
      return SliverToBoxAdapter(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.xl),
            child: Text(
              'No ${state.selectedFilter.toLowerCase()} tracks found',
              style: AppTypography.bodyMedium.copyWith(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
              ),
            ),
          ),
        ),
      );
    }
    
    // Show empty state if no tracks at all
    if (feedTracks.isEmpty && state.tracks.isEmpty && !state.loading && state.initialized) {
      return SliverToBoxAdapter(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.xl),
            child: Text(
              'No tracks found',
              style: AppTypography.bodyMedium.copyWith(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
              ),
            ),
          ),
        ),
      );
    }
    
    // Show tracks (even if feedTracks is empty, show something)
    final tracksToShow = feedTracks.isEmpty ? state.readyTracks : feedTracks;
    
    if (tracksToShow.isEmpty) {
      return const SliverToBoxAdapter(child: SizedBox.shrink());
    }

    return SliverPadding(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
      sliver: SliverMainAxisGroup(
        slivers: [
          SliverGrid(
            gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
              maxCrossAxisExtent: 200, // Responsive grid
              childAspectRatio: 0.75,
              crossAxisSpacing: AppSpacing.md,
              mainAxisSpacing: AppSpacing.md,
            ),
            delegate: SliverChildBuilderDelegate(
              (context, index) {
                final track = tracksToShow[index];
                return ModernTrackCard(
                  track: track,
                  isPlaying: state.current?.id == track.id && state.isPlaying,
                  isFavorite: state.favorites.any((t) => t.id == track.id),
                  onTap: () => state.playTrack(track),
                  onPlayPause: () => state.playTrack(track),
                  onFavoriteToggle: () => state.toggleFavorite(track.id),
                );
              },
              childCount: tracksToShow.length,
            ),
          ),
          // Loader for infinite scroll
          SliverToBoxAdapter(
            child: Column(
              children: [
                if (state.loading)
                  const Padding(
                    padding: EdgeInsets.all(AppSpacing.lg),
                    child: Center(child: CircularProgressIndicator()),
                  ),
                SizedBox(height: 20, key: _loaderRef[feedTracks.length] ??= GlobalKey()),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

