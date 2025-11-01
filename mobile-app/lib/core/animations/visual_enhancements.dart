import 'package:flutter/material.dart';
import 'dart:math' as math;
import 'dart:ui';

import '../design_system/app_design_system.dart';

/// 🌈 Visual Enhancements với Parallax Effects và Dynamic Gradients
/// 
/// Advanced visual effects với:
/// - Parallax scrolling effects
/// - Dynamic gradients that react to music playback
/// - Particle effects cho special events
/// - Blur effects và depth
/// - Color transitions và animations

class VisualEnhancements {
  /// 🌊 Parallax Scrolling Effect
  static Widget parallaxScroll({
    required Widget child,
    required ScrollController scrollController,
    double parallaxFactor = 0.5,
  }) {
    return _ParallaxScroll(
      scrollController: scrollController,
      parallaxFactor: parallaxFactor,
      child: child,
    );
  }

  /// 🎨 Dynamic Gradient Background
  static Widget dynamicGradient({
    required Widget child,
    List<Color>? colors,
    AlignmentGeometry begin = Alignment.topLeft,
    AlignmentGeometry end = Alignment.bottomRight,
    Duration duration = const Duration(seconds: 3),
    bool animate = true,
  }) {
    return _DynamicGradient(
      colors: colors ?? [
        AppColors.primary,
        AppColors.secondary,
        AppColors.tertiary,
      ],
      begin: begin,
      end: end,
      duration: duration,
      animate: animate,
      child: child,
    );
  }

  /// ✨ Particle Effect
  static Widget particleEffect({
    required Widget child,
    int particleCount = 50,
    Duration duration = const Duration(seconds: 2),
    Color particleColor = AppColors.primary,
    double particleSize = 4.0,
  }) {
    return _ParticleEffect(
      particleCount: particleCount,
      duration: duration,
      particleColor: particleColor,
      particleSize: particleSize,
      child: child,
    );
  }

  /// 🌫️ Blur Effect
  static Widget blurEffect({
    required Widget child,
    double sigmaX = 10.0,
    double sigmaY = 10.0,
    Color? backgroundColor,
  }) {
    return BackdropFilter(
      filter: ImageFilter.blur(sigmaX: sigmaX, sigmaY: sigmaY),
      child: Container(
        color: backgroundColor ?? Colors.transparent,
        child: child,
      ),
    );
  }

  /// 🎵 Music Reactive Gradient
  static Widget musicReactiveGradient({
    required Widget child,
    required Stream<double> audioLevelStream,
    List<Color>? baseColors,
    double intensity = 0.3,
  }) {
    return _MusicReactiveGradient(
      audioLevelStream: audioLevelStream,
      baseColors: baseColors ?? [
        AppColors.primary,
        AppColors.secondary,
        AppColors.tertiary,
      ],
      intensity: intensity,
      child: child,
    );
  }

  /// 🌈 Color Transition
  static Widget colorTransition({
    required Widget child,
    required Color fromColor,
    required Color toColor,
    Duration duration = const Duration(milliseconds: 500),
    Curve curve = Curves.easeInOut,
  }) {
    return _ColorTransition(
      fromColor: fromColor,
      toColor: toColor,
      duration: duration,
      curve: curve,
      child: child,
    );
  }

  /// 🎭 Depth Effect
  static Widget depthEffect({
    required Widget child,
    double depth = 10.0,
    Color shadowColor = Colors.black,
    Offset offset = const Offset(0, 4),
  }) {
    return Container(
      decoration: BoxDecoration(
        boxShadow: [
          BoxShadow(
            color: shadowColor.withAlpha(128),
            blurRadius: depth,
            spreadRadius: 0,
            offset: offset,
          ),
        ],
      ),
      child: child,
    );
  }

  /// 🌟 Glow Effect
  static Widget glowEffect({
    required Widget child,
    Color glowColor = AppColors.primary,
    double blurRadius = 20.0,
    double spreadRadius = 0.0,
  }) {
    return Container(
      decoration: BoxDecoration(
        boxShadow: [
          BoxShadow(
            color: glowColor.withAlpha(128),
            blurRadius: blurRadius,
            spreadRadius: spreadRadius,
          ),
        ],
      ),
      child: child,
    );
  }

