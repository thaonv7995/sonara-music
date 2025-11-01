import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';

/// ♿ Accessibility Features
/// 
/// Comprehensive accessibility support với:
/// - Screen reader support
/// - High contrast mode
/// - Large text support
/// - Voice over support
/// - Keyboard navigation
/// - Focus management
/// - Semantic labels
/// - Accessibility hints

class AccessibilityManager {
  /// 🔊 Screen Reader Support
  static void announceToScreenReader(String message) {
    SemanticsService.announce(message, TextDirection.ltr);
  }
  
  /// 🎯 Focus Management
  static void requestFocus(FocusNode focusNode) {
    focusNode.requestFocus();
  }
  
  static void unfocusAll() {
    FocusManager.instance.primaryFocus?.unfocus();
  }
  
  /// 📱 High Contrast Mode
  static bool isHighContrastMode(BuildContext context) {
    return MediaQuery.of(context).highContrast;
  }
  
  /// 🔍 Large Text Support
  static bool isLargeText(BuildContext context) {
    final textScaleFactor = MediaQuery.of(context).textScaleFactor;
    return textScaleFactor > 1.3;
  }
  
  /// 🎨 Accessibility Colors
  static Color getAccessibleColor(BuildContext context, Color baseColor) {
    if (isHighContrastMode(context)) {
      return baseColor.withAlpha(255);
    }
    return baseColor;
  }
  
  /// 📏 Accessibility Spacing
  static double getAccessibleSpacing(BuildContext context, double baseSpacing) {
    if (isLargeText(context)) {
      return baseSpacing * 1.2;
    }
    return baseSpacing;
  }
  
  /// 🎯 Accessibility Size
  static double getAccessibleSize(BuildContext context, double baseSize) {
    if (isLargeText(context)) {
      return baseSize * 1.2;
    }
    return baseSize;
  }
}

/// ♿ Accessible Button Widget
class AccessibleButton extends StatelessWidget {
  const AccessibleButton({
    super.key,
    required this.onPressed,
    required this.child,
    this.semanticLabel,
    this.semanticHint,
    this.tooltip,
    this.focusNode,
    this.autofocus = false,
  });

  final VoidCallback? onPressed;
  final Widget child;
  final String? semanticLabel;
  final String? semanticHint;
  final String? tooltip;
  final FocusNode? focusNode;
  final bool autofocus;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: semanticLabel,
      hint: semanticHint,
      button: true,
      enabled: onPressed != null,
      focusable: true,
      child: Focus(
        focusNode: focusNode,
        autofocus: autofocus,
        child: Tooltip(
          message: tooltip ?? semanticLabel ?? '',
          child: InkWell(
            onTap: onPressed,
            child: child,
          ),
        ),
      ),
    );
  }
}

/// ♿ Accessible Text Widget
class AccessibleText extends StatelessWidget {
  const AccessibleText(
    this.text, {
    super.key,
    this.style,
    this.semanticLabel,
    this.semanticHint,
    this.textAlign,
    this.maxLines,
    this.overflow,
  });

  final String text;
  final TextStyle? style;
  final String? semanticLabel;
  final String? semanticHint;
  final TextAlign? textAlign;
  final int? maxLines;
  final TextOverflow? overflow;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: semanticLabel ?? text,
      hint: semanticHint,
      child: Text(
        text,
        style: style,
        textAlign: textAlign,
        maxLines: maxLines,
        overflow: overflow,
      ),
    );
  }
}

/// ♿ Accessible Image Widget
class AccessibleImage extends StatelessWidget {
  const AccessibleImage({
    super.key,
    required this.image,
    this.semanticLabel,
    this.semanticHint,
    this.width,
    this.height,
    this.fit = BoxFit.cover,
  });

  final ImageProvider image;
  final String? semanticLabel;
  final String? semanticHint;
  final double? width;
  final double? height;
  final BoxFit fit;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: semanticLabel,
      hint: semanticHint,
      image: true,
      child: Image(
        image: image,
        width: width,
        height: height,
        fit: fit,
      ),
    );
  }
}

/// ♿ Accessible List Tile Widget
class AccessibleListTile extends StatelessWidget {
  const AccessibleListTile({
    super.key,
    required this.title,
    this.subtitle,
    this.leading,
    this.trailing,
    this.onTap,
    this.semanticLabel,
    this.semanticHint,
    this.focusNode,
    this.autofocus = false,
  });

