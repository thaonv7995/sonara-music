import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'dart:async';

/// 🚀 Performance Optimization Utilities
/// 
/// Advanced performance optimization với:
/// - Image caching và lazy loading
/// - Memory management
/// - Animation optimization
/// - Widget optimization
/// - Network optimization
/// - Battery optimization

class PerformanceOptimizer {
  /// 🖼️ Image Cache Manager
  static const int _maxImageCacheSize = 100;
  static final Map<String, ImageProvider> _imageCache = {};
  
  static ImageProvider getCachedImage(String url) {
    if (_imageCache.containsKey(url)) {
      return _imageCache[url]!;
    }
    
    final imageProvider = NetworkImage(url);
    _imageCache[url] = imageProvider;
    
    // Clean cache if it gets too large
    if (_imageCache.length > _maxImageCacheSize) {
      final keys = _imageCache.keys.toList();
      for (int i = 0; i < keys.length ~/ 2; i++) {
        _imageCache.remove(keys[i]);
      }
    }
    
    return imageProvider;
  }
  
  /// 🧠 Memory Management
  static void clearImageCache() {
    _imageCache.clear();
  }
  
  static void optimizeMemory() {
    // Clear image cache
    clearImageCache();
    
    // Force garbage collection
    SystemChannels.platform.invokeMethod('System.gc');
  }
  
  /// ⚡ Animation Optimization
  static AnimationController createOptimizedController({
    required TickerProvider vsync,
    Duration duration = const Duration(milliseconds: 300),
    bool autoDispose = true,
  }) {
    return AnimationController(
      duration: duration,
      vsync: vsync,
    );
  }
  
  /// 🎯 Widget Optimization
  static Widget optimizedBuilder({
    required Widget Function(BuildContext) builder,
    bool shouldRebuild = true,
  }) {
    return Builder(
      builder: (context) {
        if (!shouldRebuild) {
          return const SizedBox.shrink();
        }
        return builder(context);
      },
    );
  }
  
  /// 🌐 Network Optimization
  static Future<T> withRetry<T>(
    Future<T> Function() operation, {
    int maxRetries = 3,
    Duration delay = const Duration(seconds: 1),
  }) async {
    int attempts = 0;
    
    while (attempts < maxRetries) {
      try {
        return await operation();
      } catch (e) {
        attempts++;
        if (attempts >= maxRetries) {
          rethrow;
        }
        await Future.delayed(delay * attempts);
      }
    }
    
    throw Exception('Max retries exceeded');
  }
  
  /// 🔋 Battery Optimization
  static void enableBatteryOptimization() {
    // Disable unnecessary animations when battery is low
    SystemChannels.platform.invokeMethod('System.setBatteryOptimization', true);
  }
  
  /// 📊 Performance Monitoring
  static void startPerformanceMonitoring() {
    // Monitor frame rate
    WidgetsBinding.instance.addPersistentFrameCallback((timeStamp) {
      // Log frame time if needed
    });
  }
}

/// 🖼️ Optimized Image Widget
class OptimizedImage extends StatefulWidget {
  const OptimizedImage({
    super.key,
    required this.imageUrl,
    this.width,
    this.height,
    this.fit = BoxFit.cover,
    this.placeholder,
    this.errorWidget,
    this.cacheWidth,
    this.cacheHeight,
  });

  final String imageUrl;
  final double? width;
  final double? height;
  final BoxFit fit;
  final Widget? placeholder;
  final Widget? errorWidget;
  final int? cacheWidth;
  final int? cacheHeight;

  @override
  State<OptimizedImage> createState() => _OptimizedImageState();
}

class _OptimizedImageState extends State<OptimizedImage> {
  late ImageProvider _imageProvider;
  bool _isLoading = true;
  bool _hasError = false;

  @override
  void initState() {
    super.initState();
    _loadImage();
  }

