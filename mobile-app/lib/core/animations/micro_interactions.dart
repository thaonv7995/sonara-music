import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../design_system/app_design_system.dart';

/// 🎯 Micro-interactions cho Button Presses và Gestures
/// 
/// Advanced micro-interactions với:
/// - Haptic feedback integration
/// - Button press animations
/// - Gesture-based interactions
/// - Visual feedback cho user actions
/// - Smooth transitions và animations

class MicroInteractions {
  /// 📳 Haptic Feedback
  static void lightImpact() {
    HapticFeedback.lightImpact();
  }

  static void mediumImpact() {
    HapticFeedback.mediumImpact();
  }

  static void heavyImpact() {
    HapticFeedback.heavyImpact();
  }

  static void selectionClick() {
    HapticFeedback.selectionClick();
  }

  /// 🎨 Button Press Animation
  static Widget animatedButton({
    required Widget child,
    required VoidCallback onPressed,
    Duration duration = const Duration(milliseconds: 150),
    double scale = 0.95,
    bool enableHaptic = true,
  }) {
    return _AnimatedButton(
      onPressed: onPressed,
      duration: duration,
      scale: scale,
      enableHaptic: enableHaptic,
      child: child,
    );
  }

  /// 🎵 Track Tile Press Animation
  static Widget animatedTrackTile({
    required Widget child,
    required VoidCallback onPressed,
    Duration duration = const Duration(milliseconds: 200),
    double scale = 0.98,
    bool enableHaptic = true,
  }) {
    return _AnimatedTrackTile(
      onPressed: onPressed,
      duration: duration,
      scale: scale,
      enableHaptic: enableHaptic,
      child: child,
    );
  }

  /// 🎛️ Control Button Animation
  static Widget animatedControlButton({
    required Widget child,
    required VoidCallback onPressed,
    Duration duration = const Duration(milliseconds: 100),
    double scale = 0.9,
    bool enableHaptic = true,
  }) {
    return _AnimatedControlButton(
      onPressed: onPressed,
      duration: duration,
      scale: scale,
      enableHaptic: enableHaptic,
      child: child,
    );
  }

  /// 🎭 Swipe Gesture Handler
  static Widget swipeGesture({
    required Widget child,
    VoidCallback? onSwipeLeft,
    VoidCallback? onSwipeRight,
    VoidCallback? onSwipeUp,
    VoidCallback? onSwipeDown,
    double threshold = 50.0,
    bool enableHaptic = true,
  }) {
    return _SwipeGestureDetector(
      onSwipeLeft: onSwipeLeft,
      onSwipeRight: onSwipeRight,
      onSwipeUp: onSwipeUp,
      onSwipeDown: onSwipeDown,
      threshold: threshold,
      enableHaptic: enableHaptic,
      child: child,
    );
  }

  /// 🎨 Ripple Effect
  static Widget rippleEffect({
    required Widget child,
    required VoidCallback onTap,
    Color? rippleColor,
    double borderRadius = 8.0,
    bool enableHaptic = true,
  }) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: () {
          if (enableHaptic) {
            HapticFeedback.lightImpact();
          }
          onTap();
        },
        borderRadius: BorderRadius.circular(borderRadius),
        splashColor: rippleColor ?? AppColors.primary.withAlpha(51),
        highlightColor: rippleColor ?? AppColors.primary.withAlpha(25),
        child: child,
      ),
    );
  }

  /// 🎵 Long Press Handler
  static Widget longPressHandler({
    required Widget child,
    required VoidCallback onLongPress,
    Duration duration = const Duration(milliseconds: 500),
    bool enableHaptic = true,
  }) {
    return GestureDetector(
      onLongPress: () {
        if (enableHaptic) {
          HapticFeedback.mediumImpact();
        }
        onLongPress();
      },
      child: child,
    );
  }

  /// 🎨 Pulse Animation
  static Widget pulseAnimation({
    required Widget child,
    Duration duration = const Duration(milliseconds: 1000),
    double minScale = 0.95,
    double maxScale = 1.05,
    bool repeat = true,
  }) {
    return _PulseAnimation(
      duration: duration,
      minScale: minScale,
      maxScale: maxScale,
      repeat: repeat,
      child: child,
    );
  }

  /// 🎭 Shake Animation
  static Widget shakeAnimation({
    required Widget child,
    Duration duration = const Duration(milliseconds: 500),
    double intensity = 10.0,
    int shakeCount = 3,
  }) {
    return _ShakeAnimation(
      duration: duration,
      intensity: intensity,
      shakeCount: shakeCount,
      child: child,
    );
  }

  /// 🎨 Bounce Animation
  static Widget bounceAnimation({
    required Widget child,
    Duration duration = const Duration(milliseconds: 600),
    double intensity = 0.2,
  }) {
    return _BounceAnimation(
      duration: duration,
      intensity: intensity,
      child: child,
    );
  }
}