  /// 🎨 Animated Background Pattern
  static Widget animatedBackgroundPattern({
    required Widget child,
    Duration duration = const Duration(seconds: 10),
    int patternCount = 20,
    Color patternColor = AppColors.primary,
  }) {
    return _AnimatedBackgroundPattern(
      duration: duration,
      patternCount: patternCount,
      patternColor: patternColor,
      child: child,
    );
  }
}

/// 🌊 Parallax Scroll Widget
class _ParallaxScroll extends StatelessWidget {
  const _ParallaxScroll({
    required this.child,
    required this.scrollController,
    required this.parallaxFactor,
  });

  final Widget child;
  final ScrollController scrollController;
  final double parallaxFactor;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: scrollController,
      builder: (context, _) {
        final offset = scrollController.hasClients ? scrollController.offset : 0.0;
        return Transform.translate(
          offset: Offset(0, offset * parallaxFactor),
          child: child,
        );
      },
    );
  }
}

/// 🎨 Dynamic Gradient Widget
class _DynamicGradient extends StatefulWidget {
  const _DynamicGradient({
    required this.child,
    required this.colors,
    required this.begin,
    required this.end,
    required this.duration,
    required this.animate,
  });

  final Widget child;
  final List<Color> colors;
  final AlignmentGeometry begin;
  final AlignmentGeometry end;
  final Duration duration;
  final bool animate;

  @override
  State<_DynamicGradient> createState() => _DynamicGradientState();
}

class _DynamicGradientState extends State<_DynamicGradient>
    with SingleTickerProviderStateMixin {
  late AnimationController _controller;
  late Animation<double> _animation;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      duration: widget.duration,
      vsync: this,
    );
    _animation = CurvedAnimation(
      parent: _controller,
      curve: Curves.easeInOut,
    );
    
    if (widget.animate) {
      _controller.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _animation,
      builder: (context, child) {
        return Container(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: widget.begin,
              end: widget.end,
              colors: widget.colors.map((color) {
                return Color.lerp(
                  color,
                  color.withAlpha(128),
                  _animation.value,
                )!;
              }).toList(),
            ),
          ),
          child: widget.child,
        );
      },
    );
  }
}

/// ✨ Particle Effect Widget
class _ParticleEffect extends StatefulWidget {
  const _ParticleEffect({
    required this.child,
    required this.particleCount,
    required this.duration,
    required this.particleColor,
    required this.particleSize,
  });

  final Widget child;
  final int particleCount;
  final Duration duration;
  final Color particleColor;
  final double particleSize;

  @override
  State<_ParticleEffect> createState() => _ParticleEffectState();
}

class _ParticleEffectState extends State<_ParticleEffect>
    with SingleTickerProviderStateMixin {
  late AnimationController _controller;
  late List<Particle> _particles;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      duration: widget.duration,
      vsync: this,
    );
    _particles = _generateParticles();
    _controller.repeat();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  List<Particle> _generateParticles() {
    final random = math.Random();
    return List.generate(widget.particleCount, (index) {
      return Particle(
        x: random.nextDouble(),
        y: random.nextDouble(),
        vx: (random.nextDouble() - 0.5) * 0.02,
        vy: (random.nextDouble() - 0.5) * 0.02,
        size: widget.particleSize + random.nextDouble() * 2,
        opacity: random.nextDouble(),
      );
    });
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        widget.child,
        AnimatedBuilder(
          animation: _controller,
          builder: (context, child) {
            return CustomPaint(
              painter: _ParticlePainter(
                particles: _particles,
                animation: _controller.value,
                color: widget.particleColor,
              ),
              size: Size.infinite,
            );
          },
        ),
      ],
    );
  }
}

/// 🎵 Music Reactive Gradient Widget
class _MusicReactiveGradient extends StatelessWidget {
  const _MusicReactiveGradient({
    required this.child,
    required this.audioLevelStream,
    required this.baseColors,
    required this.intensity,
  });