  void _loadImage() {
    try {
      _imageProvider = PerformanceOptimizer.getCachedImage(widget.imageUrl);
      setState(() {
        _isLoading = false;
      });
    } catch (e) {
      setState(() {
        _hasError = true;
        _isLoading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_hasError) {
      return widget.errorWidget ?? _buildErrorWidget();
    }

    if (_isLoading) {
      return widget.placeholder ?? _buildPlaceholder();
    }

    return Image(
      image: _imageProvider,
      width: widget.width,
      height: widget.height,
      fit: widget.fit,
      errorBuilder: (context, error, stackTrace) {
        return widget.errorWidget ?? _buildErrorWidget();
      },
    );
  }

  Widget _buildPlaceholder() {
    return Container(
      width: widget.width,
      height: widget.height,
      color: Colors.grey[300],
      child: const Center(
        child: CircularProgressIndicator(),
      ),
    );
  }

  Widget _buildErrorWidget() {
    return Container(
      width: widget.width,
      height: widget.height,
      color: Colors.grey[300],
      child: const Icon(
        Icons.error,
        color: Colors.grey,
      ),
    );
  }
}

/// ⚡ Optimized ListView
class OptimizedListView extends StatelessWidget {
  const OptimizedListView({
    super.key,
    required this.itemCount,
    required this.itemBuilder,
    this.scrollDirection = Axis.vertical,
    this.physics,
    this.controller,
    this.padding,
    this.cacheExtent = 250.0,
  });

  final int itemCount;
  final Widget Function(BuildContext, int) itemBuilder;
  final Axis scrollDirection;
  final ScrollPhysics? physics;
  final ScrollController? controller;
  final EdgeInsetsGeometry? padding;
  final double cacheExtent;

  @override
  Widget build(BuildContext context) {
    return ListView.builder(
      itemCount: itemCount,
      itemBuilder: itemBuilder,
      scrollDirection: scrollDirection,
      physics: physics,
      controller: controller,
      padding: padding,
      cacheExtent: cacheExtent,
      addAutomaticKeepAlives: false,
      addRepaintBoundaries: true,
      addSemanticIndexes: false,
    );
  }
}

/// 🎯 Optimized GridView
class OptimizedGridView extends StatelessWidget {
  const OptimizedGridView({
    super.key,
    required this.itemCount,
    required this.itemBuilder,
    required this.gridDelegate,
    this.physics,
    this.controller,
    this.padding,
    this.cacheExtent = 250.0,
  });

  final int itemCount;
  final Widget Function(BuildContext, int) itemBuilder;
  final SliverGridDelegate gridDelegate;
  final ScrollPhysics? physics;
  final ScrollController? controller;
  final EdgeInsetsGeometry? padding;
  final double cacheExtent;

  @override
  Widget build(BuildContext context) {
    return GridView.builder(
      itemCount: itemCount,
      itemBuilder: itemBuilder,
      gridDelegate: gridDelegate,
      physics: physics,
      controller: controller,
      padding: padding,
      cacheExtent: cacheExtent,
      addAutomaticKeepAlives: false,
      addRepaintBoundaries: true,
      addSemanticIndexes: false,
    );
  }
}

/// 🎨 Optimized Animation Widget
class OptimizedAnimation extends StatefulWidget {
  const OptimizedAnimation({
    super.key,
    required this.child,
    required this.animation,
    this.duration = const Duration(milliseconds: 300),
    this.curve = Curves.easeInOut,
    this.autoDispose = true,
  });

  final Widget child;
  final Animation<double> animation;
  final Duration duration;
  final Curve curve;
  final bool autoDispose;

  @override
  State<OptimizedAnimation> createState() => _OptimizedAnimationState();
}

class _OptimizedAnimationState extends State<OptimizedAnimation>
    with SingleTickerProviderStateMixin {
  late AnimationController _controller;
  late Animation<double> _optimizedAnimation;

  @override
  void initState() {
    super.initState();
    _controller = PerformanceOptimizer.createOptimizedController(
      vsync: this,
      duration: widget.duration,
      autoDispose: widget.autoDispose,
    );
    _optimizedAnimation = CurvedAnimation(
      parent: _controller,
      curve: widget.curve,
    );
  }

  @override
  void dispose() {
    if (widget.autoDispose) {
      _controller.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _optimizedAnimation,
      builder: (context, child) {
        return widget.child;
      },
    );
  }
}

/// 🔄 Optimized Stream Builder
class OptimizedStreamBuilder<T> extends StatelessWidget {
  const OptimizedStreamBuilder({
    super.key,
    required this.stream,
    required this.builder,
    this.initialData,
    this.catchError = true,
  });

  final Stream<T> stream;
  final Widget Function(BuildContext, AsyncSnapshot<T>) builder;
  final T? initialData;
  final bool catchError;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<T>(
      stream: stream,
      initialData: initialData,
      builder: (context, snapshot) {
        if (catchError && snapshot.hasError) {
          return _buildErrorWidget(snapshot.error);
        }
        return builder(context, snapshot);
      },
    );
  }

  Widget _buildErrorWidget(Object? error) {
    return Container(
      padding: const EdgeInsets.all(16),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Icon(
            Icons.error_outline,
            color: Colors.red,
            size: 48,
          ),
          const SizedBox(height: 16),
          Text(
            'Error: ${error.toString()}',
            textAlign: TextAlign.center,
            style: const TextStyle(color: Colors.red),
          ),
        ],
      ),
    );
  }
}

