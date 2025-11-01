import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/state/app_state.dart';
import '../../core/audio/track_player_service.dart';
import '../../shared/models/track.dart';
import '../../shared/widgets/enhanced_track_tile.dart';
import '../player/enhanced_player_bar.dart';
import '../player/player_page.dart';
import '../settings/settings_page.dart';

class HomePage extends StatefulWidget {
  const HomePage({super.key});

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  static const _filters = <String>[
    'For you',
    'Favourites',
    'Recently played',
    'Queue',
  ];

  late final TextEditingController _searchController;
  late final ScrollController _scrollController;
  String _selectedFilter = _filters.first;

  List<Track> _newlyAddedTracks = [];
  List<Track> _randomTracks = [];

  @override
  void initState() {
    super.initState();
    final appState = context.read<AppState>();
    _searchController = TextEditingController(text: appState.search);
    _scrollController = ScrollController();
    _scrollController.addListener(_onScroll);
    _loadDiscoveryTracks(appState);
  }

  @override
  void dispose() {
    _searchController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  void _onScroll() {
    final appState = context.read<AppState>();
    if (_scrollController.position.pixels == _scrollController.position.maxScrollExtent &&
        !appState.loading &&
        appState.hasMoreTracks) {
      appState.loadTracks(loadMore: true);
    }
  }

  Future<void> _loadDiscoveryTracks(AppState appState) async {
    final newlyAdded = await appState.fetchNewlyAddedTracks();
    final random = await appState.fetchRandomTracks();
    setState(() {
      _newlyAddedTracks = newlyAdded;
      _randomTracks = random;
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    if (_searchController.text != state.search) {
      _searchController.value = TextEditingValue(
        text: state.search,
        selection: TextSelection.collapsed(offset: state.search.length),
      );
    }

    final feed = _tracksForFilter(state);
    final isForYou = _selectedFilter == 'For you';
    final quickPicks = isForYou ? feed.take(6).toList() : const <Track>[];
    final favourites = isForYou ? state.favorites : const <Track>[];
    final recent = isForYou ? state.recentPlays : const <Track>[];

    return Scaffold(
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () async {
            final appState = context.read<AppState>();
            await appState.loadTracks();
            await appState.loadJobs();
            await _loadDiscoveryTracks(appState);
          },
          child: CustomScrollView(
            controller: _scrollController,
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [
              SliverToBoxAdapter(child: _buildHeader(context, state)),
              SliverToBoxAdapter(child: _buildFilterChips()),
              SliverToBoxAdapter(child: _buildSearchField(state)),
              if (state.error != null)
                SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                    child: _ErrorBanner(message: state.error ?? 'Unknown error'),
                  ),
                ),
              if (quickPicks.isNotEmpty)
                SliverToBoxAdapter(
                  child: _QuickPicksSection(
                    tracks: quickPicks,
                    onPlay: state.playTrack,
                  ),
                ),
              if (favourites.isNotEmpty)
                SliverToBoxAdapter(
                  child: _HorizontalTrackSection(
                    title: 'Favourites',
                    subtitle: 'Songs you love the most',
                    tracks: favourites,
                    onTap: state.playTrack,
                  ),
                ),
              if (recent.isNotEmpty)
                SliverToBoxAdapter(
                  child: _HorizontalTrackSection(
                    title: 'Recently played',
                    subtitle: 'Pick up where you left off',
                    tracks: recent,
                    onTap: state.playTrack,
                  ),
                ),
              if (isForYou && _newlyAddedTracks.isNotEmpty)
                SliverToBoxAdapter(
                  child: _HorizontalTrackSection(
                    title: 'Newly Added',
                    subtitle: 'The latest additions to your library',
                    tracks: _newlyAddedTracks,
                    onTap: state.playTrack,
                  ),
                ),
              if (isForYou && _randomTracks.isNotEmpty)
                SliverToBoxAdapter(
                  child: _HorizontalTrackSection(
                    title: 'Random Picks',
                    subtitle: 'A random selection from your library',
                    tracks: _randomTracks,
                    onTap: state.playTrack,
                  ),
                ),
              SliverToBoxAdapter(
                child: _SectionHeader(
                  title: _selectedFilter == 'For you' ? 'All tracks' : _selectedFilter,
                  action: feed.isEmpty
                      ? null
                      : TextButton.icon(
                          onPressed: () {
                            if (feed.isEmpty) return;
                            if (_selectedFilter == 'For you') {
                              state.shufflePlay();
                            } else {
                              state.playTrack(feed.first);
                            }
                          },
                          icon: const Icon(Icons.play_arrow_rounded),
                          label: const Text('Play all'),
                        ),
                ),
              ),
              if (feed.isEmpty)
                SliverFillRemaining(
                  hasScrollBody: false,
                  child: Center(
                    child: Text(
                      state.loading ? 'Loading your library…' : 'No tracks found',
                      style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: Colors.white60),
                    ),
                  ),
                )
              else
                SliverList(
                  delegate: SliverChildBuilderDelegate(
                    (context, index) => EnhancedTrackTile(track: feed[index], state: state),
                    childCount: feed.length,
                  ),
                ),
              if (state.loading && state.hasMoreTracks)
                SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.all(16.0),
                    child: Center(
                      child: CircularProgressIndicator(),
                    ),
                  ),
                ),
              const SliverToBoxAdapter(child: SizedBox(height: 180)),
            ],
          ),
        ),
      ),
      bottomNavigationBar: GestureDetector(
        onTap: () {
          final playerService = context.read<TrackPlayerService>();
          if (playerService.currentTrack != null) {
            Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => const PlayerPage(),
              ),
            );
          }
        },
        child: const EnhancedPlayerBar(),
      ),
    );
  }

  Widget _buildHeader(BuildContext context, AppState state) {
    final theme = Theme.of(context);
    final greeting = _greetingFor(DateTime.now());
    return Container(
      margin: const EdgeInsets.fromLTRB(20, 12, 20, 12),
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            Color(0xFF0F172A),
            Color(0xFF1E293B),
          ],
        ),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: const Color(0xFF334155),
          width: 1,
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.3),
            blurRadius: 20,
            offset: const Offset(0, 8),
          ),
        ],
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  greeting,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: const Color(0xFF67BBFF),
                    fontWeight: FontWeight.w500,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  'Personal Music',
                  style: theme.textTheme.headlineMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: const Color(0xFFF1F5F9),
                  ),
                ),
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  decoration: BoxDecoration(
                    color: const Color(0xFF67BBFF).withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(
                      color: const Color(0xFF67BBFF).withValues(alpha: 0.3),
                      width: 1,
                    ),
                  ),
                  child: Text(
                    '${state.totalTracks} tracks ready',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: const Color(0xFF67BBFF),
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 16),
          Column(
            children: [
              Container(
                decoration: BoxDecoration(
                  color: const Color(0xFF1E293B),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: const Color(0xFF334155),
                    width: 1,
                  ),
                ),
                child: IconButton(
                  tooltip: 'Queue',
                  onPressed: state.queue.isEmpty ? null : () => _showQueueSheet(context),
                  icon: const Icon(Icons.queue_music_rounded),
                  color: state.queue.isEmpty ? const Color(0xFF64748B) : const Color(0xFF67BBFF),
                ),
              ),
              const SizedBox(height: 8),
              Container(
                decoration: BoxDecoration(
                  color: const Color(0xFF1E293B),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: const Color(0xFF334155),
                    width: 1,
                  ),
                ),
                child: IconButton(
                  tooltip: 'Settings',
                  onPressed: () => _openSettingsPage(context),
                  icon: const Icon(Icons.settings_rounded),
                  color: const Color(0xFF67BBFF),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildFilterChips() {
    return SizedBox(
      height: 56,
      child: ListView.separated(
        padding: const EdgeInsets.symmetric(horizontal: 20),
        scrollDirection: Axis.horizontal,
        itemBuilder: (context, index) {
          final label = _filters[index];
          final selected = _selectedFilter == label;
          return Container(
            decoration: BoxDecoration(
              gradient: selected
                  ? const LinearGradient(
                      colors: [Color(0xFF67BBFF), Color(0xFF4A90E2)],
                    )
                  : null,
              color: selected ? null : const Color(0xFF0F172A),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(
                color: selected ? Colors.transparent : const Color(0xFF334155),
                width: 1,
              ),
              boxShadow: selected
                  ? [
                      BoxShadow(
                        color: const Color(0xFF67BBFF).withValues(alpha: 0.3),
                        blurRadius: 8,
                        offset: const Offset(0, 4),
                      ),
                    ]
                  : null,
            ),
            child: ChoiceChip(
              label: Text(
                label,
                style: TextStyle(
                  color: selected ? const Color(0xFF0A0D14) : const Color(0xFFF1F5F9),
                  fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
                ),
              ),
              selected: selected,
              onSelected: (value) {
                if (!value) return;
                setState(() => _selectedFilter = label);
              },
              backgroundColor: Colors.transparent,
              selectedColor: Colors.transparent,
              side: BorderSide.none,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            ),
          );
        },
        separatorBuilder: (_, __) => const SizedBox(width: 12),
        itemCount: _filters.length,
      ),
    );
  }

  Widget _buildSearchField(AppState state) {
    return Container(
      margin: const EdgeInsets.fromLTRB(20, 16, 20, 8),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            Color(0xFF0F172A),
            Color(0xFF1E293B),
          ],
        ),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: const Color(0xFF334155),
          width: 1,
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.2),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: TextField(
        controller: _searchController,
        onChanged: state.updateSearch,
        textInputAction: TextInputAction.search,
        style: const TextStyle(
          color: Color(0xFFF1F5F9),
          fontSize: 16,
        ),
        decoration: InputDecoration(
          hintText: 'Search songs, artists…',
          hintStyle: const TextStyle(
            color: Color(0xFF64748B),
            fontSize: 16,
          ),
          filled: false,
          prefixIcon: Container(
            margin: const EdgeInsets.all(12),
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: const Color(0xFF67BBFF).withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(8),
            ),
            child: const Icon(
              Icons.search_rounded,
              color: Color(0xFF67BBFF),
              size: 20,
            ),
          ),
          suffixIcon: state.search.isNotEmpty
              ? Container(
                  margin: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: const Color(0xFF64748B).withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: IconButton(
                    icon: const Icon(
                      Icons.clear_rounded,
                      color: Color(0xFF64748B),
                      size: 20,
                    ),
                    onPressed: () {
                      _searchController.clear();
                      state.updateSearch('');
                    },
                  ),
                )
              : null,
          border: InputBorder.none,
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
        ),
      ),
    );
  }

  List<Track> _tracksForFilter(AppState state) {
    switch (_selectedFilter) {
      case 'Favourites':
        return state.favorites;
      case 'Recently played':
        return state.recentPlays;
      case 'Queue':
        return state.queue;
      default:
        return state.tracks;
    }
  }

  String _greetingFor(DateTime now) {
    final hour = now.hour;
    if (hour >= 5 && hour < 12) return 'Good morning';
    if (hour >= 12 && hour < 18) return 'Good afternoon';
    return 'Good evening';
  }

  void _showQueueSheet(BuildContext context) {
    final state = context.read<AppState>();
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF101522),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (sheetContext) {
        return SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('Up next', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700)),
                    TextButton(onPressed: Navigator.of(sheetContext).pop, child: const Text('Close')),
                  ],
                ),
                const SizedBox(height: 12),
                Expanded(
                  child: state.queue.isEmpty
                      ? Center(
                          child: Text(
                            'Queue is empty',
                            style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: Colors.white70),
                          ),
                        )
                      : ListView.separated(
                          itemBuilder: (_, index) {
                            final track = state.queue[index];
                            final errorMessage = state.jobErrorForTrack(track.id) ??
                                (track.status == 'blocked' ? 'Track failed to ingest. Try requeueing from Settings.' : null);
                            final hasError = errorMessage != null;
                            return ListTile(
                              contentPadding: EdgeInsets.zero,
                              leading: CircleAvatar(
                                backgroundColor: const Color(0xFF1F2A3C),
                                child: Text(_initials(track.title)),
                              ),
                              title: Text(
                                track.title,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: hasError
                                    ? Theme.of(context).textTheme.bodyMedium?.copyWith(color: Colors.amberAccent)
                                    : null,
                              ),
                              subtitle: Text(
                                track.artists.map((artist) => artist.name).join(', '),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: hasError
                                    ? Theme.of(context).textTheme.bodySmall?.copyWith(color: Colors.amberAccent.withValues(alpha: 0.8))
                                    : null,
                              ),
                              trailing: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  if (hasError)
                                    IconButton(
                                      icon: const Icon(Icons.info_outline_rounded),
                                      color: Colors.amberAccent,
                                      tooltip: 'Show error',
                                      onPressed: () {
                                        showDialog<void>(
                                          context: sheetContext,
                                          builder: (dialogContext) => AlertDialog(
                                            title: const Text('Playback unavailable'),
                                            content: Text(errorMessage),
                                            actions: [
                                              TextButton(
                                                onPressed: () => Navigator.of(dialogContext).pop(),
                                                child: const Text('Close'),
                                              ),
                                            ],
                                          ),
                                        );
                                      },
                                    )
                                  else
                                    IconButton(
                                      icon: const Icon(Icons.play_arrow_rounded),
                                      onPressed: () {
                                        Navigator.of(sheetContext).pop();
                                        state.playTrack(track);
                                      },
                                    ),
                                  IconButton(
                                    icon: const Icon(Icons.close),
                                    onPressed: () => state.removeFromQueue(track.id),
                                  ),
                                ],
                              ),
                              onTap: hasError
                                  ? null
                                  : () {
                                      Navigator.of(sheetContext).pop();
                                      state.playTrack(track);
                                    },
                            );
                          },
                          separatorBuilder: (_, __) => const Divider(height: 1, color: Color(0xFF1C2534)),
                          itemCount: state.queue.length,
                        ),
                ),
                const SizedBox(height: 12),
                if (state.queue.isNotEmpty)
                  FilledButton.tonal(
                    onPressed: () {
                      state.clearQueue();
                      Navigator.of(sheetContext).pop();
                    },
                    child: const Text('Clear queue'),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }

  void _openSettingsPage(BuildContext context) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => const SettingsPage(),
      ),
    );
  }

  String _initials(String value) {
    final words = value.trim().split(RegExp(r'\s+'));
    if (words.isEmpty) return '♪';
    if (words.length == 1) return words.first.substring(0, 1).toUpperCase();
    return (words.first.substring(0, 1) + words[1].substring(0, 1)).toUpperCase();
  }
}

