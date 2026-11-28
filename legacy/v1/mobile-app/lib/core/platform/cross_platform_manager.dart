import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter/cupertino.dart';
import 'dart:io';

/// 🌐 Cross-Platform Consistency Utilities
/// 
/// Cross-platform consistency với:
/// - Platform-specific UI adaptations
/// - Consistent behavior across platforms
/// - Platform-specific theming
/// - Platform-specific navigation
/// - Platform-specific gestures
/// - Platform-specific animations

class CrossPlatformManager {
  /// 📱 Platform Detection
  static bool get isIOS => Platform.isIOS;
  static bool get isAndroid => Platform.isAndroid;
  static bool get isWeb => Platform.isWindows || Platform.isMacOS || Platform.isLinux;
  
  /// 🎨 Platform-Specific Colors
  static Color getPlatformColor(BuildContext context) {
    if (isIOS) {
      return CupertinoColors.systemBlue;
    } else if (isAndroid) {
      return Theme.of(context).primaryColor;
    } else {
      return Colors.blue;
    }
  }
  
  /// 🎯 Platform-Specific Spacing
  static double getPlatformSpacing(BuildContext context) {
    if (isIOS) {
      return 16.0;
    } else if (isAndroid) {
      return 16.0;
    } else {
      return 16.0;
    }
  }
  
  /// 🎨 Platform-Specific Theme
  static ThemeData getPlatformTheme(BuildContext context) {
    if (isIOS) {
      return Theme.of(context).copyWith(
        platform: TargetPlatform.iOS,
      );
    } else if (isAndroid) {
      return Theme.of(context).copyWith(
        platform: TargetPlatform.android,
      );
    } else {
      return Theme.of(context).copyWith(
        platform: TargetPlatform.fuchsia,
      );
    }
  }
  
