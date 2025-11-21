import 'dart:async';
import 'dart:io';

import 'package:audio_session/audio_session.dart';
import 'package:flutter/foundation.dart';
import 'package:just_audio/just_audio.dart';

import '../../shared/models/ingest_job.dart';
import '../../shared/models/track.dart';
import '../network/api_service.dart';
import '../audio/track_player_service.dart';

class AppState extends ChangeNotifier {
  AppState(this._apiService, {TrackPlayerService? playerService})
      : _playerService = playerService ?? TrackPlayerService() {
    unawaited(_init());
  }

  final ApiService _apiService;
  final TrackPlayerService _playerService;

  List<Track> _tracks = <Track>[];
  final List<Track> _queue = <Track>[];
  final List<Track> _history = <Track>[];
  // Track last played timestamps for freshness scoring
  final Map<int, DateTime> _lastPlayedAt = <int, DateTime>{};
  final Set<int> _favorites = <int>{};
  List<IngestionJob> _jobs = <IngestionJob>[];
  
  // Discovery tracks
  List<Track> _newlyAddedTracks = <Track>[];
  List<Track> _randomTracks = <Track>[];

  Track? _current;
  bool _loading = false;
  String? _error;
  String _search = '';
  String _selectedFilter = 'For you'; // 'For you', 'Favourites', 'Recently played', 'Queue'
  bool _initialized = false;
  bool _isRepeatOne = false;
  bool _jobsLoading = false;
  String? _jobsError;
  
  // Quick picks
  int _quickPickSeed = DateTime.now().millisecondsSinceEpoch;
  final Map<int, int> _playCounts = <int, int>{};

  int _currentPage = 1;
  int _totalTracks = 0;
  bool _hasMore = true;

  double _position = 0;
  double _duration = 0;
  bool _isPlaying = false;
  bool _isBuffering = false;

  StreamSubscription? _positionSub;
  StreamSubscription<PlayerState>? _stateSub;
  StreamSubscription<ProcessingState>? _processingSub;

  List<Track> get tracks => _tracks;
  List<Track> get queue => List.unmodifiable(_queue);
  List<Track> get history => List.unmodifiable(_history);
  List<Track> get favorites => _tracks
      .where((track) => _favorites.contains(track.id) && _isReadyTrack(track))
      .toList();

  Track? get current => _current;

  bool get loading => _loading;
  String? get error => _error;
  bool get initialized => _initialized;

  void setSearch(String search) {
    _search = search;
    notifyListeners();
  }

  String get search => _search;

  void clearSearch() {
    _search = '';
    notifyListeners();
  }
  
  String get selectedFilter => _selectedFilter;
  
  void setSelectedFilter(String filter) {
    _selectedFilter = filter;
    notifyListeners();
  }
  
  int get quickPickSeed => _quickPickSeed;
  
  void reloadQuickPicks() {
    _quickPickSeed = DateTime.now().millisecondsSinceEpoch;
    notifyListeners();
  }
  
  List<Track> get newlyAddedTracks => List.unmodifiable(_newlyAddedTracks);
  List<Track> get randomTracks => List.unmodifiable(_randomTracks);
  
  void setNewlyAddedTracks(List<Track> tracks) {
    _newlyAddedTracks = tracks;
    notifyListeners();
  }
  
  void setRandomTracks(List<Track> tracks) {
    _randomTracks = tracks;
    notifyListeners();
  }

  bool get isPlaying => _isPlaying;
  bool get isBuffering => _isBuffering;
  bool get isRepeatOne => _isRepeatOne;

  double get position => _position;
  double get duration => _duration;

  List<Track> get readyTracks => _tracks.where(_isReadyTrack).toList();

