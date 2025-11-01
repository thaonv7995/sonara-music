import 'package:flutter/material.dart';

/// 🎨 Comprehensive Design System for Personal Music App
/// 
/// This file contains all design tokens including:
/// - Color palettes (primary, secondary, semantic, gradients)
/// - Typography scale (headings, body, captions)
/// - Spacing system (margins, paddings, gaps)
/// - Border radius system
/// - Shadow system (elevation levels)
/// - Animation durations and curves

class AppDesignSystem {
  // Private constructor to prevent instantiation
  AppDesignSystem._();
}

/// 🎨 Color System - Spotify-Inspired Dark Theme
class AppColors {
  // Background Colors - Spotify-like deep blacks
  static const Color background = Color(0xFF121212);
  static const Color backgroundSecondary = Color(0xFF1a1a1a);
  static const Color backgroundTertiary = Color(0xFF232323);

  // Surface Colors - Elevated surfaces
  static const Color surface = Color(0xFF121212);
  static const Color surfaceVariant = Color(0xFF1a1a1a);
  static const Color surfaceContainer = Color(0xFF232323);
  static const Color surfaceContainerHigh = Color(0xFF282828);
  static const Color surfaceContainerHighest = Color(0xFF2a2a2a);
  static const Color surfaceElevated = Color(0xFF282828);
  static const Color surfaceHover = Color(0xFF2a2a2a);
  static const Color surfaceActive = Color(0xFF333333);

  // Accent Colors - Spotify Green as primary
  static const Color accent = Color(0xFF1db954); // Spotify green
  static const Color accentHover = Color(0xFF1ed760);
  static const Color accentActive = Color(0xFF169c46);
  static const Color accentMuted = Color(0xFF0d7d35);

  // Brand Colors (Alternative accents)
  static const Color primary = Color(0xFF3b82f6); // Blue
  static const Color primaryLight = Color(0xFF60a5fa);
  static const Color primaryDark = Color(0xFF1e3a8a);

  static const Color secondary = Color(0xFF1db954); // Spotify green
  static const Color secondaryLight = Color(0xFF1ed760);
  static const Color secondaryDark = Color(0xFF169c46);

  static const Color tertiary = Color(0xFFf59e0b); // Yellow
  static const Color tertiaryLight = Color(0xFFfbbf24);
  static const Color tertiaryDark = Color(0xFFd97706);

  // Text Colors
  static const Color textPrimary = Color(0xFFffffff);
  static const Color textSecondary = Color(0xFFb3b3b3);
  static const Color textTertiary = Color(0xFF6a6a6a);
  static const Color textMuted = Color(0xFF535353);
  static const Color onSurface = Color(0xFFffffff);
  static const Color onSurfaceVariant = Color(0xFFb3b3b3);
  static const Color onBackground = Color(0xFFffffff);

  // Semantic Colors
  static const Color success = Color(0xFF1db954);
  static const Color warning = Color(0xFFf59e0b);
  static const Color error = Color(0xFFef4444);
  static const Color info = Color(0xFF3b82f6);
  static const Color red = Color(0xFFef4444);
  static const Color yellow = Color(0xFFf59e0b);
  static const Color blue = Color(0xFF3b82f6);
  static const Color blueHover = Color(0xFF60a5fa);

  // Border Colors
  static const Color border = Color(0x1Affffff); // 10% white
  static const Color borderHover = Color(0x33ffffff); // 20% white

  // Gradient Colors
  static const List<Color> primaryGradient = [
    Color(0xFF1e3a8a),
    Color(0xFF3b82f6),
  ];

  static const List<Color> heroGradient = [
    Color(0x661e3a8a), // 40% opacity
    Color(0x00121212), // 0% opacity
  ];

  static const List<Color> overlayGradient = [
    Color(0x00000000), // 0% opacity
    Color(0x99000000), // 60% opacity
  ];

  static const List<Color> accentGradient = [
    Color(0xFF1db954),
    Color(0xFF1ed760),
  ];

  static const List<Color> surfaceGradient = [
    Color(0xFF121212),
    Color(0xFF1a1a1a),
  ];