class _SectionHeader extends StatelessWidget {
  const _SectionHeader({required this.title, this.action});

  final String title;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 24, 20, 8),
      child: Row(
        children: [
          Expanded(
            child: Text(
              title,
              style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
            ),
          ),
          if (action != null) action!,
        ],
      ),
    );
  }
}

class _QuickPicksSection extends StatelessWidget {
  const _QuickPicksSection({required this.tracks, required this.onPlay});

  final List<Track> tracks;
  final ValueChanged<Track> onPlay;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    'Quick picks',
                    style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
                  ),
                ),
                TextButton.icon(
                  onPressed: tracks.isEmpty ? null : () => onPlay(tracks.first),
                  icon: const Icon(Icons.play_arrow_rounded),
                  label: const Text('Play'),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          SizedBox(
            height: 170,
            child: ListView.separated(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              scrollDirection: Axis.horizontal,
              itemBuilder: (context, index) {
                final track = tracks[index];
                return _QuickPickCard(track: track, onTap: () => onPlay(track));
              },
              separatorBuilder: (_, __) => const SizedBox(width: 16),
              itemCount: tracks.length,
            ),
          ),
        ],
      ),
    );
  }
}

class _QuickPickCard extends StatelessWidget {
  const _QuickPickCard({required this.track, required this.onTap});