  List<Track> get filteredTracks {
    final ready = readyTracks;
    final query = _search.trim().toLowerCase();
    if (query.isEmpty) return ready;
    return ready.where((track) {
      final haystack = <String>{
        track.title.toLowerCase(),
        track.artists.map((artist) => artist.name.toLowerCase()).join(' '),
        (track.albumTitle ?? '').toLowerCase(),
        (track.sourceType ?? '').toLowerCase(),
      }.join(' ');
      return haystack.contains(query);
    }).toList();
  }

  List<Track> get filteredReadyTracks => filteredTracks;

  List<IngestionJob> get jobs => List.unmodifiable(_jobs);
  bool get jobsLoading => _jobsLoading;
  String? get jobsError => _jobsError;

  String? jobErrorForTrack(int trackId) {
    for (final job in _jobs) {
      if (job.trackId == trackId &&
          job.errorMessage != null &&
          job.errorMessage!.isNotEmpty) {
        return job.errorMessage;
      }
    }
    return null;
  }

  List<Track> get recentPlays {
    final results = <Track>[];
    if (_current != null) results.add(_current!);
    for (var index = _history.length - 1;
        index >= 0 && results.length < 5;
        index -= 1) {
      final track = _history[index];
      if (!results.any((item) => item.id == track.id)) results.add(track);
    }
    return results;
  }
  
  // Computed properties matching web app logic
  List<Track> get readyFavourites => _tracks
      .where((track) => _favorites.contains(track.id) && _isReadyTrack(track))
      .toList();
  
  List<Track> get recentTracks {
    final results = <Track>[];
    if (_current != null && _isReadyTrack(_current!)) {
      results.add(_current!);
    }
    for (var index = _history.length - 1;
        index >= 0 && results.length < 24;
        index -= 1) {
      final track = _history[index];
      if (_isReadyTrack(track) && !results.any((item) => item.id == track.id)) {
        results.add(track);
      }
    }
    return results;
  }
  
  // Quick picks logic similar to web app
  List<Track> get quickPickTracks {
    if (_tracks.isEmpty && _newlyAddedTracks.isEmpty) return [];
    
    // Prioritize newly added tracks if available, otherwise use library
    final source = _newlyAddedTracks.isNotEmpty 
        ? _newlyAddedTracks.where(_isReadyTrack).toList()
        : _tracks.where(_isReadyTrack).toList();
    
    if (source.isEmpty) return [];
    
    // Shuffle based on seed
    final shuffled = _shuffleWithSeed(source, _quickPickSeed);
    return shuffled.take(6).toList();
  }
  
  // Feed tracks based on selected filter
  List<Track> get feedTracks {
    // Apply search filter first
    final baseTracks = switch (_selectedFilter) {
      'Favourites' => readyFavourites,
      'Recently played' => recentTracks,
      'Queue' => _queue.where(_isReadyTrack).toList(),
      _ => _tracks.where(_isReadyTrack).toList(), // 'For you'
    };
    
    // Debug log
    print('🎯 feedTracks: filter=${_selectedFilter}, baseTracks=${baseTracks.length}, _tracks=${_tracks.length}, readyTracks=${readyTracks.length}, _favorites=${_favorites.length}');
    
    // Apply search query if exists
    final query = _search.trim().toLowerCase();
    if (query.isEmpty) return baseTracks;
    
    return baseTracks.where((track) {
      final haystack = <String>{
        track.title.toLowerCase(),
        track.artists.map((artist) => artist.name.toLowerCase()).join(' '),
        (track.albumTitle ?? '').toLowerCase(),
      }.join(' ');
      return haystack.contains(query);
    }).toList();
  }
  
  // Helper to shuffle with seed (simplified Mulberry32 PRNG)
  List<Track> _shuffleWithSeed(List<Track> list, int seed) {
    final shuffled = List<Track>.from(list);
    var random = seed;
    for (var i = shuffled.length - 1; i > 0; i--) {
      random = (random * 1103515245 + 12345) & 0x7fffffff;
      final j = (random % (i + 1)).toInt();
      final temp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = temp;
    }
    return shuffled;
  }