/// 🎯 Animated Button Widget
class _AnimatedButton extends StatefulWidget {
  const _AnimatedButton({
    required this.child,
    required this.onPressed,
    required this.duration,
    required this.scale,
    required this.enableHaptic,
  });

  final Widget child;
  final VoidCallback onPressed;
  final Duration duration;
  final double scale;
  final bool enableHaptic;

  @override
  State<_AnimatedButton> createState() => _AnimatedButtonState();
}

class _AnimatedButtonState extends State<_AnimatedButton>
    with SingleTickerProviderStateMixin {
  late AnimationController _controller;
  late Animation<double> _scaleAnimation;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      duration: widget.duration,
      vsync: this,
    );
    _scaleAnimation = Tween<double>(
      begin: 1.0,
      end: widget.scale,
    ).animate(CurvedAnimation(
      parent: _controller,
      curve: Curves.easeInOut,
    ));
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTapDown: (_) {
        if (widget.enableHaptic) {
          MicroInteractions.lightImpact();
        }
        _controller.forward();
      },
      onTapUp: (_) {
        _controller.reverse();
        widget.onPressed();
      },
      onTapCancel: () {
        _controller.reverse();
      },
      child: AnimatedBuilder(
        animation: _scaleAnimation,
        builder: (context, child) {
          return Transform.scale(
            scale: _scaleAnimation.value,
            child: widget.child,
          );
        },
      ),
    );
  }
}

/// 🎵 Animated Track Tile Widget
class _AnimatedTrackTile extends StatefulWidget {
  const _AnimatedTrackTile({
    required this.child,
    required this.onPressed,
    required this.duration,
    required this.scale,
    required this.enableHaptic,
  });

  final Widget child;
  final VoidCallback onPressed;
  final Duration duration;
  final double scale;
  final bool enableHaptic;

  @override
  State<_AnimatedTrackTile> createState() => _AnimatedTrackTileState();
}

class _AnimatedTrackTileState extends State<_AnimatedTrackTile>
    with SingleTickerProviderStateMixin {
  late AnimationController _controller;
  late Animation<double> _scaleAnimation;
  late Animation<double> _opacityAnimation;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      duration: widget.duration,
      vsync: this,
    );
    _scaleAnimation = Tween<double>(
      begin: 1.0,
      end: widget.scale,
    ).animate(CurvedAnimation(
      parent: _controller,
      curve: Curves.easeInOut,
    ));
    _opacityAnimation = Tween<double>(
      begin: 1.0,
      end: 0.8,
    ).animate(CurvedAnimation(
      parent: _controller,
      curve: Curves.easeInOut,
    ));
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTapDown: (_) {
        if (widget.enableHaptic) {
          MicroInteractions.mediumImpact();
        }
        _controller.forward();
      },
      onTapUp: (_) {
        _controller.reverse();
        widget.onPressed();
      },
      onTapCancel: () {
        _controller.reverse();
      },
      child: AnimatedBuilder(
        animation: _controller,
        builder: (context, child) {
          return Transform.scale(
            scale: _scaleAnimation.value,
            child: Opacity(
              opacity: _opacityAnimation.value,
              child: widget.child,
            ),
          );
        },
      ),
    );
  }
}

/// 🎛️ Animated Control Button Widget
class _AnimatedControlButton extends StatefulWidget {
  const _AnimatedControlButton({
    required this.child,
    required this.onPressed,
    required this.duration,
    required this.scale,
    required this.enableHaptic,
  });

  final Widget child;
  final VoidCallback onPressed;
  final Duration duration;
  final double scale;
  final bool enableHaptic;

  @override
  State<_AnimatedControlButton> createState() => _AnimatedControlButtonState();
}

class _AnimatedControlButtonState extends State<_AnimatedControlButton>
    with SingleTickerProviderStateMixin {
  late AnimationController _controller;
  late Animation<double> _scaleAnimation;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      duration: widget.duration,
      vsync: this,
    );
    _scaleAnimation = Tween<double>(
      begin: 1.0,
      end: widget.scale,
    ).animate(CurvedAnimation(
      parent: _controller,
      curve: Curves.easeInOut,
    ));
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTapDown: (_) {
        if (widget.enableHaptic) {
          MicroInteractions.selectionClick();
        }
        _controller.forward();
      },
      onTapUp: (_) {
        _controller.reverse();
        widget.onPressed();
      },
      onTapCancel: () {
        _controller.reverse();
      },
      child: AnimatedBuilder(
        animation: _scaleAnimation,
        builder: (context, child) {
          return Transform.scale(
            scale: _scaleAnimation.value,
            child: widget.child,
          );
        },
      ),
    );
  }
}