  final Track track;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 200,
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          gradient: const LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [
              Color(0xFF0F172A),
              Color(0xFF1E293B),
            ],
          ),
          borderRadius: BorderRadius.circular(24),
          border: Border.all(
            color: const Color(0xFF334155),
            width: 1,
          ),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.3),
              blurRadius: 20,
              offset: const Offset(0, 8),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 60,
              height: 60,
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF67BBFF), Color(0xFF4A90E2)],
                ),
                borderRadius: BorderRadius.circular(16),
                boxShadow: [
                  BoxShadow(
                    color: const Color(0xFF67BBFF).withValues(alpha: 0.3),
                    blurRadius: 12,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: Center(
                child: Text(
                  _initials(track.title),
                  style: const TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.w700,
                    color: Color(0xFF0A0D14),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 20),
            Text(
              track.title,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
                color: const Color(0xFFF1F5F9),
              ),
            ),
            const SizedBox(height: 8),
            Text(
              track.artists.map((a) => a.name).join(', '),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.bodySmall?.copyWith(
                color: const Color(0xFF94A3B8),
                fontWeight: FontWeight.w500,
              ),
            ),
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: const Color(0xFF67BBFF).withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: const Color(0xFF67BBFF).withValues(alpha: 0.3),
                  width: 1,
                ),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(
                    Icons.play_arrow_rounded,
                    size: 16,
                    color: Color(0xFF67BBFF),
                  ),
                  const SizedBox(width: 4),
                  Text(
                    'Play',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: const Color(0xFF67BBFF),
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  String _initials(String value) {
    final words = value.trim().split(RegExp(r'\s+'));
    if (words.isEmpty) return '♪';
    if (words.length == 1) return words.first.substring(0, 1).toUpperCase();
    return (words.first.substring(0, 1) + words[1].substring(0, 1)).toUpperCase();
  }
}

class _HorizontalTrackSection extends StatelessWidget {
  const _HorizontalTrackSection({
    required this.title,
    required this.subtitle,
    required this.tracks,
    required this.onTap,
  });

  final String title;
  final String subtitle;
  final List<Track> tracks;
  final ValueChanged<Track> onTap;

  @override
  Widget build(BuildContext context) {
    if (tracks.isEmpty) return const SizedBox.shrink();
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 4),
                Text(
                  subtitle,
                  style: theme.textTheme.bodySmall?.copyWith(color: Colors.white70),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          SizedBox(
            height: 150,
            child: ListView.separated(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              scrollDirection: Axis.horizontal,
              itemBuilder: (context, index) {
                final track = tracks[index];
                return _MiniTrackCard(track: track, onTap: () => onTap(track));
              },
              separatorBuilder: (_, __) => const SizedBox(width: 12),
              itemCount: tracks.length,
            ),
          ),
        ],
      ),
    );
  }
}