  bool get hasMoreTracks => _hasMore;
  int get totalTracks => _totalTracks;
  int get currentPage => _currentPage;

  Future<void> _init() async {
    print('🚀 AppState: _init() called');
    await _apiService.init();
    final session = await AudioSession.instance;
    await session.configure(const AudioSessionConfiguration.music());

    _positionSub = _playerService.progressStateStream.listen((progress) {
      _position = progress.current.inMilliseconds / 1000;
      _duration = progress.total.inMilliseconds / 1000;
      notifyListeners();
    });

    _stateSub = _playerService.playerStateStream.listen((state) {
      _isPlaying = state.playing;
      _isBuffering = state.processingState == ProcessingState.loading ||
          state.processingState == ProcessingState.buffering;
      notifyListeners();
    });

    _processingSub = _playerService.player.processingStateStream.listen((state) {
      if (state == ProcessingState.completed) {
        advanceToNext();
      }
    });

    print('🚀 AppState: About to call loadTracks()');
    await loadTracks();
    print('🚀 AppState: loadTracks() completed, _tracks.length = ${_tracks.length}');
    
    print('🚀 AppState: About to call loadJobs()');
    await loadJobs();
    
    // Load discovery tracks
    print('🚀 AppState: About to call _loadDiscoveryTracks()');
    await _loadDiscoveryTracks();
    
    _initialized = true;
    print('🚀 AppState: _init() completed, _initialized=true, _tracks.length=${_tracks.length}');
    notifyListeners();
  }
  
  Future<void> _loadDiscoveryTracks() async {
    try {
      // Load newly added tracks (last 10 days, max 8)
      final newlyAdded = await fetchNewlyAddedTracks();
      final tenDaysAgo = DateTime.now().subtract(const Duration(days: 10));
      final recentNewlyAdded = newlyAdded.where((track) {
        if (track.createdAt == null) return false;
        final createdAt = DateTime.parse(track.createdAt!);
        return createdAt.isAfter(tenDaysAgo);
      }).take(8).toList();
      _newlyAddedTracks = recentNewlyAdded;
      
      // Random tracks sẽ được tính từ readyTracks, không cần fetch riêng
      // Chỉ cần update seed để shuffle lại
      _updateRandomTracks();
    } catch (e) {
      debugPrint('Error loading discovery tracks: $e');
    }
  }
  
  void _updateRandomTracks() {
    // Random tracks lấy từ all ready tracks và shuffle
    final allReady = _tracks.where(_isReadyTrack).toList();
    if (allReady.isEmpty) {
      _randomTracks = [];
      return;
    }
    
    // Shuffle với seed hiện tại
    final shuffled = _shuffleWithSeed(allReady, _quickPickSeed + 1000);
    _randomTracks = shuffled.take(8).toList();
  }
  
  Future<void> reloadRandomPicks() async {
    // Reload = shuffle lại từ all tracks
    _quickPickSeed = DateTime.now().millisecondsSinceEpoch;
    _updateRandomTracks();
    notifyListeners();
  }