  // Glassmorphism Colors
  static const Color glassPrimary = Color(0x1Affffff); // 10% white
  static const Color glassSecondary = Color(0x0Dffffff); // 5% white
  static const Color glassSurface = Color(0x1A121212);
  static const Color glassBackground = Color(0x0D000000);
  static const Color glassBorder = Color(0x33ffffff); // 20% white

  // Overlay Colors
  static const Color overlayLight = Color(0x1Affffff);
  static const Color overlayDark = Color(0x33000000);
  static const Color overlayPrimary = Color(0x1A1db954);
  static const Color overlayBlack = Color(0x99000000); // 60% opacity

  // Player Colors
  static const Color playerBackground = Color(0xFF282828);
  static const Color playerProgress = Color(0xFF1db954);
  static const Color playerProgressBackground = Color(0xFF535353);
}

/// 📝 Typography System
class AppTypography {
  // Font Family
  static const String fontFamily = 'Inter';
  static const String fontFamilyMono = 'JetBrains Mono';
  
  // Display Styles
  static const TextStyle displayLarge = TextStyle(
    fontFamily: fontFamily,
    fontSize: 57,
    fontWeight: FontWeight.w400,
    letterSpacing: -0.25,
    height: 1.12,
  );
  
  static const TextStyle displayMedium = TextStyle(
    fontFamily: fontFamily,
    fontSize: 45,
    fontWeight: FontWeight.w400,
    letterSpacing: 0,
    height: 1.16,
  );
  
  static const TextStyle displaySmall = TextStyle(
    fontFamily: fontFamily,
    fontSize: 36,
    fontWeight: FontWeight.w400,
    letterSpacing: 0,
    height: 1.22,
  );
  
  // Headline Styles
  static const TextStyle headlineLarge = TextStyle(
    fontFamily: fontFamily,
    fontSize: 32,
    fontWeight: FontWeight.w600,
    letterSpacing: 0,
    height: 1.25,
  );
  
  static const TextStyle headlineMedium = TextStyle(
    fontFamily: fontFamily,
    fontSize: 28,
    fontWeight: FontWeight.w600,
    letterSpacing: 0,
    height: 1.29,
  );
  
  static const TextStyle headlineSmall = TextStyle(
    fontFamily: fontFamily,
    fontSize: 24,
    fontWeight: FontWeight.w600,
    letterSpacing: 0,
    height: 1.33,
  );
  
  // Title Styles
  static const TextStyle titleLarge = TextStyle(
    fontFamily: fontFamily,
    fontSize: 22,
    fontWeight: FontWeight.w600,
    letterSpacing: 0,
    height: 1.27,
  );
  
  static const TextStyle titleMedium = TextStyle(
    fontFamily: fontFamily,
    fontSize: 18,
    fontWeight: FontWeight.w500,
    letterSpacing: 0.15,
    height: 1.33,
  );
  
  static const TextStyle titleSmall = TextStyle(
    fontFamily: fontFamily,
    fontSize: 16,
    fontWeight: FontWeight.w500,
    letterSpacing: 0.1,
    height: 1.5,
  );
  
  // Body Styles
  static const TextStyle bodyLarge = TextStyle(
    fontFamily: fontFamily,
    fontSize: 16,
    fontWeight: FontWeight.w400,
    letterSpacing: 0.5,
    height: 1.5,
  );
  
  static const TextStyle bodyMedium = TextStyle(
    fontFamily: fontFamily,
    fontSize: 14,
    fontWeight: FontWeight.w400,
    letterSpacing: 0.25,
    height: 1.43,
  );
  
  static const TextStyle bodySmall = TextStyle(
    fontFamily: fontFamily,
    fontSize: 12,
    fontWeight: FontWeight.w400,
    letterSpacing: 0.4,
    height: 1.33,
  );
  
  // Label Styles
  static const TextStyle labelLarge = TextStyle(
    fontFamily: fontFamily,
    fontSize: 14,
    fontWeight: FontWeight.w500,
    letterSpacing: 0.1,
    height: 1.43,
  );
  
  static const TextStyle labelMedium = TextStyle(
    fontFamily: fontFamily,
    fontSize: 12,
    fontWeight: FontWeight.w500,
    letterSpacing: 0.5,
    height: 1.33,
  );
  
  static const TextStyle labelSmall = TextStyle(
    fontFamily: fontFamily,
    fontSize: 11,
    fontWeight: FontWeight.w500,
    letterSpacing: 0.5,
    height: 1.45,
  );
  