  /// 🎯 Platform-Specific Navigation
  static void platformNavigate(BuildContext context, Widget page) {
    if (isIOS) {
      Navigator.push(
        context,
        CupertinoPageRoute(builder: (_) => page),
      );
    } else {
      Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => page),
      );
    }
  }
  
  /// 🎨 Platform-Specific App Bar
  static PreferredSizeWidget getPlatformAppBar({
    required String title,
    List<Widget>? actions,
    Widget? leading,
    bool automaticallyImplyLeading = true,
  }) {
    if (isIOS) {
      return CupertinoNavigationBar(
        middle: Text(title),
        trailing: actions != null ? Row(
          mainAxisSize: MainAxisSize.min,
          children: actions,
        ) : null,
        leading: leading,
        automaticallyImplyLeading: automaticallyImplyLeading,
      );
    } else {
      return AppBar(
        title: Text(title),
        actions: actions,
        leading: leading,
        automaticallyImplyLeading: automaticallyImplyLeading,
      );
    }
  }
  
  /// 🎯 Platform-Specific Button
  static Widget getPlatformButton({
    required String text,
    required VoidCallback? onPressed,
    Color? color,
    Color? textColor,
    EdgeInsetsGeometry? padding,
  }) {
    if (isIOS) {
      return CupertinoButton(
        onPressed: onPressed,
        color: color,
        padding: padding,
        child: Text(
          text,
          style: TextStyle(color: textColor),
        ),
      );
    } else {
      return ElevatedButton(
        onPressed: onPressed,
        style: ElevatedButton.styleFrom(
          backgroundColor: color,
          foregroundColor: textColor,
          padding: padding,
        ),
        child: Text(text),
      );
    }
  }
  
  /// 🎨 Platform-Specific Switch
  static Widget getPlatformSwitch({
    required bool value,
    required ValueChanged<bool> onChanged,
    Color? activeColor,
  }) {
    if (isIOS) {
      return CupertinoSwitch(
        value: value,
        onChanged: onChanged,
        activeColor: activeColor,
      );
    } else {
      return Switch(
        value: value,
        onChanged: onChanged,
        activeColor: activeColor,
      );
    }
  }
  
  /// 🎯 Platform-Specific Slider
  static Widget getPlatformSlider({
    required double value,
    required ValueChanged<double> onChanged,
    double min = 0.0,
    double max = 1.0,
    Color? activeColor,
  }) {
    if (isIOS) {
      return CupertinoSlider(
        value: value,
        onChanged: onChanged,
        min: min,
        max: max,
        activeColor: activeColor,
      );
    } else {
      return Slider(
        value: value,
        onChanged: onChanged,
        min: min,
        max: max,
        activeColor: activeColor,
      );
    }
  }
  
  /// 🎨 Platform-Specific Text Field
  static Widget getPlatformTextField({
    required TextEditingController controller,
    String? placeholder,
    String? label,
    TextInputType? keyboardType,
    ValueChanged<String>? onChanged,
    ValueChanged<String>? onSubmitted,
  }) {
    if (isIOS) {
      return CupertinoTextField(
        controller: controller,
        placeholder: placeholder,
        keyboardType: keyboardType,
        onChanged: onChanged,
        onSubmitted: onSubmitted,
      );
    } else {
      return TextField(
        controller: controller,
        decoration: InputDecoration(
          labelText: label,
          hintText: placeholder,
        ),
        keyboardType: keyboardType,
        onChanged: onChanged,
        onSubmitted: onSubmitted,
      );
    }
  }
  
  /// 🎯 Platform-Specific Alert Dialog
  static void showPlatformAlert({
    required BuildContext context,
    required String title,
    required String content,
    String? confirmText,
    String? cancelText,
    VoidCallback? onConfirm,
    VoidCallback? onCancel,
  }) {
    if (isIOS) {
      showCupertinoDialog(
        context: context,
        builder: (context) => CupertinoAlertDialog(
          title: Text(title),
          content: Text(content),
          actions: [
            if (cancelText != null)
              CupertinoDialogAction(
                child: Text(cancelText),
                onPressed: () {
                  Navigator.pop(context);
                  onCancel?.call();
                },
              ),
            CupertinoDialogAction(
              child: Text(confirmText ?? 'OK'),
              onPressed: () {
                Navigator.pop(context);
                onConfirm?.call();
              },
            ),
          ],
        ),
      );
    } else {
      showDialog(
        context: context,
        builder: (context) => AlertDialog(
          title: Text(title),
          content: Text(content),
          actions: [
            if (cancelText != null)
              TextButton(
                child: Text(cancelText),
                onPressed: () {
                  Navigator.pop(context);
                  onCancel?.call();
                },
              ),
            TextButton(
              child: Text(confirmText ?? 'OK'),
              onPressed: () {
                Navigator.pop(context);
                onConfirm?.call();
              },
            ),
          ],
        ),
      );
    }
  }
  
  /// 🎨 Platform-Specific Bottom Sheet
  static void showPlatformBottomSheet({
    required BuildContext context,
    required Widget child,
    bool isScrollControlled = false,
  }) {
    if (isIOS) {
      showCupertinoModalPopup(
        context: context,
        builder: (context) => child,
      );
    } else {
      showModalBottomSheet(
        context: context,
        isScrollControlled: isScrollControlled,
        builder: (context) => child,
      );
    }
  }
  
  /// 🎯 Platform-Specific Haptic Feedback
  static void platformHapticFeedback() {
    if (isIOS) {
      HapticFeedback.lightImpact();
    } else if (isAndroid) {
      HapticFeedback.vibrate();
    }
  }
  
  /// 🎨 Platform-Specific Status Bar
  static void setPlatformStatusBar({
    required BuildContext context,
    Color? backgroundColor,
    Brightness? brightness,
  }) {
    if (isIOS) {
      SystemChrome.setSystemUIOverlayStyle(
        SystemUiOverlayStyle(
          statusBarColor: backgroundColor,
          statusBarBrightness: brightness,
        ),
      );
    } else {
      SystemChrome.setSystemUIOverlayStyle(
        SystemUiOverlayStyle(
          statusBarColor: backgroundColor,
          statusBarIconBrightness: brightness,
        ),
      );
    }
  }
  
  /// 🎯 Platform-Specific Gestures
  static Widget getPlatformGestureDetector({
    required Widget child,
    VoidCallback? onTap,
    VoidCallback? onLongPress,
    VoidCallback? onDoubleTap,
  }) {
    if (isIOS) {
      return GestureDetector(
        onTap: onTap,
        onLongPress: onLongPress,
        onDoubleTap: onDoubleTap,
        child: child,
      );
    } else {
      return GestureDetector(
        onTap: onTap,
        onLongPress: onLongPress,
        onDoubleTap: onDoubleTap,
        child: child,
      );
    }
  }
  
  /// 🎨 Platform-Specific Animations
  static Duration getPlatformAnimationDuration() {
    if (isIOS) {
      return const Duration(milliseconds: 300);
    } else if (isAndroid) {
      return const Duration(milliseconds: 300);
    } else {
      return const Duration(milliseconds: 300);
    }
  }
  
  /// 🎯 Platform-Specific Curves
  static Curve getPlatformAnimationCurve() {
    if (isIOS) {
      return Curves.easeInOut;
    } else if (isAndroid) {
      return Curves.easeInOut;
    } else {
      return Curves.easeInOut;
    }
  }
}

/// 🌐 Cross-Platform Widget
class CrossPlatformWidget extends StatelessWidget {
  const CrossPlatformWidget({
    super.key,
    required this.iosChild,
    required this.androidChild,
    this.webChild,
  });

  final Widget iosChild;
  final Widget androidChild;
  final Widget? webChild;

  @override
  Widget build(BuildContext context) {
    if (CrossPlatformManager.isIOS) {
      return iosChild;
    } else if (CrossPlatformManager.isAndroid) {
      return androidChild;
    } else {
      return webChild ?? androidChild;
    }
  }
}