  Future<void> loadTracks({bool loadMore = false}) async {
    print('🎵 AppState: loadTracks called, loadMore: $loadMore, _loading: $_loading');
    if (_loading && !loadMore) {
      print('⚠️ AppState: loadTracks skipped because _loading=true');
      return;
    }
    _loading = true;
    _error = null;
    notifyListeners();

    if (!loadMore) {
      _currentPage = 1;
      _tracks.clear();
      _hasMore = true;
    } else if (!_hasMore) {
      _loading = false;
      notifyListeners();
      return;
    }

    try {
      print('🎵 AppState: Calling API service...');
      final response =
          await _apiService.fetchTracks(limit: 200, page: _currentPage);
      print('🎵 AppState: Received response with ${response.items.length} items');
      print('🎵 AppState: Response total: ${response.total}, limit: ${response.limit}, page: ${response.page}');
      
      if (response.items.isEmpty) {
        print('⚠️ AppState: Response has no items!');
      } else {
        print('✅ AppState: First track: id=${response.items.first.id}, title=${response.items.first.title}, status=${response.items.first.status}');
      }
      
      // Debug: Check track statuses BEFORE adding
      final readyCount = response.items.where(_isReadyTrack).length;
      final pendingCount = response.items.where((t) => t.status == 'pending').length;
      final blockedCount = response.items.where((t) => t.status == 'blocked').length;
      print('🎵 AppState: Track statuses - ready: $readyCount, pending: $pendingCount, blocked: $blockedCount');
      
      print('🎵 AppState: Adding ${response.items.length} tracks to _tracks (current: ${_tracks.length})');
      _tracks.addAll(response.items);
      print('🎵 AppState: After adding, _tracks.length = ${_tracks.length}');
      
      _totalTracks = response.total;
      _hasMore = _tracks.length < _totalTracks;
      _currentPage++;
      
      final totalReady = _tracks.where(_isReadyTrack).length;
      print('🎵 AppState: Total tracks: $_totalTracks, Has more: $_hasMore, Ready tracks: $totalReady');
      
      // Update random tracks khi có tracks mới
      _updateRandomTracks();
    } catch (err, stackTrace) {
      print('❌ AppState: Error loading tracks: $err');
      print('❌ AppState: Stack trace: $stackTrace');
      _error = err.toString();
    } finally {
      _loading = false;
      print('🎵 AppState: loadTracks completed, _loading=false, notifying listeners');
      notifyListeners();
    }
  }

  Future<void> loadJobs({int limit = 20}) async {
    _jobsLoading = true;
    _jobsError = null;
    notifyListeners();
    try {
      final response =
          await _apiService.fetchIngestionJobs(limit: limit, page: 1);
      _jobs = response.items;
    } catch (err) {
      _jobsError = err.toString();
    } finally {
      _jobsLoading = false;
      notifyListeners();
    }
  }

  Future<void> login(String username, String password) async {
    try {
      _loading = true;
      notifyListeners();
      await _apiService.login(username, password);
      await loadTracks();
      await loadJobs();
    } catch (e) {
      _error = e.toString();
    } finally {
      _loading = false;
      notifyListeners();
    }
  }

  Future<void> logout() async {
    await _apiService.logout();
    _tracks.clear();
    _queue.clear();
    _history.clear();
    _favorites.clear();
    _jobs.clear();
    notifyListeners();
  }

  Future<String?> uploadLocalTrack({
    required String filePath,
    String? title,
  }) async {
    final message = await _apiService.uploadLocalTrack(
      filePath: filePath,
      title: title,
    );
    await loadTracks();
    await loadJobs();
    return message;
  }

  Future<void> uploadFile(File file, String title) async {
    try {
      _jobsLoading = true;
      _jobsError = null;
      notifyListeners();

      // TODO: Implement file upload logic
      await Future.delayed(const Duration(seconds: 2)); // Simulate upload
      
      // Refresh jobs after upload
      await loadJobs();
    } catch (e) {
      _jobsError = e.toString();
    } finally {
      _jobsLoading = false;
      notifyListeners();
    }
  }

  Future<String?> ingestLink({
    required String url,
    String? title,
    String? note,
    String license = 'personal',
  }) async {
    final message = await _apiService.ingestExternalLink(
      url: url,
      title: title,
      note: note,
      license: license,
    );
    await loadTracks();
    await loadJobs();
    return message;
  }

  Future<List<Track>> fetchNewlyAddedTracks() async {
    try {
      final response = await _apiService.fetchTracks(
          limit: 10, page: 1, sortBy: 'createdAt', sortOrder: 'desc');
      return response.items.where(_isReadyTrack).toList();
    } catch (e) {
      debugPrint('Error fetching newly added tracks: $e');
      return [];
    }
  }

