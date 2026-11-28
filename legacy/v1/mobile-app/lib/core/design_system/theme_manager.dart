import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'app_design_system.dart';

/// 🎨 Theme Manager for Personal Music App
/// 
/// Handles theme switching between light and dark modes
/// Persists theme preference using SharedPreferences
/// Provides dynamic theming based on album art colors

class ThemeManager extends ChangeNotifier {
  static const String _themeKey = 'theme_mode';
  
  ThemeMode _themeMode = ThemeMode.dark;
  bool _isDynamicThemeEnabled = false;
  Color? _dynamicPrimaryColor;
  Color? _dynamicSecondaryColor;
  
  // Getters
  ThemeMode get themeMode => _themeMode;
  bool get isDarkMode => _themeMode == ThemeMode.dark;
  bool get isLightMode => _themeMode == ThemeMode.light;
  bool get isSystemMode => _themeMode == ThemeMode.system;
  bool get isDynamicThemeEnabled => _isDynamicThemeEnabled;
  Color? get dynamicPrimaryColor => _dynamicPrimaryColor;
  Color? get dynamicSecondaryColor => _dynamicSecondaryColor;
  
  /// Initialize theme manager and load saved preference
  Future<void> initialize() async {
    final prefs = await SharedPreferences.getInstance();
    final savedTheme = prefs.getString(_themeKey);
    
    if (savedTheme != null) {
      _themeMode = ThemeMode.values.firstWhere(
        (mode) => mode.name == savedTheme,
        orElse: () => ThemeMode.dark,
      );
    }
    
    notifyListeners();
  }
  
  /// Switch to dark theme
  Future<void> setDarkTheme() async {
    _themeMode = ThemeMode.dark;
    await _saveThemePreference();
    notifyListeners();
  }
  
  /// Switch to light theme
  Future<void> setLightTheme() async {
    _themeMode = ThemeMode.light;
    await _saveThemePreference();
    notifyListeners();
  }
  
  /// Switch to system theme
  Future<void> setSystemTheme() async {
    _themeMode = ThemeMode.system;
    await _saveThemePreference();
    notifyListeners();
  }
  
  /// Toggle between light and dark theme
  Future<void> toggleTheme() async {
    if (_themeMode == ThemeMode.dark) {
      await setLightTheme();
    } else {
      await setDarkTheme();
    }
  }
  
  /// Enable/disable dynamic theming based on album art
  Future<void> setDynamicThemeEnabled(bool enabled) async {
    _isDynamicThemeEnabled = enabled;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('dynamic_theme_enabled', enabled);
    notifyListeners();
  }
  
  /// Set dynamic colors extracted from album art
  void setDynamicColors({
    Color? primary,
    Color? secondary,
  }) {
    if (!_isDynamicThemeEnabled) return;
    
    _dynamicPrimaryColor = primary;
    _dynamicSecondaryColor = secondary;
    notifyListeners();
  }
  
  /// Clear dynamic colors and revert to default
  void clearDynamicColors() {
    _dynamicPrimaryColor = null;
    _dynamicSecondaryColor = null;
    notifyListeners();
  }
  
  /// Get current theme data with dynamic colors applied
  ThemeData getCurrentTheme(BuildContext context) {
    final brightness = Theme.of(context).brightness;
    final isDark = brightness == Brightness.dark;
    
    if (_isDynamicThemeEnabled && _dynamicPrimaryColor != null) {
      return _buildDynamicTheme(isDark);
    }
    
    return isDark ? AppThemeExtensions.darkTheme : AppThemeExtensions.lightTheme;
  }
  
  /// Build theme with dynamic colors
  ThemeData _buildDynamicTheme(bool isDark) {
    final primaryColor = _dynamicPrimaryColor ?? AppColors.primary;
    final secondaryColor = _dynamicSecondaryColor ?? AppColors.secondary;
    
    return ThemeData(
      useMaterial3: true,
      brightness: isDark ? Brightness.dark : Brightness.light,
      colorScheme: ColorScheme.fromSeed(
        seedColor: primaryColor,
        brightness: isDark ? Brightness.dark : Brightness.light,
        secondary: secondaryColor,
      ),
      textTheme: isDark 
          ? AppThemeExtensions.darkTheme.textTheme
          : AppThemeExtensions.lightTheme.textTheme,
      scaffoldBackgroundColor: isDark 
          ? AppColors.background 
          : const Color(0xFFF8FAFC),
      cardTheme: CardThemeData(
        color: isDark ? AppColors.surface : Colors.white,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.card),
          side: BorderSide(
            color: isDark ? AppColors.surfaceVariant : const Color(0xFFE2E8F0),
            width: 1,
          ),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: primaryColor,
          foregroundColor: isDark ? AppColors.surface : Colors.white,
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
          backgroundColor: primaryColor,
          foregroundColor: isDark ? AppColors.surface : Colors.white,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppRadius.button),
          ),
        ),
      ),
    );
  }
  
  /// Save theme preference to SharedPreferences
  Future<void> _saveThemePreference() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_themeKey, _themeMode.name);
  }
  
  /// Get theme mode display name
  String getThemeModeDisplayName() {
    switch (_themeMode) {
      case ThemeMode.light:
        return 'Light';
      case ThemeMode.dark:
        return 'Dark';
      case ThemeMode.system:
        return 'System';
    }
  }
  
  /// Get theme mode icon
  IconData getThemeModeIcon() {
    switch (_themeMode) {
      case ThemeMode.light:
        return Icons.light_mode;
      case ThemeMode.dark:
        return Icons.dark_mode;
      case ThemeMode.system:
        return Icons.brightness_auto;
    }
  }
}

/// 🎨 Theme Provider Widget
/// 
/// Provides theme management to the widget tree
class ThemeProvider extends InheritedWidget {
  final ThemeManager themeManager;
  
  const ThemeProvider({
    super.key,
    required this.themeManager,
    required super.child,
  });
  
  static ThemeManager of(BuildContext context) {
    final provider = context.dependOnInheritedWidgetOfExactType<ThemeProvider>();
    assert(provider != null, 'ThemeProvider not found in widget tree');
    return provider!.themeManager;
  }
  
  @override
  bool updateShouldNotify(ThemeProvider oldWidget) {
    return themeManager != oldWidget.themeManager;
  }
}

/// 🎨 Theme Builder Widget
/// 
/// Builds widgets with current theme context
class ThemeBuilder extends StatelessWidget {
  final Widget Function(BuildContext context, ThemeData theme) builder;
  
  const ThemeBuilder({
    super.key,
    required this.builder,
  });
  
  @override
  Widget build(BuildContext context) {
    final themeManager = ThemeProvider.of(context);
    final theme = themeManager.getCurrentTheme(context);
    return builder(context, theme);
  }
}

/// 🎨 Theme Extensions for easy access
extension ThemeExtensions on BuildContext {
  /// Get current theme manager
  ThemeManager get themeManager => ThemeProvider.of(this);
  
  /// Get current theme data
  ThemeData get currentTheme => themeManager.getCurrentTheme(this);
  
  /// Check if current theme is dark
  bool get isDarkTheme => themeManager.isDarkMode;
  
  /// Check if current theme is light
  bool get isLightTheme => themeManager.isLightMode;
  
  /// Get current color scheme
  ColorScheme get colorScheme => currentTheme.colorScheme;
  
  /// Get current text theme
  TextTheme get textTheme => currentTheme.textTheme;
}