/// 🌐 Cross-Platform Container
class CrossPlatformContainer extends StatelessWidget {
  const CrossPlatformContainer({
    super.key,
    required this.child,
    this.padding,
    this.margin,
    this.decoration,
    this.width,
    this.height,
  });

  final Widget child;
  final EdgeInsetsGeometry? padding;
  final EdgeInsetsGeometry? margin;
  final Decoration? decoration;
  final double? width;
  final double? height;

  @override
  Widget build(BuildContext context) {
    if (CrossPlatformManager.isIOS) {
      return Container(
        padding: padding ?? const EdgeInsets.all(16),
        margin: margin,
        decoration: decoration,
        width: width,
        height: height,
        child: child,
      );
    } else if (CrossPlatformManager.isAndroid) {
      return Container(
        padding: padding ?? const EdgeInsets.all(16),
        margin: margin,
        decoration: decoration,
        width: width,
        height: height,
        child: child,
      );
    } else {
      return Container(
        padding: padding ?? const EdgeInsets.all(16),
        margin: margin,
        decoration: decoration,
        width: width,
        height: height,
        child: child,
      );
    }
  }
}

/// 🌐 Cross-Platform Button
class CrossPlatformButton extends StatelessWidget {
  const CrossPlatformButton({
    super.key,
    required this.text,
    required this.onPressed,
    this.color,
    this.textColor,
    this.padding,
  });

  final String text;
  final VoidCallback? onPressed;
  final Color? color;
  final Color? textColor;
  final EdgeInsetsGeometry? padding;

  @override
  Widget build(BuildContext context) {
    return CrossPlatformManager.getPlatformButton(
      text: text,
      onPressed: onPressed,
      color: color,
      textColor: textColor,
      padding: padding,
    );
  }
}

/// 🌐 Cross-Platform Switch
class CrossPlatformSwitch extends StatelessWidget {
  const CrossPlatformSwitch({
    super.key,
    required this.value,
    required this.onChanged,
    this.activeColor,
  });

  final bool value;
  final ValueChanged<bool> onChanged;
  final Color? activeColor;

  @override
  Widget build(BuildContext context) {
    return CrossPlatformManager.getPlatformSwitch(
      value: value,
      onChanged: onChanged,
      activeColor: activeColor,
    );
  }
}

/// 🌐 Cross-Platform Slider
class CrossPlatformSlider extends StatelessWidget {
  const CrossPlatformSlider({
    super.key,
    required this.value,
    required this.onChanged,
    this.min = 0.0,
    this.max = 1.0,
    this.activeColor,
  });

  final double value;
  final ValueChanged<double> onChanged;
  final double min;
  final double max;
  final Color? activeColor;

  @override
  Widget build(BuildContext context) {
    return CrossPlatformManager.getPlatformSlider(
      value: value,
      onChanged: onChanged,
      min: min,
      max: max,
      activeColor: activeColor,
    );
  }
}

/// 🌐 Cross-Platform Text Field
class CrossPlatformTextField extends StatelessWidget {
  const CrossPlatformTextField({
    super.key,
    required this.controller,
    this.placeholder,
    this.label,
    this.keyboardType,
    this.onChanged,
    this.onSubmitted,
  });

  final TextEditingController controller;
  final String? placeholder;
  final String? label;
  final TextInputType? keyboardType;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;

  @override
  Widget build(BuildContext context) {
    return CrossPlatformManager.getPlatformTextField(
      controller: controller,
      placeholder: placeholder,
      label: label,
      keyboardType: keyboardType,
      onChanged: onChanged,
      onSubmitted: onSubmitted,
    );
  }
}

/// 🌐 Cross-Platform Alert Dialog
class CrossPlatformAlertDialog extends StatelessWidget {
  const CrossPlatformAlertDialog({
    super.key,
    required this.title,
    required this.content,
    this.confirmText,
    this.cancelText,
    this.onConfirm,
    this.onCancel,
  });

  final String title;
  final String content;
  final String? confirmText;
  final String? cancelText;
  final VoidCallback? onConfirm;
  final VoidCallback? onCancel;

  @override
  Widget build(BuildContext context) {
    CrossPlatformManager.showPlatformAlert(
      context: context,
      title: title,
      content: content,
      confirmText: confirmText,
      cancelText: cancelText,
      onConfirm: onConfirm,
      onCancel: onCancel,
    );
    return const SizedBox.shrink();
  }
}

/// 🌐 Cross-Platform Bottom Sheet
class CrossPlatformBottomSheet extends StatelessWidget {
  const CrossPlatformBottomSheet({
    super.key,
    required this.child,
    this.isScrollControlled = false,
  });

  final Widget child;
  final bool isScrollControlled;

  @override
  Widget build(BuildContext context) {
    CrossPlatformManager.showPlatformBottomSheet(
      context: context,
      child: child,
      isScrollControlled: isScrollControlled,
    );
    return const SizedBox.shrink();
  }
}
