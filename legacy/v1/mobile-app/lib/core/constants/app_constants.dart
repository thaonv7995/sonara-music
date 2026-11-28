import 'package:flutter/material.dart';

class AppConstants {
  // API Configuration
  static const String apiBase = String.fromEnvironment(
    'API_BASE',
    defaultValue: 'https://api-be-music.thaonv.site/api/v1',
  );

  // Audio Configuration
  static const String androidNotificationChannelId =
      'com.thaonv.personalMusic.playback';
  static const String androidNotificationChannelName =
      'Personal Music playback';
  static const bool androidNotificationOngoing = true;

  // Pagination
  static const int defaultPageSize = 100;
  static const int maxPageSize = 500;

  // Cache
  static const Duration cacheExpiration = Duration(hours: 24);
  static const int maxCacheSize = 100 * 1024 * 1024; // 100MB

  // UI
  static const Duration animationDuration = Duration(milliseconds: 300);
  static const Duration shortAnimationDuration = Duration(milliseconds: 150);
}

class AppColors {
  static const int primaryValue = 0xFF67BBFF;
  static const int secondaryValue = 0xFF4ED58D;
  static const int tertiaryValue = 0xFFFFC456;
  static const int surfaceValue = 0xFF0A0D14;
  static const int surfaceTintValue = 0xFF111722;
  static const int backgroundValue = 0xFF05070B;
  static const int onSurfaceValue = 0xFFF1F5F9;
  static const int onBackgroundValue = 0xFFF1F5F9;

  static const primary = Color(primaryValue);
  static const secondary = Color(secondaryValue);
  static const tertiary = Color(tertiaryValue);
  static const surface = Color(surfaceValue);
  static const surfaceTint = Color(surfaceTintValue);
  static const background = Color(backgroundValue);
  static const onSurface = Color(onSurfaceValue);
  static const onBackground = Color(onBackgroundValue);
}

class AppDimensions {
  static const double borderRadius = 12.0;
  static const double borderRadiusLarge = 20.0;
  static const double padding = 16.0;
  static const double paddingLarge = 24.0;
  static const double spacing = 8.0;
  static const double spacingLarge = 16.0;
}