  Future<List<Track>> fetchRandomTracks() async {
    try {
      final response =
          await _apiService.fetchTracks(limit: 10, page: 1, sortBy: 'random');
      return response.items.where(_isReadyTrack).toList();
    } catch (e) {
      debugPrint('Error fetching random tracks: $e');
      return [];
    }
  }

  void updateSearch(String value) {
    _search = value;
    notifyListeners();
  }

  Future<void> playTrack(Track track, {bool fromHistory = false, List<Track>? newQueue}) async {
    if (track.status != 'ready' ||
        track.playback == null ||
        track.playback!.url.isEmpty) {
      return;
    }
    final playback = track.playback!;
    final normalizedUrl = _normalizePlaybackUrl(playback.url);
    if (playback.type.toLowerCase() == 'external') {
      if (_handleExternalPlayback(playback, overrideUrl: normalizedUrl)) {
        return;
      }
    }
    if (_current != null && _current!.id != track.id && !fromHistory) {
      _pushToHistory(_current!);
    }
    
    // Update play counts (similar to web app)
    _playCounts[track.id] = (_playCounts[track.id] ?? 0) + 1;
    _quickPickSeed = DateTime.now().millisecondsSinceEpoch;
    
    // Handle queue
    if (newQueue != null) {
      _queue
        ..clear()
        ..addAll(newQueue.where((item) => item.id != track.id));
    } else {
      _queue.removeWhere((item) => item.id == track.id);
    }
    
    _error = null;
    // Delegate to TrackPlayerService to setup and play
    await _playerService.playTrack(track);
    _current = track;
    notifyListeners();
  }

  void enqueueTrack(Track track) {
    if (track.status != 'ready' ||
        track.playback == null ||
        track.playback!.url.isEmpty) {
      return;
    }
    if (_queue.any((item) => item.id == track.id)) {
      return;
    }
    _queue.add(track);
    notifyListeners();
  }

  void removeFromQueue(int trackId) {
    _queue.removeWhere((track) => track.id == trackId);
    notifyListeners();
  }

  void clearQueue() {
    _queue.clear();
    notifyListeners();
  }

  void toggleFavorite(int trackId) {
    if (_favorites.contains(trackId)) {
      _favorites.remove(trackId);
    } else {
      _favorites.add(trackId);
    }
    notifyListeners();
  }

  void toggleRepeat() {
    _isRepeatOne = !_isRepeatOne;
    unawaited(_playerService.setLoopMode(_isRepeatOne ? LoopMode.one : LoopMode.off));
    notifyListeners();
  }

  void togglePlayPause() {
    if (_isPlaying) {
      unawaited(_playerService.pause());
    } else {
      unawaited(_playerService.play());
    }
  }

  void seekToPercent(double percent) {
    if (_duration <= 0) return;
    final seconds = (_duration * percent).clamp(0, _duration);
    unawaited(_playerService.seek(Duration(milliseconds: (seconds * 1000).round())));
  }

  Future<void> advanceToNext({bool ignoreRepeat = false}) async {
    if (!ignoreRepeat && _isRepeatOne && _current != null) {
      unawaited(_playerService.seek(Duration.zero));
      unawaited(_playerService.play());
      return;
    }

    if (_queue.isEmpty) {
      final fallback = await _selectRandomReadyTrack();
      if (fallback != null) {
        unawaited(playTrack(fallback));
      } else {
        _current = null;
        _isPlaying = false;
        _position = 0;
        _duration = 0;
        notifyListeners();
      }
      return;
    }

    final next = _queue.removeAt(0);
    unawaited(playTrack(next));
    notifyListeners();
  }

  void skipNext() => advanceToNext(ignoreRepeat: true);

  void skipPrevious() {
    if (_history.isEmpty) return;
    // History structure: oldest to newest, where newest is the current track that was just added
    // To go previous, we need to:
    // 1. Remove the last element (current track that was just added)
    // 2. Get the new last element as the previous track
    if (_history.length == 1) {
      // Only current track in history, can't go back further
      return;
    }
    
    _history.removeLast(); // Remove current track from history
    if (_history.isEmpty) return;
    
    final previous = _history.last; // Get the last element as previous
    if (_current != null) {
      _queue.insert(0, _current!);
    }
    unawaited(playTrack(previous, fromHistory: true));
    notifyListeners();
  }