class _MiniTrackCard extends StatelessWidget {
  const _MiniTrackCard({required this.track, required this.onTap});

  final Track track;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 160,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          gradient: const LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [
              Color(0xFF0F172A),
              Color(0xFF1E293B),
            ],
          ),
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: const Color(0xFF334155),
            width: 1,
          ),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.2),
              blurRadius: 12,
              offset: const Offset(0, 6),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 50,
              height: 50,
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF67BBFF), Color(0xFF4A90E2)],
                ),
                borderRadius: BorderRadius.circular(12),
                boxShadow: [
                  BoxShadow(
                    color: const Color(0xFF67BBFF).withValues(alpha: 0.3),
                    blurRadius: 8,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: Center(
                child: Text(
                  _initials(track.title),
                  style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                    color: Color(0xFF0A0D14),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 16),
            Text(
              track.title,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.bodyMedium?.copyWith(
                fontWeight: FontWeight.w700,
                color: const Color(0xFFF1F5F9),
              ),
            ),
            const SizedBox(height: 6),
            Text(
              track.artists.map((a) => a.name).join(', '),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.bodySmall?.copyWith(
                color: const Color(0xFF94A3B8),
                fontWeight: FontWeight.w500,
              ),
            ),
          ],
        ),
      ),
    );
  }

  String _initials(String value) {
    final words = value.trim().split(RegExp(r'\s+'));
    if (words.isEmpty) return '♪';
    if (words.length == 1) return words.first.substring(0, 1).toUpperCase();
    return (words.first.substring(0, 1) + words[1].substring(0, 1)).toUpperCase();
  }
}

class _ErrorBanner extends StatelessWidget {
  const _ErrorBanner({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.red.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        children: [
          const Icon(Icons.error_outline, color: Colors.redAccent),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              message,
              style: const TextStyle(color: Colors.redAccent),
            ),
          ),
        ],
      ),
    );
  }
}