  final Widget title;
  final Widget? subtitle;
  final Widget? leading;
  final Widget? trailing;
  final VoidCallback? onTap;
  final String? semanticLabel;
  final String? semanticHint;
  final FocusNode? focusNode;
  final bool autofocus;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: semanticLabel,
      hint: semanticHint,
      button: onTap != null,
      enabled: onTap != null,
      focusable: true,
      child: Focus(
        focusNode: focusNode,
        autofocus: autofocus,
        child: ListTile(
          title: title,
          subtitle: subtitle,
          leading: leading,
          trailing: trailing,
          onTap: onTap,
        ),
      ),
    );
  }
}

/// ♿ Accessible Slider Widget
class AccessibleSlider extends StatefulWidget {
  const AccessibleSlider({
    super.key,
    required this.value,
    required this.onChanged,
    this.min = 0.0,
    this.max = 1.0,
    this.divisions,
    this.semanticLabel,
    this.semanticHint,
    this.focusNode,
    this.autofocus = false,
  });

  final double value;
  final ValueChanged<double> onChanged;
  final double min;
  final double max;
  final int? divisions;
  final String? semanticLabel;
  final String? semanticHint;
  final FocusNode? focusNode;
  final bool autofocus;

  @override
  State<AccessibleSlider> createState() => _AccessibleSliderState();
}

class _AccessibleSliderState extends State<AccessibleSlider> {
  late FocusNode _focusNode;

  @override
  void initState() {
    super.initState();
    _focusNode = widget.focusNode ?? FocusNode();
  }

  @override
  void dispose() {
    if (widget.focusNode == null) {
      _focusNode.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: widget.semanticLabel,
      hint: widget.semanticHint,
      slider: true,
      focusable: true,
      child: Focus(
        focusNode: _focusNode,
        autofocus: widget.autofocus,
        child: Slider(
          value: widget.value,
          onChanged: widget.onChanged,
          min: widget.min,
          max: widget.max,
          divisions: widget.divisions,
        ),
      ),
    );
  }
}

/// ♿ Accessible Switch Widget
class AccessibleSwitch extends StatefulWidget {
  const AccessibleSwitch({
    super.key,
    required this.value,
    required this.onChanged,
    this.semanticLabel,
    this.semanticHint,
    this.focusNode,
    this.autofocus = false,
  });

  final bool value;
  final ValueChanged<bool> onChanged;
  final String? semanticLabel;
  final String? semanticHint;
  final FocusNode? focusNode;
  final bool autofocus;

  @override
  State<AccessibleSwitch> createState() => _AccessibleSwitchState();
}

class _AccessibleSwitchState extends State<AccessibleSwitch> {
  late FocusNode _focusNode;

  @override
  void initState() {
    super.initState();
    _focusNode = widget.focusNode ?? FocusNode();
  }

  @override
  void dispose() {
    if (widget.focusNode == null) {
      _focusNode.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: widget.semanticLabel,
      hint: widget.semanticHint,
      button: true,
      focusable: true,
      child: Focus(
        focusNode: _focusNode,
        autofocus: widget.autofocus,
        child: Switch(
          value: widget.value,
          onChanged: widget.onChanged,
        ),
      ),
    );
  }
}

/// ♿ Accessible Text Field Widget
class AccessibleTextField extends StatefulWidget {
  const AccessibleTextField({
    super.key,
    required this.controller,
    this.semanticLabel,
    this.semanticHint,
    this.focusNode,
    this.autofocus = false,
    this.decoration,
    this.keyboardType,
    this.textInputAction,
    this.onChanged,
    this.onSubmitted,
  });

  final TextEditingController controller;
  final String? semanticLabel;
  final String? semanticHint;
  final FocusNode? focusNode;
  final bool autofocus;
  final InputDecoration? decoration;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;

  @override
  State<AccessibleTextField> createState() => _AccessibleTextFieldState();
}

class _AccessibleTextFieldState extends State<AccessibleTextField> {
  late FocusNode _focusNode;

  @override
  void initState() {
    super.initState();
    _focusNode = widget.focusNode ?? FocusNode();
  }