  void shufflePlay() async {
    // Only exclude current track (scoring system handles the rest)
    final excluded = <int>{
      if (_current != null) _current!.id,
    };
    
    final response =
        await _apiService.fetchTracks(limit: 200, page: 1, sortBy: 'random');
    final candidates = response.items
        .where(_isReadyTrack)
        .where((track) => !excluded.contains(track.id))
        .toList();
    
    if (candidates.isEmpty) return;
    
    // Build recent history for scoring
    final recentHistory = _history.length > 12 
        ? _history.sublist(_history.length - 12)
        : _history;
    
    // Score all candidates using weighted scoring
    final scored = candidates.map((track) {
      return MapEntry(_calculateTrackScore(track, recentHistory), track);
    }).toList();
    
    // Sort by score descending
    scored.sort((a, b) => b.key.compareTo(a.key));
    
    // Group by score ranges (similar to web app) and shuffle within groups
    final scoreGroups = <int, List<Track>>{};
    for (final entry in scored) {
      final scoreGroup = (entry.key ~/ 10) * 10; // Round to nearest 10
      scoreGroups.putIfAbsent(scoreGroup, () => []).add(entry.value);
    }
    
    // Shuffle within each score group and combine
    final shuffledList = <Track>[];
    final sortedGroups = scoreGroups.entries.toList()
      ..sort((a, b) => b.key.compareTo(a.key));
    
    final seed = DateTime.now().millisecondsSinceEpoch;
    for (final group in sortedGroups) {
      final shuffled = _shuffleWithSeed(group.value, seed + group.key);
      shuffledList.addAll(shuffled);
    }
    
    // Final shuffle for extra variety
    final finalShuffled = _shuffleWithSeed(shuffledList, seed + 1000);
    
    if (finalShuffled.isEmpty) return;
    final first = finalShuffled.first;
    final rest = finalShuffled.skip(1);
    _queue
      ..clear()
      ..addAll(rest);
    unawaited(playTrack(first));
  }

  void disposeResources() {
    _positionSub?.cancel();
    _stateSub?.cancel();
    _processingSub?.cancel();
    _apiService.dispose();
    super.dispose();
  }

  @override
  void dispose() {
    disposeResources();
    super.dispose();
  }

  void _pushToHistory(Track track) {
    if (_history.length > 24) {
      _history.removeRange(0, _history.length - 24);
    }
    _history.add(track);
    // Track timestamp for freshness scoring
    _lastPlayedAt[track.id] = DateTime.now();
  }

  bool _isReadyTrack(Track track) {
    final isReady = track.status == 'ready' &&
        track.playback != null &&
        track.playback!.url.isNotEmpty;
    // Debug log để check
    if (!isReady && track.status == 'ready') {
      print('⚠️ Track ${track.id} has status=ready but playback is null or empty');
    }
    return isReady;
  }

  String _normalizePlaybackUrl(String url) => url.trim();

  bool _handleExternalPlayback(TrackPlayback playback, {String? overrideUrl}) {
    final type = playback.type.toLowerCase();
    if (type != 'external') {
      return false;
    }
    return false; // Simplified for now
  }