/// 🎭 Swipe Gesture Detector Widget
class _SwipeGestureDetector extends StatelessWidget {
  const _SwipeGestureDetector({
    required this.child,
    this.onSwipeLeft,
    this.onSwipeRight,
    this.onSwipeUp,
    this.onSwipeDown,
    required this.threshold,
    required this.enableHaptic,
  });

  final Widget child;
  final VoidCallback? onSwipeLeft;
  final VoidCallback? onSwipeRight;
  final VoidCallback? onSwipeUp;
  final VoidCallback? onSwipeDown;
  final double threshold;
  final bool enableHaptic;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onPanEnd: (details) {
        final velocity = details.velocity.pixelsPerSecond;
        
        if (velocity.dx.abs() > velocity.dy.abs()) {
          // Horizontal swipe
          if (velocity.dx > threshold && onSwipeRight != null) {
            if (enableHaptic) {
              MicroInteractions.lightImpact();
            }
            onSwipeRight!();
          } else if (velocity.dx < -threshold && onSwipeLeft != null) {
            if (enableHaptic) {
              MicroInteractions.lightImpact();
            }
            onSwipeLeft!();
          }
        } else {
          // Vertical swipe
          if (velocity.dy > threshold && onSwipeDown != null) {
            if (enableHaptic) {
              MicroInteractions.lightImpact();
            }
            onSwipeDown!();
          } else if (velocity.dy < -threshold && onSwipeUp != null) {
            if (enableHaptic) {
              MicroInteractions.lightImpact();
            }
            onSwipeUp!();
          }
        }
      },
      child: child,
    );
  }
}

/// 🎨 Pulse Animation Widget
class _PulseAnimation extends StatefulWidget {
  const _PulseAnimation({
    required this.child,
    required this.duration,
    required this.minScale,
    required this.maxScale,
    required this.repeat,
  });

  final Widget child;
  final Duration duration;
  final double minScale;
  final double maxScale;
  final bool repeat;

  @override
  State<_PulseAnimation> createState() => _PulseAnimationState();
}

class _PulseAnimationState extends State<_PulseAnimation>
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
    _animation = Tween<double>(
      begin: widget.minScale,
      end: widget.maxScale,
    ).animate(CurvedAnimation(
      parent: _controller,
      curve: Curves.easeInOut,
    ));
    
    if (widget.repeat) {
      _controller.repeat(reverse: true);
    } else {
      _controller.forward();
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
        return Transform.scale(
          scale: _animation.value,
          child: widget.child,
        );
      },
    );
  }
}

/// 🎭 Shake Animation Widget
class _ShakeAnimation extends StatefulWidget {
  const _ShakeAnimation({
    required this.child,
    required this.duration,
    required this.intensity,
    required this.shakeCount,
  });

  final Widget child;
  final Duration duration;
  final double intensity;
  final int shakeCount;

  @override
  State<_ShakeAnimation> createState() => _ShakeAnimationState();
}

class _ShakeAnimationState extends State<_ShakeAnimation>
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
    _animation = Tween<double>(
      begin: -widget.intensity,
      end: widget.intensity,
    ).animate(CurvedAnimation(
      parent: _controller,
      curve: Curves.elasticIn,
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
        return Transform.translate(
          offset: Offset(_animation.value, 0),
          child: widget.child,
        );
      },
    );
  }
}

/// 🎨 Bounce Animation Widget
class _BounceAnimation extends StatefulWidget {
  const _BounceAnimation({
    required this.child,
    required this.duration,
    required this.intensity,
  });

  final Widget child;
  final Duration duration;
  final double intensity;

  @override
  State<_BounceAnimation> createState() => _BounceAnimationState();
}

class _BounceAnimationState extends State<_BounceAnimation>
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
    _animation = Tween<double>(
      begin: 1.0,
      end: 1.0 + widget.intensity,
    ).animate(CurvedAnimation(
      parent: _controller,
      curve: Curves.elasticOut,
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
        return Transform.scale(
          scale: _animation.value,
          child: widget.child,
        );
      },
    );
  }
}