  final Widget child;
  final Stream<double> audioLevelStream;
  final List<Color> baseColors;
  final double intensity;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<double>(
      stream: audioLevelStream,
      builder: (context, snapshot) {
        final audioLevel = snapshot.data ?? 0.0;
        final enhancedColors = baseColors.map((color) {
          return Color.lerp(
            color,
            color.withAlpha(255),
            audioLevel * intensity,
          )!;
        }).toList();

        return Container(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: enhancedColors,
            ),
          ),
          child: child,
        );
      },
    );
  }
}

/// 🌈 Color Transition Widget
class _ColorTransition extends StatefulWidget {
  const _ColorTransition({
    required this.child,
    required this.fromColor,
    required this.toColor,
    required this.duration,
    required this.curve,
  });

  final Widget child;
  final Color fromColor;
  final Color toColor;
  final Duration duration;
  final Curve curve;

  @override
  State<_ColorTransition> createState() => _ColorTransitionState();
}

class _ColorTransitionState extends State<_ColorTransition>
    with SingleTickerProviderStateMixin {
  late AnimationController _controller;
  late Animation<Color?> _animation;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      duration: widget.duration,
      vsync: this,
    );
    _animation = ColorTween(
      begin: widget.fromColor,
      end: widget.toColor,
    ).animate(CurvedAnimation(
      parent: _controller,
      curve: widget.curve,
    ));
    _controller.forward();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _animation,
      builder: (context, child) {
        return Container(
          color: _animation.value,
          child: widget.child,
        );
      },
    );
  }
}

/// 🎨 Animated Background Pattern Widget
class _AnimatedBackgroundPattern extends StatefulWidget {
  const _AnimatedBackgroundPattern({
    required this.child,
    required this.duration,
    required this.patternCount,
    required this.patternColor,
  });

  final Widget child;
  final Duration duration;
  final int patternCount;
  final Color patternColor;

  @override
  State<_AnimatedBackgroundPattern> createState() => _AnimatedBackgroundPatternState();
}

class _AnimatedBackgroundPatternState extends State<_AnimatedBackgroundPattern>
    with SingleTickerProviderStateMixin {
  late AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      duration: widget.duration,
      vsync: this,
    );
    _controller.repeat();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        widget.child,
        AnimatedBuilder(
          animation: _controller,
          builder: (context, child) {
            return CustomPaint(
              painter: _BackgroundPatternPainter(
                animation: _controller.value,
                patternCount: widget.patternCount,
                color: widget.patternColor,
              ),
              size: Size.infinite,
            );
          },
        ),
      ],
    );
  }
}

/// 📊 Particle Class
class Particle {
  Particle({
    required this.x,
    required this.y,
    required this.vx,
    required this.vy,
    required this.size,
    required this.opacity,
  });

  double x;
  double y;
  double vx;
  double vy;
  double size;
  double opacity;
}

/// 🎨 Particle Painter
class _ParticlePainter extends CustomPainter {
  const _ParticlePainter({
    required this.particles,
    required this.animation,
    required this.color,
  });

  final List<Particle> particles;
  final double animation;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color.withAlpha((255 * animation).round())
      ..style = PaintingStyle.fill;

    for (final particle in particles) {
      // Update particle position
      particle.x += particle.vx;
      particle.y += particle.vy;

      // Wrap around screen
      if (particle.x < 0) particle.x = 1;
      if (particle.x > 1) particle.x = 0;
      if (particle.y < 0) particle.y = 1;
      if (particle.y > 1) particle.y = 0;

      // Draw particle
      canvas.drawCircle(
        Offset(
          particle.x * size.width,
          particle.y * size.height,
        ),
        particle.size,
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => true;
}

/// 🎨 Background Pattern Painter
class _BackgroundPatternPainter extends CustomPainter {
  const _BackgroundPatternPainter({
    required this.animation,
    required this.patternCount,
    required this.color,
  });

  final double animation;
  final int patternCount;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color.withAlpha(51)
      ..style = PaintingStyle.fill;

    final random = math.Random(42); // Fixed seed for consistent pattern

    for (int i = 0; i < patternCount; i++) {
      final x = (random.nextDouble() * size.width + animation * 100) % size.width;
      final y = (random.nextDouble() * size.height + animation * 50) % size.height;
      final radius = 20 + (random.nextDouble() * 30);

      canvas.drawCircle(
        Offset(x, y),
        radius,
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => true;
}
