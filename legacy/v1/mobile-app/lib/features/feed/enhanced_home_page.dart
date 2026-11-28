import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:glassmorphism/glassmorphism.dart';

import '../../core/state/app_state.dart';
import '../../core/design_system/app_design_system.dart';
import '../../shared/models/track.dart';
import '../player/enhanced_player_bar.dart';
import '../settings/enhanced_settings_page.dart';
import '../debug/debug_page.dart';
import '../../core/animations/page_transitions.dart';

/// 🏠 Enhanced HomePage với Hero Section và Horizontal Scrolling
/// 
/// Modern homepage với:
/// - Hero section với featured content
/// - Horizontal scrolling sections
/// - Staggered animations
/// - Glassmorphism effects
/// - Interactive search bar
/// - Quick access buttons

class EnhancedHomePage extends StatefulWidget {
  const EnhancedHomePage({super.key});

  @override
  State<EnhancedHomePage> createState() => _EnhancedHomePageState();
}

class _EnhancedHomePageState extends State<EnhancedHomePage>
    with TickerProviderStateMixin {
  static const _filters = <String>[
    'For you',
    'Favourites',
    'Recently played',
    'Queue',
  ];

  late final TextEditingController _searchController;
  late final ScrollController _scrollController;
  late final AnimationController _heroController;
  late final AnimationController _searchAnimationController;
  late final Animation<double> _heroAnimation;
  late final Animation<double> _searchAnimation;
  
  String _selectedFilter = _filters.first;
  bool _isSearchFocused = false;

  List<Track> _newlyAddedTracks = [];
  List<Track> _randomTracks = [];
  List<Track> _featuredTracks = [];

  @override
  void initState() {
    super.initState();
    final appState = context.read<AppState>();
    _searchController = TextEditingController(text: appState.search);
    _scrollController = ScrollController();
    _scrollController.addListener(_onScroll);
    
    _heroController = AnimationController(
      duration: AppAnimations.slow,
      vsync: this,
    );
    _searchAnimationController = AnimationController(
      duration: AppAnimations.normal,
      vsync: this,
    );
    
    _heroAnimation = Tween<double>(
      begin: 0.0,
      end: 1.0,
    ).animate(CurvedAnimation(
      parent: _heroController,
      curve: AppAnimations.easeOut,
    ));
    
    _searchAnimation = Tween<double>(
      begin: 0.0,
      end: 1.0,
    ).animate(CurvedAnimation(
      parent: _searchAnimationController,
      curve: AppAnimations.easeInOut,
    ));
    
    _heroController.forward();
    _loadDiscoveryTracks(appState);
  }

  @override
  void dispose() {
    _searchController.dispose();
    _scrollController.dispose();
    _heroController.dispose();
    _searchAnimationController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Consumer<AppState>(
        builder: (context, state, child) {
          // Debug: Print state để check
          if (state.tracks.isNotEmpty) {
            print('🎯 UI State: tracks=${state.tracks.length}, ready=${state.readyTracks.length}, loading=${state.loading}, initialized=${state.initialized}');
          }
          return CustomScrollView(
            controller: _scrollController,
            slivers: [
              // Hero Section
              _buildHeroSection(context, state),
              
              // Search Bar
              _buildSearchSection(context, state),
              
              // Filter Tabs
              _buildFilterTabs(context, state),
              
              // Content Sections
              _buildContentSections(context, state),
            ],
          );
        },
      ),
      bottomNavigationBar: const EnhancedPlayerBar(),
        floatingActionButton: Row(
          mainAxisAlignment: MainAxisAlignment.end,
          children: [
            FloatingActionButton(
              onPressed: () {
                Navigator.push(
                  context,
                  CustomPageTransitions.slideRoute(
                    const DebugPage(),
                    direction: SlideDirection.up,
                  ),
                );
              },
              backgroundColor: AppColors.secondary,
              child: const Icon(Icons.bug_report, color: AppColors.surface),
            ),
            const SizedBox(width: AppSpacing.md),
            FloatingActionButton(
              onPressed: () {
                Navigator.push(
                  context,
                  CustomPageTransitions.slideRoute(
                    const EnhancedSettingsPage(),
                    direction: SlideDirection.up,
                  ),
                );
              },
              backgroundColor: AppColors.primary,
              child: const Icon(Icons.settings, color: AppColors.surface),
            ),
          ],
        ),
    );
  }

  Widget _buildHeroSection(BuildContext context, AppState state) {
    return SliverToBoxAdapter(
      child: AnimatedBuilder(
        animation: _heroAnimation,
        builder: (context, child) {
          return Container(
            height: 300,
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
            child: Stack(
              children: [
                // Background Pattern
                _buildBackgroundPattern(),
                
                // Content
                Padding(
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const SizedBox(height: AppSpacing.xxl),
                      
                      // Welcome Text
                      Text(
                        'Welcome back!',
                        style: AppTypography.displaySmall.copyWith(
                          color: AppColors.surface,
                          fontWeight: FontWeight.w700,
                        ),
                      ).animate().fadeIn(
                        duration: AppAnimations.slow,
                        delay: const Duration(milliseconds: 200),
                      ).slideY(
                        begin: 0.2,
                        duration: AppAnimations.slow,
                        delay: const Duration(milliseconds: 200),
                      ),
                      
                      const SizedBox(height: AppSpacing.sm),
                      
                      Text(
                        'Discover your next favorite track',
                        style: AppTypography.titleMedium.copyWith(
                          color: AppColors.surface.withAlpha(204),
                        ),
                      ).animate().fadeIn(
                        duration: AppAnimations.slow,
                        delay: const Duration(milliseconds: 400),
                      ).slideY(
                        begin: 0.2,
                        duration: AppAnimations.slow,
                        delay: const Duration(milliseconds: 400),
                      ),
                      
                      const Spacer(),
                      
                      // Quick Stats
                      _buildQuickStats(context, state),
                    ],
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildBackgroundPattern() {
    return CustomPaint(
      painter: _BackgroundPatternPainter(),
      size: Size.infinite,
    );
  }

  Widget _buildQuickStats(BuildContext context, AppState state) {
    return Row(
      children: [
        _StatCard(
          icon: Icons.music_note,
          value: '${state.tracks.length}',
          label: 'Tracks',
        ),
        const SizedBox(width: AppSpacing.md),
        _StatCard(
          icon: Icons.favorite,
          value: '${state.favorites.length}',
          label: 'Favorites',
        ),
        const SizedBox(width: AppSpacing.md),
        _StatCard(
          icon: Icons.queue_music,
          value: '${state.queue.length}',
          label: 'In Queue',
        ),
      ],
    ).animate().fadeIn(
      duration: AppAnimations.slow,
      delay: const Duration(milliseconds: 600),
    ).slideY(
      begin: 0.2,
      duration: AppAnimations.slow,
      delay: const Duration(milliseconds: 600),
    );
  }

  Widget _buildSearchSection(BuildContext context, AppState state) {
    return SliverToBoxAdapter(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.lg),
        child: AnimatedBuilder(
          animation: _searchAnimation,
          builder: (context, child) {
            return GlassmorphicContainer(
              width: double.infinity,
              height: 56,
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
              child: TextField(
                controller: _searchController,
                onChanged: (value) => state.setSearch(value),
                onTap: () {
                  setState(() => _isSearchFocused = true);
                  _searchAnimationController.forward();
                },
                onSubmitted: (value) {
                  setState(() => _isSearchFocused = false);
                  _searchAnimationController.reverse();
                },
                decoration: InputDecoration(
                  hintText: 'Search tracks, artists, albums...',
                  hintStyle: AppTypography.bodyMedium.copyWith(
                    color: Theme.of(context).colorScheme.onSurfaceVariant.withAlpha(128),
                  ),
                  prefixIcon: Icon(
                    Icons.search,
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
                  suffixIcon: _isSearchFocused
                      ? IconButton(
                          icon: Icon(
                            Icons.clear,
                            color: Theme.of(context).colorScheme.onSurfaceVariant,
                          ),
                          onPressed: () {
                            _searchController.clear();
                            state.setSearch('');
                          },
                        )
                      : null,
                  border: InputBorder.none,
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.md,
                    vertical: AppSpacing.sm,
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _buildFilterTabs(BuildContext context, AppState state) {
    return SliverToBoxAdapter(
      child: Container(
        height: 60,
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
        child: ListView.builder(
          scrollDirection: Axis.horizontal,
          itemCount: _filters.length,
          itemBuilder: (context, index) {
            final filter = _filters[index];
            final isSelected = _selectedFilter == filter;
            
            return Padding(
              padding: const EdgeInsets.only(right: AppSpacing.md),
              child: GestureDetector(
                onTap: () {
                  setState(() => _selectedFilter = filter);
                  _onFilterChanged(filter, state);
                },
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
                    boxShadow: isSelected ? [AppShadows.accentSmall] : [],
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
    );
  }

  Widget _buildContentSections(BuildContext context, AppState state) {
    // Hiển thị loading chỉ khi đang load lần đầu và chưa có tracks gì cả
    if (state.loading && state.tracks.isEmpty && !state.initialized) {
      return SliverFillRemaining(
        child: Center(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const CircularProgressIndicator(),
              const SizedBox(height: AppSpacing.lg),
              Text(
                'Loading tracks...',
                style: AppTypography.bodyMedium,
              ),
            ],
          ),
        ),
      );
    }
    
    // Hiển thị error state
    if (state.error != null && state.tracks.isEmpty && state.initialized) {
      return SliverFillRemaining(
        child: Center(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                Icons.error_outline,
                size: 64,
                color: Theme.of(context).colorScheme.error,
              ),
              const SizedBox(height: AppSpacing.lg),
              Text(
                'Error loading tracks',
                style: AppTypography.headlineSmall,
              ),
              const SizedBox(height: AppSpacing.sm),
              Text(
                state.error!,
                style: AppTypography.bodyMedium,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: AppSpacing.lg),
              ElevatedButton(
                onPressed: () => state.loadTracks(),
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
      );
    }
    
    return SliverList(
      delegate: SliverChildListDelegate([
        const SizedBox(height: AppSpacing.lg),
        
        // Featured Tracks
        _buildFeaturedSection(context, state),
        
        const SizedBox(height: AppSpacing.xl),
        
        // Quick Picks
        _buildQuickPicksSection(context, state),
        
        const SizedBox(height: AppSpacing.xl),
        
        // Recently Added
        _buildRecentlyAddedSection(context, state),
        
        const SizedBox(height: AppSpacing.xl),
        
        // Random Picks
        _buildRandomPicksSection(context, state),
        
        // All Tracks Section - chỉ hiển thị nếu có ready tracks
        if (state.readyTracks.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.xl),
          _buildAllTracksSection(context, state),
        ],
        
        // Hiển thị message nếu không có tracks ready
        if (state.tracks.isNotEmpty && state.readyTracks.isEmpty) ...[
          const SizedBox(height: AppSpacing.xl),
          Padding(
            padding: const EdgeInsets.all(AppSpacing.xl),
            child: Center(
              child: Column(
                children: [
                  Icon(
                    Icons.music_off,
                    size: 64,
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
                  const SizedBox(height: AppSpacing.md),
                  Text(
                    'No ready tracks available',
                    style: AppTypography.titleMedium,
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    '${state.tracks.length} track(s) are still processing...',
                    style: AppTypography.bodyMedium.copyWith(
                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                    ),
                    textAlign: TextAlign.center,
                  ),
                ],
              ),
            ),
          ),
        ],
        
        // Hiển thị message nếu hoàn toàn không có tracks
        if (state.tracks.isEmpty && state.initialized && !state.loading) ...[
          const SizedBox(height: AppSpacing.xl),
          Padding(
            padding: const EdgeInsets.all(AppSpacing.xl),
            child: Center(
              child: Column(
                children: [
                  Icon(
                    Icons.library_music_outlined,
                    size: 64,
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
                  const SizedBox(height: AppSpacing.md),
                  Text(
                    'No tracks found',
                    style: AppTypography.titleMedium,
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    'Start by uploading or importing some music',
                    style: AppTypography.bodyMedium.copyWith(
                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                    ),
                    textAlign: TextAlign.center,
                  ),
                ],
              ),
            ),
          ),
        ],
        
        const SizedBox(height: AppSpacing.xxl),
      ]),
    );
  }

  Widget _buildFeaturedSection(BuildContext context, AppState state) {
    return _buildHorizontalSection(
      context: context,
      title: 'Featured',
      subtitle: 'Trending tracks',
      tracks: _featuredTracks,
      state: state,
      showMore: true,
    );
  }

  Widget _buildQuickPicksSection(BuildContext context, AppState state) {
    return _buildHorizontalSection(
      context: context,
      title: 'Quick Picks',
      subtitle: 'Based on your taste',
      tracks: state.tracks.take(10).toList(),
      state: state,
      showMore: false,
    );
  }

  Widget _buildRecentlyAddedSection(BuildContext context, AppState state) {
    return _buildHorizontalSection(
      context: context,
      title: 'Recently Added',
      subtitle: 'Latest uploads',
      tracks: _newlyAddedTracks,
      state: state,
      showMore: true,
    );
  }

  Widget _buildRandomPicksSection(BuildContext context, AppState state) {
    return _buildHorizontalSection(
      context: context,
      title: 'Random Picks',
      subtitle: 'Discover something new',
      tracks: _randomTracks,
      state: state,
      showMore: false,
    );
  }

  Widget _buildHorizontalSection({
    required BuildContext context,
    required String title,
    required String subtitle,
    required List<Track> tracks,
    required AppState state,
    required bool showMore,
  }) {
    if (tracks.isEmpty) {
      return const SizedBox.shrink();
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Section Header
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: AppTypography.headlineSmall.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  Text(
                    subtitle,
                    style: AppTypography.bodyMedium.copyWith(
                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                    ),
                  ),
                ],
              ),
              if (showMore)
                TextButton(
                  onPressed: () {
                    // TODO: Navigate to full section
                  },
                  child: Text(
                    'See all',
                    style: AppTypography.labelLarge.copyWith(
                      color: AppColors.primary,
                    ),
                  ),
                ),
            ],
          ),
        ),
        
        const SizedBox(height: AppSpacing.md),
        
        // Horizontal Track List
        SizedBox(
          height: 200,
          child: ListView.builder(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
            itemCount: tracks.length,
            itemBuilder: (context, index) {
              final track = tracks[index];
              return Padding(
                padding: const EdgeInsets.only(right: AppSpacing.md),
                child: _HorizontalTrackCard(
                  track: track,
                  state: state,
                  index: index,
                ),
              );
            },
          ),
        ),
      ],
    );
  }

  void _onScroll() {
    // Handle infinite scroll - load more tracks when near bottom
    if (_scrollController.position.pixels >= 
        _scrollController.position.maxScrollExtent * 0.8) {
      final state = context.read<AppState>();
      if (state.hasMoreTracks && !state.loading) {
        state.loadTracks(loadMore: true);
      }
    }
  }

  void _onFilterChanged(String filter, AppState state) {
    // Reload tracks when filter changes
    if (filter == 'For you') {
      state.loadTracks();
      _loadDiscoveryTracks(state);
    }
  }

  Future<void> _loadDiscoveryTracks(AppState state) async {
    // Đảm bảo tracks đã được load
    if (!state.initialized || (state.tracks.isEmpty && !state.loading)) {
      await state.loadTracks();
    }
    
    // Đợi một chút để state được update
    await Future.delayed(const Duration(milliseconds: 100));
    
    // Lấy ready tracks từ state
    final readyTracks = state.readyTracks;
    
    if (readyTracks.isEmpty) {
      // Nếu không có ready tracks, thử fetch từ API
      try {
        final newlyAdded = await state.fetchNewlyAddedTracks();
        final random = await state.fetchRandomTracks();
        if (mounted) {
          setState(() {
            _newlyAddedTracks = newlyAdded.take(8).toList();
            _randomTracks = random.take(8).toList();
            _featuredTracks = newlyAdded.take(3).toList();
          });
        }
      } catch (e) {
        print('❌ Error loading discovery tracks: $e');
      }
    } else {
      // Nếu có ready tracks rồi, lấy từ state
      if (mounted) {
        setState(() {
          _newlyAddedTracks = readyTracks.take(8).toList();
          _randomTracks = readyTracks.length > 8 
              ? readyTracks.skip(8).take(8).toList()
              : readyTracks.take(8).toList();
          _featuredTracks = readyTracks.take(3).toList();
        });
      }
    }
  }
  
  Widget _buildAllTracksSection(BuildContext context, AppState state) {
    final readyTracks = state.readyTracks;
    
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Section Header
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'All Tracks',
                    style: AppTypography.headlineSmall.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  Text(
                    '${state.tracks.length} ${state.tracks.length == 1 ? 'track' : 'tracks'}',
                    style: AppTypography.bodyMedium.copyWith(
                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        
        const SizedBox(height: AppSpacing.md),
        
        // Track Grid
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
          child: GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 2,
              childAspectRatio: 0.75,
              crossAxisSpacing: AppSpacing.md,
              mainAxisSpacing: AppSpacing.md,
            ),
            itemCount: readyTracks.length,
            itemBuilder: (context, index) {
              final track = readyTracks[index];
              return _HorizontalTrackCard(
                track: track,
                state: state,
                index: index,
              );
            },
          ),
        ),
        
        // Load more indicator
        if (state.hasMoreTracks && !state.loading)
          Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Center(
              child: TextButton(
                onPressed: () => state.loadTracks(loadMore: true),
                child: const Text('Load More'),
              ),
            ),
          ),
        
        // Loading indicator
        if (state.loading && state.tracks.isNotEmpty)
          const Padding(
            padding: EdgeInsets.all(AppSpacing.lg),
            child: Center(child: CircularProgressIndicator()),
          ),
      ],
    );
  }
}

/// 🎨 Background Pattern Painter
class _BackgroundPatternPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = AppColors.surface.withAlpha(51)
      ..style = PaintingStyle.fill;

    // Draw circles
    for (int i = 0; i < 20; i++) {
      final x = (i * 50.0) % size.width;
      final y = (i * 30.0) % size.height;
      final radius = 20 + (i % 3) * 10;
      
      canvas.drawCircle(
        Offset(x, y),
        radius.toDouble(),
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

/// 📊 Stat Card Component
class _StatCard extends StatelessWidget {
  const _StatCard({
    required this.icon,
    required this.value,
    required this.label,
  });

  final IconData icon;
  final String value;
  final String label;

  @override
  Widget build(BuildContext context) {
    return GlassmorphicContainer(
      width: 80,
      height: 60,
      borderRadius: AppRadius.md,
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
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(
            icon,
            color: AppColors.surface,
            size: 20,
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            value,
            style: AppTypography.titleSmall.copyWith(
              color: AppColors.surface,
              fontWeight: FontWeight.w700,
            ),
          ),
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
}

/// 🎵 Horizontal Track Card
class _HorizontalTrackCard extends StatelessWidget {
  const _HorizontalTrackCard({
    required this.track,
    required this.state,
    required this.index,
  });

  final Track track;
  final AppState state;
  final int index;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    
    return GestureDetector(
      onTap: () => state.playTrack(track),
      child: Container(
        width: 140,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(AppRadius.lg),
          color: colorScheme.surfaceContainerHighest,
          boxShadow: const [AppShadows.small],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Album Art
            Container(
              height: 100,
              width: double.infinity,
              decoration: BoxDecoration(
                borderRadius: const BorderRadius.only(
                  topLeft: Radius.circular(AppRadius.lg),
                  topRight: Radius.circular(AppRadius.lg),
                ),
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [
                    AppColors.primary.withAlpha(128),
                    AppColors.secondary.withAlpha(128),
                  ],
                ),
              ),
              child: track.albumCoverUrl != null
                  ? ClipRRect(
                      borderRadius: const BorderRadius.only(
                        topLeft: Radius.circular(AppRadius.lg),
                        topRight: Radius.circular(AppRadius.lg),
                      ),
                      child: Image.network(
                        track.albumCoverUrl!,
                        width: double.infinity,
                        height: 100,
                        fit: BoxFit.cover,
                        errorBuilder: (context, error, stackTrace) => _buildInitials(),
                      ),
                    )
                  : _buildInitials(),
            ),
            
            // Track Info
            Padding(
              padding: const EdgeInsets.all(AppSpacing.sm),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    track.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.titleSmall.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xs),
                  Text(
                    track.artists.map((artist) => artist.name).join(', '),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.bodySmall.copyWith(
                      color: colorScheme.onSurfaceVariant,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    ).animate().fadeIn(
      duration: AppAnimations.normal,
      delay: Duration(milliseconds: index * 100),
    ).slideX(
      begin: 0.2,
      duration: AppAnimations.normal,
      delay: Duration(milliseconds: index * 100),
    );
  }

  Widget _buildInitials() {
    final initials = _getInitials(track.title);
    return Center(
      child: Text(
        initials,
        style: AppTypography.titleLarge.copyWith(
          fontWeight: FontWeight.bold,
          color: AppColors.surface,
        ),
      ),
    );
  }

  String _getInitials(String title) {
    final words = title.trim().split(RegExp(r'\s+'));
    if (words.isEmpty) return '♪';
    if (words.length == 1) return words.first.substring(0, 1).toUpperCase();
    return (words.first.substring(0, 1) + words[1].substring(0, 1)).toUpperCase();
  }
}