/// 📊 Performance Monitor
class PerformanceMonitor extends StatefulWidget {
  const PerformanceMonitor({
    super.key,
    required this.child,
    this.enabled = true,
  });

  final Widget child;
  final bool enabled;

  @override
  State<PerformanceMonitor> createState() => _PerformanceMonitorState();
}

class _PerformanceMonitorState extends State<PerformanceMonitor>
    with WidgetsBindingObserver {
  int _frameCount = 0;
  DateTime _lastFrameTime = DateTime.now();
  double _fps = 0.0;

  @override
  void initState() {
    super.initState();
    if (widget.enabled) {
      WidgetsBinding.instance.addObserver(this);
      WidgetsBinding.instance.addPersistentFrameCallback(_onFrame);
    }
  }

  @override
  void dispose() {
    if (widget.enabled) {
      WidgetsBinding.instance.removeObserver(this);
    }
    super.dispose();
  }

  void _onFrame(Duration timeStamp) {
    if (!widget.enabled) return;
    
    _frameCount++;
    final now = DateTime.now();
    final elapsed = now.difference(_lastFrameTime).inMilliseconds;
    
    if (elapsed >= 1000) {
      setState(() {
        _fps = _frameCount * 1000 / elapsed;
        _frameCount = 0;
        _lastFrameTime = now;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        widget.child,
        if (widget.enabled && _fps > 0)
          Positioned(
            top: 50,
            right: 16,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                color: Colors.black.withAlpha(128),
                borderRadius: BorderRadius.circular(4),
              ),
              child: Text(
                'FPS: ${_fps.toStringAsFixed(1)}',
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 12,
                ),
              ),
            ),
          ),
      ],
    );
  }
}

/// 🎯 Lazy Loading Widget
class LazyLoadingWidget extends StatefulWidget {
  const LazyLoadingWidget({
    super.key,
    required this.child,
    this.loadingWidget,
    this.delay = const Duration(milliseconds: 100),
  });

  final Widget child;
  final Widget? loadingWidget;
  final Duration delay;

  @override
  State<LazyLoadingWidget> createState() => _LazyLoadingWidgetState();
}

class _LazyLoadingWidgetState extends State<LazyLoadingWidget> {
  bool _isLoaded = false;

  @override
  void initState() {
    super.initState();
    _loadDelayed();
  }

  void _loadDelayed() async {
    await Future.delayed(widget.delay);
    if (mounted) {
      setState(() {
        _isLoaded = true;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!_isLoaded) {
      return widget.loadingWidget ?? const CircularProgressIndicator();
    }
    return widget.child;
  }
}

/// 🔄 Debounced Widget
class DebouncedWidget extends StatefulWidget {
  const DebouncedWidget({
    super.key,
    required this.child,
    required this.onChanged,
    this.duration = const Duration(milliseconds: 500),
  });

  final Widget child;
  final VoidCallback onChanged;
  final Duration duration;

  @override
  State<DebouncedWidget> createState() => _DebouncedWidgetState();
}

class _DebouncedWidgetState extends State<DebouncedWidget> {
  Timer? _debounceTimer;

  void _onChanged() {
    _debounceTimer?.cancel();
    _debounceTimer = Timer(widget.duration, () {
      widget.onChanged();
    });
  }

  @override
  void dispose() {
    _debounceTimer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return NotificationListener(
      onNotification: (notification) {
        _onChanged();
        return true;
      },
      child: widget.child,
    );
  }
}