  // Special Styles
  static const TextStyle caption = TextStyle(
    fontFamily: fontFamily,
    fontSize: 10,
    fontWeight: FontWeight.w400,
    letterSpacing: 0.5,
    height: 1.4,
  );
  
  static const TextStyle overline = TextStyle(
    fontFamily: fontFamily,
    fontSize: 10,
    fontWeight: FontWeight.w500,
    letterSpacing: 1.5,
    height: 1.4,
  );
  
  // Mono Styles
  static const TextStyle monoSmall = TextStyle(
    fontFamily: fontFamilyMono,
    fontSize: 12,
    fontWeight: FontWeight.w400,
    letterSpacing: 0,
    height: 1.33,
  );
  
  static const TextStyle monoMedium = TextStyle(
    fontFamily: fontFamilyMono,
    fontSize: 14,
    fontWeight: FontWeight.w400,
    letterSpacing: 0,
    height: 1.43,
  );
}

/// 📏 Spacing System - Matched with Web App
class AppSpacing {
  // Base spacing unit (4px)
  static const double baseUnit = 4.0;
  
  // Spacing scale - Match web CSS variables exactly
  static const double xs = baseUnit * 1; // 4px
  static const double sm = baseUnit * 2; // 8px
  static const double md = baseUnit * 4; // 16px (was 12px)
  static const double lg = baseUnit * 6; // 24px (was 16px)
  static const double xl = baseUnit * 8; // 32px (was 20px)
  static const double xxl = baseUnit * 12; // 48px (was 24px)
  static const double xxxl = baseUnit * 16; // 64px (was 32px)
  
  // Additional large spacing
  static const double huge = baseUnit * 10; // 40px
  static const double massive = baseUnit * 12; // 48px
  
  // Semantic spacing - Match web app
  static const double padding = md; // 16px (matches web --spacing-md)
  static const double margin = md; // 16px
  static const double gap = md; // 16px (was 12px)
  static const double sectionSpacing = xl; // 32px (matches web --spacing-xl)
}

/// 🔲 Border Radius System - Matched with Web App
class AppRadius {
  // Base radius unit (4px)
  static const double baseUnit = 4.0;
  
  // Radius scale - Match web CSS variables exactly
  static const double none = 0;
  static const double xs = baseUnit * 0.5; // 2px
  static const double sm = baseUnit * 1; // 4px (matches web --radius-sm)
  static const double md = baseUnit * 2; // 8px (matches web --radius-md)
  static const double lg = baseUnit * 3; // 12px (matches web --radius-lg)
  static const double xl = baseUnit * 4; // 16px (matches web --radius-xl)
  static const double xxl = baseUnit * 6; // 24px
  static const double xxxl = baseUnit * 8; // 32px
  static const double round = baseUnit * 8; // 32px
  static const double circular = 9999; // Fully circular (matches web --radius-full)
  
  // Semantic radius - Match web app
  static const double button = md; // 8px (matches web)
  static const double card = lg; // 12px (matches web)
  static const double modal = xl; // 16px
  static const double avatar = circular; // Fully circular
}

/// 🌟 Shadow System - Spotify-Inspired
class AppShadows {
  // Elevation levels
  static const double level0 = 0;
  static const double level1 = 1;
  static const double level2 = 3;
  static const double level3 = 6;
  static const double level4 = 8;
  static const double level5 = 12;

  // Shadow definitions - deeper shadows for dark theme
  static const BoxShadow none = BoxShadow(
    color: Colors.transparent,
    offset: Offset.zero,
    blurRadius: 0,
    spreadRadius: 0,
  );

  static const BoxShadow small = BoxShadow(
    color: Color(0x4D000000), // 30% opacity
    offset: Offset(0, 1),
    blurRadius: 2,
    spreadRadius: 0,
  );

  static const BoxShadow medium = BoxShadow(
    color: Color(0x66000000), // 40% opacity
    offset: Offset(0, 4),
    blurRadius: 12,
    spreadRadius: 0,
  );

  static const BoxShadow large = BoxShadow(
    color: Color(0x80000000), // 50% opacity
    offset: Offset(0, 8),
    blurRadius: 24,
    spreadRadius: 0,
  );

