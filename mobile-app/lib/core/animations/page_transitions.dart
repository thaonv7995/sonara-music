import 'package:flutter/material.dart';

import '../design_system/app_design_system.dart';

/// 🎭 Custom Page Transitions với Shared Elements
/// 
/// Advanced page transitions với:
/// - Shared element transitions
/// - Custom page transition animations
/// - Hero animations cho album art
/// - Smooth navigation transitions
/// - Gesture-based transitions

class CustomPageTransitions {
  /// 🎵 Shared Element Transition cho Album Art
  static Route<T> sharedElementRoute<T extends Object?>(
    Widget page, {
    required String heroTag,
    Duration duration = const Duration(milliseconds: 300),
    Curve curve = Curves.easeInOut,
  }) {
    return PageRouteBuilder<T>(
      pageBuilder: (context, animation, secondaryAnimation) => page,
      transitionDuration: duration,
      reverseTransitionDuration: duration,
      transitionsBuilder: (context, animation, secondaryAnimation, child) {
        return FadeTransition(
          opacity: animation,
          child: SlideTransition(
            position: Tween<Offset>(
              begin: const Offset(0.0, 0.1),
              end: Offset.zero,
            ).animate(CurvedAnimation(
              parent: animation,
              curve: curve,
            )),
            child: child,
          ),
        );
      },
    );
  }

  /// 🎨 Hero Transition cho Album Art
  static Route<T> heroRoute<T extends Object?>(
    Widget page, {
    required String heroTag,
    Duration duration = const Duration(milliseconds: 400),
    Curve curve = Curves.easeInOut,
  }) {
    return PageRouteBuilder<T>(
      pageBuilder: (context, animation, secondaryAnimation) => page,
      transitionDuration: duration,
      reverseTransitionDuration: duration,
      transitionsBuilder: (context, animation, secondaryAnimation, child) {
        return Hero(
          tag: heroTag,
          child: FadeTransition(
            opacity: animation,
            child: ScaleTransition(
              scale: Tween<double>(
                begin: 0.8,
                end: 1.0,
              ).animate(CurvedAnimation(
                parent: animation,
                curve: curve,
              )),
              child: child,
            ),
          ),
        );
      },
    );
  }

  /// 🌊 Slide Transition
  static Route<T> slideRoute<T extends Object?>(
    Widget page, {
    SlideDirection direction = SlideDirection.right,
    Duration duration = const Duration(milliseconds: 300),
    Curve curve = Curves.easeInOut,
  }) {
    return PageRouteBuilder<T>(
      pageBuilder: (context, animation, secondaryAnimation) => page,
      transitionDuration: duration,
      reverseTransitionDuration: duration,
      transitionsBuilder: (context, animation, secondaryAnimation, child) {
        Offset begin;
        switch (direction) {
          case SlideDirection.left:
            begin = const Offset(1.0, 0.0);
            break;
          case SlideDirection.right:
            begin = const Offset(-1.0, 0.0);
            break;
          case SlideDirection.up:
            begin = const Offset(0.0, 1.0);
            break;
          case SlideDirection.down:
            begin = const Offset(0.0, -1.0);
            break;
        }

        return SlideTransition(
          position: Tween<Offset>(
            begin: begin,
            end: Offset.zero,
          ).animate(CurvedAnimation(
            parent: animation,
            curve: curve,
          )),
          child: FadeTransition(
            opacity: animation,
            child: child,
          ),
        );
      },
    );
  }

  /// 🌀 Scale Transition
  static Route<T> scaleRoute<T extends Object?>(
    Widget page, {
    Duration duration = const Duration(milliseconds: 300),
    Curve curve = Curves.easeInOut,
  }) {
    return PageRouteBuilder<T>(
      pageBuilder: (context, animation, secondaryAnimation) => page,
      transitionDuration: duration,
      reverseTransitionDuration: duration,
      transitionsBuilder: (context, animation, secondaryAnimation, child) {
        return ScaleTransition(
          scale: Tween<double>(
            begin: 0.0,
            end: 1.0,
          ).animate(CurvedAnimation(
            parent: animation,
            curve: curve,
          )),
          child: FadeTransition(
            opacity: animation,
            child: child,
          ),
        );
      },
    );
  }