  // Calculate track score using weighted scoring (similar to web app)
  double _calculateTrackScore(Track track, List<Track> recentHistory) {
    double score = 50.0; // Base score
    
    // Freshness bonus: time since last play
    final lastPlayed = _lastPlayedAt[track.id];
    if (lastPlayed == null) {
      score += 30.0; // Never played = maximum freshness
    } else {
      final hoursSincePlay = DateTime.now().difference(lastPlayed).inHours;
      if (hoursSincePlay >= 48) {
        score += 30.0;
      } else if (hoursSincePlay >= 24) {
        score += 25.0;
      } else if (hoursSincePlay >= 12) {
        score += 20.0;
      } else if (hoursSincePlay >= 6) {
        score += 15.0;
      } else if (hoursSincePlay >= 2) {
        score += 10.0;
      } else if (hoursSincePlay >= 1) {
        score += 5.0;
      }
      // < 1 hour = 0 bonus
    }
    
    // Diversity bonus: different artist/genre from current
    if (_current != null) {
      final currentArtistIds = _current!.artists.map((a) => a.id).toSet();
      final trackArtistIds = track.artists.map((a) => a.id).toSet();
      if (currentArtistIds.intersection(trackArtistIds).isEmpty) {
        score += 10.0; // Different artist
      } else {
        score -= 5.0; // Same artist penalty
      }
      
      final currentGenreIds = _current!.genres.map((g) => g.id).toSet();
      final trackGenreIds = track.genres.map((g) => g.id).toSet();
      if (currentGenreIds.intersection(trackGenreIds).isEmpty && currentGenreIds.isNotEmpty) {
        score += 5.0; // Different genre
      } else if (currentGenreIds.isNotEmpty && trackGenreIds.isNotEmpty) {
        score -= 5.0; // Same genre penalty
      }
    }
    
    // Play count penalty
    final playCount = _playCounts[track.id] ?? 0;
    if (playCount == 0) {
      // No penalty
    } else if (playCount == 1) {
      score -= 2.0;
    } else if (playCount <= 3) {
      score -= 5.0;
    } else if (playCount <= 10) {
      score -= 10.0;
    } else if (playCount <= 25) {
      score -= 15.0;
    } else {
      score -= 20.0;
    }
    
    // Recent penalty: in recent history
    final recentCount = recentHistory.where((h) => h.id == track.id).length;
    if (recentCount > 0) {
      final position = recentHistory.indexWhere((h) => h.id == track.id);
      final total = recentHistory.length;
      final penalty = -30.0 + (position / total * 20.0);
      score += penalty.clamp(-30.0, -10.0);
    }
    
    // Favorite boost
    if (_favorites.contains(track.id)) {
      score += 10.0;
    }
    
    return score.clamp(0.0, 150.0);
  }

  Future<Track?> _selectRandomReadyTrack() async {
    // Build recent history for scoring
    final recentHistory = _history.length > 12 
        ? _history.sublist(_history.length - 12)
        : _history;
    
    // Build exclusion set: only current and queue (let scoring handle the rest)
    final excluded = <int>{
      if (_current != null) _current!.id,
      ..._queue.map((track) => track.id),
    };

    // Try to fetch more tracks to have better variety
    final maxPages = 3;
    final allCandidates = <Track>[];
    
    for (int page = 1; page <= maxPages; page++) {
      try {
        final response = await _apiService.fetchTracks(limit: 50, page: page, sortBy: 'random');
        final candidates = response.items
            .where(_isReadyTrack)
            .where((track) => !excluded.contains(track.id))
            .toList();
        allCandidates.addAll(candidates);
        
        // If we have enough candidates, break early
        if (allCandidates.length >= 30) break;
      } catch (e) {
        debugPrint('Error fetching random track (page $page): $e');
      }
    }
    
    // If no candidates from API, try local tracks
    if (allCandidates.isEmpty) {
      allCandidates.addAll(_tracks
          .where(_isReadyTrack)
          .where((track) => !excluded.contains(track.id))
          .toList());
    }
    
    if (allCandidates.isEmpty) return null;
    
    // Score all candidates
    final scored = allCandidates.map((track) {
      return MapEntry(_calculateTrackScore(track, recentHistory), track);
    }).toList();
    
    // Sort by score descending
    scored.sort((a, b) => b.key.compareTo(a.key));
    
    // Return top scored track
    return scored.first.value;
  }
}