  static const BoxShadow xlarge = BoxShadow(
    color: Color(0x99000000), // 60% opacity
    offset: Offset(0, 16),
    blurRadius: 48,
    spreadRadius: 0,
  );

  static const BoxShadow xxlarge = BoxShadow(
    color: Color(0x99000000), // 60% opacity
    offset: Offset(0, 24),
    blurRadius: 64,
    spreadRadius: 0,
  );

  // Colored shadows for accent elements
  static BoxShadow accentSmall = BoxShadow(
    color: AppColors.accent.withAlpha(51), // 20% opacity
    offset: const Offset(0, 1),
    blurRadius: 3,
    spreadRadius: 0,
  );

  static BoxShadow accentMedium = BoxShadow(
    color: AppColors.accent.withAlpha(77), // 30% opacity
    offset: const Offset(0, 4),
    blurRadius: 12,
    spreadRadius: 0,
  );

  static BoxShadow accentLarge = BoxShadow(
    color: AppColors.accent.withAlpha(102), // 40% opacity
    offset: const Offset(0, 8),
    blurRadius: 24,
    spreadRadius: 0,
  );

  // Card hover shadow
  static const List<BoxShadow> cardHover = [
    BoxShadow(
      color: Color(0x80000000), // 50% opacity
      offset: Offset(0, 8),
      blurRadius: 24,
      spreadRadius: 0,
    ),
  ];

  // Player bar shadow
  static const List<BoxShadow> playerBar = [
    BoxShadow(
      color: Color(0x99000000), // 60% opacity
      offset: Offset(0, -4),
      blurRadius: 16,
      spreadRadius: 0,
    ),
  ];
}

/// ⚡ Animation System
class AppAnimations {
  // Duration scale
  static const Duration instant = Duration(milliseconds: 0);
  static const Duration fast = Duration(milliseconds: 100);
  static const Duration quick = Duration(milliseconds: 150);
  static const Duration normal = Duration(milliseconds: 200);
  static const Duration slow = Duration(milliseconds: 300);
  static const Duration slower = Duration(milliseconds: 500);
  static const Duration slowest = Duration(milliseconds: 700);
  
  // Semantic durations
  static const Duration microInteraction = fast; // 100ms
  static const Duration buttonPress = quick; // 150ms
  static const Duration pageTransition = slow; // 300ms
  static const Duration modalTransition = slower; // 500ms
  static const Duration loadingAnimation = slowest; // 700ms
  
  // Curve definitions
  static const Curve easeIn = Curves.easeIn;
  static const Curve easeOut = Curves.easeOut;
  static const Curve easeInOut = Curves.easeInOut;
  static const Curve bounceIn = Curves.bounceIn;
  static const Curve bounceOut = Curves.bounceOut;
  static const Curve elasticIn = Curves.elasticIn;
  static const Curve elasticOut = Curves.elasticOut;
  
  // Custom curves
  static const Curve smooth = Curves.easeInOutCubic;
  static const Curve snappy = Curves.easeOutQuart;
  static const Curve gentle = Curves.easeOutSine;
  static const Curve dramatic = Curves.easeInOutBack;
  
  // Stagger delays
  static const Duration staggerDelay = Duration(milliseconds: 50);
  static const Duration staggerDelayLong = Duration(milliseconds: 100);
}

/// 🎭 Glassmorphism Effects
class AppGlassmorphism {
  // Glass effect configurations
  static const double blurRadius = 10.0;
  static const double borderOpacity = 0.2;
  static const double backgroundOpacity = 0.1;
  
  // Glass colors
  static const Color glassBorder = Color(0x33FFFFFF);
  static const Color glassBackground = Color(0x1AFFFFFF);
  
  // Glass gradients
  static const LinearGradient glassGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [
      Color(0x1AFFFFFF),
      Color(0x0DFFFFFF),
    ],
  );
  
  static const LinearGradient glassGradientPrimary = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [
      Color(0x1A67BBFF),
      Color(0x0D67BBFF),
    ],
  );
}