  /// 🎪 Rotation Transition
  static Route<T> rotationRoute<T extends Object?>(
    Widget page, {
    Duration duration = const Duration(milliseconds: 400),
    Curve curve = Curves.easeInOut,
  }) {
    return PageRouteBuilder<T>(
      pageBuilder: (context, animation, secondaryAnimation) => page,
      transitionDuration: duration,
      reverseTransitionDuration: duration,
      transitionsBuilder: (context, animation, secondaryAnimation, child) {
        return RotationTransition(
          turns: Tween<double>(
            begin: 0.0,
            end: 1.0,
          ).animate(CurvedAnimation(
            parent: animation,
            curve: curve,
          )),
          child: FadeTransition(
            opacity: animation,
            child: child,
          ),
        );
      },
    );
  }

  /// 🌈 Fade Transition
  static Route<T> fadeRoute<T extends Object?>(
    Widget page, {
    Duration duration = const Duration(milliseconds: 250),
    Curve curve = Curves.easeInOut,
  }) {
    return PageRouteBuilder<T>(
      pageBuilder: (context, animation, secondaryAnimation) => page,
      transitionDuration: duration,
      reverseTransitionDuration: duration,
      transitionsBuilder: (context, animation, secondaryAnimation, child) {
        return FadeTransition(
          opacity: animation,
          child: child,
        );
      },
    );
  }
}

/// 📐 Slide Direction Enum
enum SlideDirection {
  left,
  right,
  up,
  down,
}

/// 🎭 Shared Element Widget
class SharedElement extends StatelessWidget {
  const SharedElement({
    super.key,
    required this.tag,
    required this.child,
    this.animation,
  });

  final String tag;
  final Widget child;
  final Animation<double>? animation;

  @override
  Widget build(BuildContext context) {
    return Hero(
      tag: tag,
      child: Material(
        color: Colors.transparent,
        child: child,
      ),
    );
  }
}

/// 🎨 Animated Container với Shared Element
class AnimatedSharedContainer extends StatefulWidget {
  const AnimatedSharedContainer({
    super.key,
    required this.tag,
    required this.child,
    this.duration = const Duration(milliseconds: 300),
    this.curve = Curves.easeInOut,
  });

  final String tag;
  final Widget child;
  final Duration duration;
  final Curve curve;

  @override
  State<AnimatedSharedContainer> createState() => _AnimatedSharedContainerState();
}

class _AnimatedSharedContainerState extends State<AnimatedSharedContainer>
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
      curve: widget.curve,
    );
    _controller.forward();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SharedElement(
      tag: widget.tag,
      child: AnimatedBuilder(
        animation: _animation,
        builder: (context, child) {
          return Transform.scale(
            scale: _animation.value,
            child: Opacity(
              opacity: _animation.value,
              child: widget.child,
            ),
          );
        },
      ),
    );
  }
}

/// 🎵 Album Art Shared Element
class AlbumArtSharedElement extends StatelessWidget {
  const AlbumArtSharedElement({
    super.key,
    required this.tag,
    required this.imageUrl,
    required this.fallbackText,
    this.size = 200.0,
    this.borderRadius = 16.0,
  });

  final String tag;
  final String? imageUrl;
  final String fallbackText;
  final double size;
  final double borderRadius;

  @override
  Widget build(BuildContext context) {
    return SharedElement(
      tag: tag,
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(borderRadius),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withAlpha(128),
              blurRadius: 20,
              spreadRadius: 0,
            ),
          ],
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(borderRadius),
          child: imageUrl != null
              ? Image.network(
                  imageUrl!,
                  width: size,
                  height: size,
                  fit: BoxFit.cover,
                  errorBuilder: (context, error, stackTrace) => _buildFallback(),
                )
              : _buildFallback(),
        ),
      ),
    );
  }

  Widget _buildFallback() {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(borderRadius),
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
          fallbackText,
          style: AppTypography.displayMedium.copyWith(
            color: AppColors.surface,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
    );
  }
}