  @override
  void dispose() {
    if (widget.focusNode == null) {
      _focusNode.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: widget.semanticLabel,
      hint: widget.semanticHint,
      textField: true,
      focusable: true,
      child: Focus(
        focusNode: _focusNode,
        autofocus: widget.autofocus,
        child: TextField(
          controller: widget.controller,
          decoration: widget.decoration,
          keyboardType: widget.keyboardType,
          textInputAction: widget.textInputAction,
          onChanged: widget.onChanged,
          onSubmitted: widget.onSubmitted,
        ),
      ),
    );
  }
}

/// ♿ Accessible Card Widget
class AccessibleCard extends StatelessWidget {
  const AccessibleCard({
    super.key,
    required this.child,
    this.semanticLabel,
    this.semanticHint,
    this.onTap,
    this.focusNode,
    this.autofocus = false,
    this.elevation,
    this.margin,
    this.padding,
  });

  final Widget child;
  final String? semanticLabel;
  final String? semanticHint;
  final VoidCallback? onTap;
  final FocusNode? focusNode;
  final bool autofocus;
  final double? elevation;
  final EdgeInsetsGeometry? margin;
  final EdgeInsetsGeometry? padding;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: semanticLabel,
      hint: semanticHint,
      button: onTap != null,
      enabled: onTap != null,
      focusable: true,
      child: Focus(
        focusNode: focusNode,
        autofocus: autofocus,
        child: Card(
          elevation: elevation,
          margin: margin,
          child: InkWell(
            onTap: onTap,
            child: Padding(
              padding: padding ?? const EdgeInsets.all(16),
              child: child,
            ),
          ),
        ),
      ),
    );
  }
}

/// ♿ Accessible Icon Button Widget
class AccessibleIconButton extends StatelessWidget {
  const AccessibleIconButton({
    super.key,
    required this.icon,
    required this.onPressed,
    this.semanticLabel,
    this.semanticHint,
    this.tooltip,
    this.focusNode,
    this.autofocus = false,
    this.size,
  });

  final Widget icon;
  final VoidCallback? onPressed;
  final String? semanticLabel;
  final String? semanticHint;
  final String? tooltip;
  final FocusNode? focusNode;
  final bool autofocus;
  final double? size;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: semanticLabel,
      hint: semanticHint,
      button: true,
      enabled: onPressed != null,
      focusable: true,
      child: Focus(
        focusNode: focusNode,
        autofocus: autofocus,
        child: Tooltip(
          message: tooltip ?? semanticLabel ?? '',
          child: IconButton(
            icon: icon,
            onPressed: onPressed,
            iconSize: size,
          ),
        ),
      ),
    );
  }
}

/// ♿ Accessible Progress Indicator Widget
class AccessibleProgressIndicator extends StatelessWidget {
  const AccessibleProgressIndicator({
    super.key,
    required this.value,
    this.semanticLabel,
    this.semanticHint,
    this.backgroundColor,
    this.valueColor,
  });

  final double value;
  final String? semanticLabel;
  final String? semanticHint;
  final Color? backgroundColor;
  final Color? valueColor;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: semanticLabel ?? 'Progress: ${(value * 100).round()}%',
      hint: semanticHint,
      slider: true,
      child: LinearProgressIndicator(
        value: value,
        backgroundColor: backgroundColor,
        valueColor: AlwaysStoppedAnimation<Color>(
          valueColor ?? Theme.of(context).primaryColor,
        ),
      ),
    );
  }
}

/// ♿ Accessible Container Widget
class AccessibleContainer extends StatelessWidget {
  const AccessibleContainer({
    super.key,
    required this.child,
    this.semanticLabel,
    this.semanticHint,
    this.onTap,
    this.focusNode,
    this.autofocus = false,
    this.width,
    this.height,
    this.padding,
    this.margin,
    this.decoration,
  });

  final Widget child;
  final String? semanticLabel;
  final String? semanticHint;
  final VoidCallback? onTap;
  final FocusNode? focusNode;
  final bool autofocus;
  final double? width;
  final double? height;
  final EdgeInsetsGeometry? padding;
  final EdgeInsetsGeometry? margin;
  final Decoration? decoration;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: semanticLabel,
      hint: semanticHint,
      button: onTap != null,
      enabled: onTap != null,
      focusable: true,
      child: Focus(
        focusNode: focusNode,
        autofocus: autofocus,
        child: Container(
          width: width,
          height: height,
          padding: padding,
          margin: margin,
          decoration: decoration,
          child: InkWell(
            onTap: onTap,
            child: child,
          ),
        ),
      ),
    );
  }
}