/// 🎨 Theme Extensions
class AppThemeExtensions {
  // Custom theme data
  static ThemeData get darkTheme => ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    colorScheme: const ColorScheme.dark(
      primary: AppColors.accent,
      secondary: AppColors.secondary,
      tertiary: AppColors.tertiary,
      surface: AppColors.surface,
      surfaceContainerHighest: AppColors.surfaceContainerHighest,
      surfaceContainer: AppColors.surfaceContainer,
      surfaceContainerHigh: AppColors.surfaceContainerHigh,
      onSurface: AppColors.onSurface,
      onSurfaceVariant: AppColors.onSurfaceVariant,
      error: AppColors.error,
      onError: AppColors.onSurface,
    ),
    textTheme: const TextTheme(
      displayLarge: AppTypography.displayLarge,
      displayMedium: AppTypography.displayMedium,
      displaySmall: AppTypography.displaySmall,
      headlineLarge: AppTypography.headlineLarge,
      headlineMedium: AppTypography.headlineMedium,
      headlineSmall: AppTypography.headlineSmall,
      titleLarge: AppTypography.titleLarge,
      titleMedium: AppTypography.titleMedium,
      titleSmall: AppTypography.titleSmall,
      bodyLarge: AppTypography.bodyLarge,
      bodyMedium: AppTypography.bodyMedium,
      bodySmall: AppTypography.bodySmall,
      labelLarge: AppTypography.labelLarge,
      labelMedium: AppTypography.labelMedium,
      labelSmall: AppTypography.labelSmall,
    ),
    scaffoldBackgroundColor: AppColors.background,
    cardTheme: CardThemeData(
      color: AppColors.surface,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.card),
        side: const BorderSide(
          color: AppColors.surfaceVariant,
          width: 1,
        ),
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: AppColors.primary,
        foregroundColor: AppColors.surface,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.button),
        ),
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.lg,
          vertical: AppSpacing.md,
        ),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: AppColors.primary,
        foregroundColor: AppColors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.button),
        ),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: AppColors.surfaceContainer,
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        borderSide: const BorderSide(color: AppColors.surfaceVariant),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        borderSide: const BorderSide(color: AppColors.surfaceVariant),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        borderSide: const BorderSide(color: AppColors.primary, width: 2),
      ),
      contentPadding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.lg,
        vertical: AppSpacing.md,
      ),
    ),
  );
  
  static ThemeData get lightTheme => ThemeData(
    useMaterial3: true,
    brightness: Brightness.light,
    colorScheme: const ColorScheme.light(
      primary: AppColors.primary,
      secondary: AppColors.secondary,
      tertiary: AppColors.tertiary,
      surface: Colors.white,
      surfaceContainerHighest: Color(0xFF94A3B8),
      surfaceContainer: Color(0xFFE2E8F0),
      surfaceContainerHigh: Color(0xFFCBD5E1),
      onSurface: Color(0xFF1E293B),
      onSurfaceVariant: Color(0xFF475569),
      error: AppColors.error,
      onError: Colors.white,
    ),
    textTheme: const TextTheme(
      displayLarge: AppTypography.displayLarge,
      displayMedium: AppTypography.displayMedium,
      displaySmall: AppTypography.displaySmall,
      headlineLarge: AppTypography.headlineLarge,
      headlineMedium: AppTypography.headlineMedium,
      headlineSmall: AppTypography.headlineSmall,
      titleLarge: AppTypography.titleLarge,
      titleMedium: AppTypography.titleMedium,
      titleSmall: AppTypography.titleSmall,
      bodyLarge: AppTypography.bodyLarge,
      bodyMedium: AppTypography.bodyMedium,
      bodySmall: AppTypography.bodySmall,
      labelLarge: AppTypography.labelLarge,
      labelMedium: AppTypography.labelMedium,
      labelSmall: AppTypography.labelSmall,
    ),
    scaffoldBackgroundColor: const Color(0xFFF8FAFC),
    cardTheme: CardThemeData(
      color: Colors.white,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.card),
        side: const BorderSide(
          color: Color(0xFFE2E8F0),
          width: 1,
        ),
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: AppColors.primary,
        foregroundColor: Colors.white,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.button),
        ),
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.lg,
          vertical: AppSpacing.md,
        ),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: AppColors.primary,
        foregroundColor: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.button),
        ),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: const Color(0xFFE2E8F0),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        borderSide: const BorderSide(color: AppColors.primary, width: 2),
      ),
      contentPadding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.lg,
        vertical: AppSpacing.md,
      ),
    ),
  );
}