/// 🎭 Page Transition Builder
class PageTransitionBuilder {
  static Widget buildTransition(
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child, {
    PageTransitionType type = PageTransitionType.slide,
    SlideDirection direction = SlideDirection.right,
    Duration duration = const Duration(milliseconds: 300),
    Curve curve = Curves.easeInOut,
  }) {
    switch (type) {
      case PageTransitionType.slide:
        return _buildSlideTransition(
          animation,
          child,
          direction: direction,
          curve: curve,
        );
      case PageTransitionType.scale:
        return _buildScaleTransition(animation, child, curve: curve);
      case PageTransitionType.fade:
        return _buildFadeTransition(animation, child);
      case PageTransitionType.rotation:
        return _buildRotationTransition(animation, child, curve: curve);
      case PageTransitionType.sharedElement:
        return _buildSharedElementTransition(animation, child, curve: curve);
    }
  }

  static Widget _buildSlideTransition(
    Animation<double> animation,
    Widget child, {
    required SlideDirection direction,
    required Curve curve,
  }) {
    Offset begin;
    switch (direction) {
      case SlideDirection.left:
        begin = const Offset(1.0, 0.0);
        break;
      case SlideDirection.right:
        begin = const Offset(-1.0, 0.0);
        break;
      case SlideDirection.up:
        begin = const Offset(0.0, 1.0);
        break;
      case SlideDirection.down:
        begin = const Offset(0.0, -1.0);
        break;
    }

    return SlideTransition(
      position: Tween<Offset>(
        begin: begin,
        end: Offset.zero,
      ).animate(CurvedAnimation(
        parent: animation,
        curve: curve,
      )),
      child: FadeTransition(
        opacity: animation,
        child: child,
      ),
    );
  }

  static Widget _buildScaleTransition(
    Animation<double> animation,
    Widget child, {
    required Curve curve,
  }) {
    return ScaleTransition(
      scale: Tween<double>(
        begin: 0.0,
        end: 1.0,
      ).animate(CurvedAnimation(
        parent: animation,
        curve: curve,
      )),
      child: FadeTransition(
        opacity: animation,
        child: child,
      ),
    );
  }

  static Widget _buildFadeTransition(
    Animation<double> animation,
    Widget child,
  ) {
    return FadeTransition(
      opacity: animation,
      child: child,
    );
  }

  static Widget _buildRotationTransition(
    Animation<double> animation,
    Widget child, {
    required Curve curve,
  }) {
    return RotationTransition(
      turns: Tween<double>(
        begin: 0.0,
        end: 1.0,
      ).animate(CurvedAnimation(
        parent: animation,
        curve: curve,
      )),
      child: FadeTransition(
        opacity: animation,
        child: child,
      ),
    );
  }

  static Widget _buildSharedElementTransition(
    Animation<double> animation,
    Widget child, {
    required Curve curve,
  }) {
    return FadeTransition(
      opacity: animation,
      child: SlideTransition(
        position: Tween<Offset>(
          begin: const Offset(0.0, 0.1),
          end: Offset.zero,
        ).animate(CurvedAnimation(
          parent: animation,
          curve: curve,
        )),
        child: child,
      ),
    );
  }
}

/// 📋 Page Transition Type Enum
enum PageTransitionType {
  slide,
  scale,
  fade,
  rotation,
  sharedElement,
}

/// 🎭 Custom Route với Shared Elements
class CustomRoute<T> extends PageRoute<T> {
  CustomRoute({
    required this.builder,
    this.transitionType = PageTransitionType.slide,
    this.slideDirection = SlideDirection.right,
    this.duration = const Duration(milliseconds: 300),
    this.curve = Curves.easeInOut,
    this.opaque = true,
    this.barrierDismissible = false,
    this.barrierColor,
    this.barrierLabel,
    this.maintainState = true,
    this.fullscreenDialog = false,
  });

  final WidgetBuilder builder;
  final PageTransitionType transitionType;
  final SlideDirection slideDirection;
  final Duration duration;
  final Curve curve;
  final bool opaque;
  final bool barrierDismissible;
  final Color? barrierColor;
  final String? barrierLabel;
  final bool maintainState;
  final bool fullscreenDialog;

  @override
  Widget buildPage(BuildContext context, Animation<double> animation, Animation<double> secondaryAnimation) {
    return builder(context);
  }

  @override
  Duration get transitionDuration => duration;

  @override
  Widget buildTransitions(
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    return PageTransitionBuilder.buildTransition(
      context,
      animation,
      secondaryAnimation,
      child,
      type: transitionType,
      direction: slideDirection,
      duration: duration,
      curve: curve,
    );
  }
}
