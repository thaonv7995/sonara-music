import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import '../../../core/design_system/app_design_system.dart';

/// 🎨 Simple Design System Components
/// 
/// Basic reusable UI components built with the design system

/// 🔘 Simple Button Component
class AppButton extends StatelessWidget {
  final String text;
  final VoidCallback? onPressed;
  final AppButtonVariant variant;
  final AppButtonSize size;
  final bool isLoading;
  final IconData? icon;
  final bool fullWidth;
  
  const AppButton({
    super.key,
    required this.text,
    this.onPressed,
    this.variant = AppButtonVariant.primary,
    this.size = AppButtonSize.medium,
    this.isLoading = false,
    this.icon,
    this.fullWidth = false,
  });
  
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    
    Widget button = _buildButton(context, colorScheme);
    
    if (fullWidth) {
      button = SizedBox(
        width: double.infinity,
        child: button,
      );
    }
    
    return button.animate().fadeIn(duration: const Duration(milliseconds: 150));
  }
  
  Widget _buildButton(BuildContext context, ColorScheme colorScheme) {
    switch (variant) {
      case AppButtonVariant.primary:
        return _buildPrimaryButton(context, colorScheme);
      case AppButtonVariant.secondary:
        return _buildSecondaryButton(context, colorScheme);
      case AppButtonVariant.outline:
        return _buildOutlineButton(context, colorScheme);
      case AppButtonVariant.ghost:
        return _buildGhostButton(context, colorScheme);
    }
  }
  
  Widget _buildPrimaryButton(BuildContext context, ColorScheme colorScheme) {
    return ElevatedButton(
      onPressed: isLoading ? null : onPressed,
      style: ElevatedButton.styleFrom(
        backgroundColor: AppColors.primary,
        foregroundColor: AppColors.surface,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.button),
        ),
        padding: _getPadding(),
        minimumSize: _getMinimumSize(),
      ),
      child: _buildButtonContent(context),
    );
  }
  
  Widget _buildSecondaryButton(BuildContext context, ColorScheme colorScheme) {
    return ElevatedButton(
      onPressed: isLoading ? null : onPressed,
      style: ElevatedButton.styleFrom(
        backgroundColor: AppColors.secondary,
        foregroundColor: AppColors.surface,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.button),
        ),
        padding: _getPadding(),
        minimumSize: _getMinimumSize(),
      ),
      child: _buildButtonContent(context),
    );
  }
  
  Widget _buildOutlineButton(BuildContext context, ColorScheme colorScheme) {
    return OutlinedButton(
      onPressed: isLoading ? null : onPressed,
      style: OutlinedButton.styleFrom(
        foregroundColor: AppColors.primary,
        side: const BorderSide(color: AppColors.primary),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.button),
        ),
        padding: _getPadding(),
        minimumSize: _getMinimumSize(),
      ),
      child: _buildButtonContent(context),
    );
  }
  
  Widget _buildGhostButton(BuildContext context, ColorScheme colorScheme) {
    return TextButton(
      onPressed: isLoading ? null : onPressed,
      style: TextButton.styleFrom(
        foregroundColor: AppColors.primary,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.button),
        ),
        padding: _getPadding(),
        minimumSize: _getMinimumSize(),
      ),
      child: _buildButtonContent(context),
    );
  }
  
  Widget _buildButtonContent(BuildContext context) {
    if (isLoading) {
      return const SizedBox(
        width: 16,
        height: 16,
        child: CircularProgressIndicator(
          strokeWidth: 2,
        ),
      );
    }
    
    if (icon != null) {
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: _getIconSize()),
          const SizedBox(width: 8),
          Text(text, style: _getTextStyle()),
        ],
      );
    }
    
    return Text(text, style: _getTextStyle());
  }
  
  EdgeInsets _getPadding() {
    switch (size) {
      case AppButtonSize.small:
        return const EdgeInsets.symmetric(horizontal: 12, vertical: 8);
      case AppButtonSize.medium:
        return const EdgeInsets.symmetric(horizontal: 16, vertical: 12);
      case AppButtonSize.large:
        return const EdgeInsets.symmetric(horizontal: 20, vertical: 16);
    }
  }
  
  Size _getMinimumSize() {
    switch (size) {
      case AppButtonSize.small:
        return const Size(80, 32);
      case AppButtonSize.medium:
        return const Size(120, 40);
      case AppButtonSize.large:
        return const Size(160, 48);
    }
  }
  
  double _getIconSize() {
    switch (size) {
      case AppButtonSize.small:
        return 16;
      case AppButtonSize.medium:
        return 18;
      case AppButtonSize.large:
        return 20;
    }
  }
  
  TextStyle _getTextStyle() {
    switch (size) {
      case AppButtonSize.small:
        return AppTypography.labelSmall;
      case AppButtonSize.medium:
        return AppTypography.labelMedium;
      case AppButtonSize.large:
        return AppTypography.labelLarge;
    }
  }
}

/// Button variants
enum AppButtonVariant {
  primary,
  secondary,
  outline,
  ghost,
}

/// Button sizes
enum AppButtonSize {
  small,
  medium,
  large,
}

/// 🃏 Simple Card Component
class AppCard extends StatelessWidget {
  final Widget child;
  final EdgeInsets? padding;
  final EdgeInsets? margin;
  final AppCardVariant variant;
  final bool elevated;
  final VoidCallback? onTap;
  final BorderRadius? borderRadius;
  
  const AppCard({
    super.key,
    required this.child,
    this.padding,
    this.margin,
    this.variant = AppCardVariant.defaultCard,
    this.elevated = false,
    this.onTap,
    this.borderRadius,
  });
  
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    
    Widget card = Container(
      margin: margin ?? const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: _getCardColor(colorScheme),
        borderRadius: borderRadius ?? BorderRadius.circular(AppRadius.card),
        border: _getCardBorder(colorScheme),
        boxShadow: elevated ? [AppShadows.medium] : null,
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          borderRadius: borderRadius ?? BorderRadius.circular(AppRadius.card),
          child: Padding(
            padding: padding ?? const EdgeInsets.all(16),
            child: child,
          ),
        ),
      ),
    );
    
    return card.animate().fadeIn(duration: const Duration(milliseconds: 200));
  }
  
  Color _getCardColor(ColorScheme colorScheme) {
    switch (variant) {
      case AppCardVariant.defaultCard:
        return colorScheme.surface;
      case AppCardVariant.surfaceVariant:
        return colorScheme.surfaceContainerHighest;
      case AppCardVariant.surfaceContainer:
        return colorScheme.surfaceContainer;
      case AppCardVariant.glassmorphism:
        return AppColors.glassSurface;
    }
  }
  
  Border? _getCardBorder(ColorScheme colorScheme) {
    switch (variant) {
      case AppCardVariant.defaultCard:
        return Border.all(color: colorScheme.surfaceContainerHighest, width: 1);
      case AppCardVariant.surfaceVariant:
        return Border.all(color: colorScheme.surfaceContainer, width: 1);
      case AppCardVariant.surfaceContainer:
        return Border.all(color: colorScheme.surfaceContainerHigh, width: 1);
      case AppCardVariant.glassmorphism:
        return Border.all(color: AppColors.glassPrimary, width: 1);
    }
  }
}

/// Card variants
enum AppCardVariant {
  defaultCard,
  surfaceVariant,
  surfaceContainer,
  glassmorphism,
}