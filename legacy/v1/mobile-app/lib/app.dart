import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'core/network/api_service.dart';
import 'core/audio/track_player_service.dart';
import 'core/storage/offline_manager.dart';
import 'core/state/app_state.dart';
import 'core/design_system/app_design_system.dart';
import 'core/design_system/theme_manager.dart';
import 'features/feed/web_home_page.dart';

class PersonalMusicApp extends StatelessWidget {
  const PersonalMusicApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider<ThemeManager>(
          create: (_) => ThemeManager()..initialize(),
        ),
        Provider<TrackPlayerService>(
          create: (_) => TrackPlayerService(),
          dispose: (_, service) => service.dispose(),
        ),
        Provider<OfflineManager>(
          create: (_) => OfflineManager(),
          dispose: (_, manager) => manager.dispose(),
        ),
        ChangeNotifierProvider<AppState>(
          create: (ctx) => AppState(
            ApiService(),
            playerService: ctx.read<TrackPlayerService>(),
          ),
        ),
      ],
      child: Consumer<ThemeManager>(
        builder: (context, themeManager, child) {
          return ThemeProvider(
            themeManager: themeManager,
            child: MaterialApp(
              title: 'Personal Music',
              debugShowCheckedModeBanner: false,
              theme: AppThemeExtensions.lightTheme,
              darkTheme: AppThemeExtensions.darkTheme,
              themeMode: themeManager.themeMode,
                  home: const WebHomePage(),
            ),
          );
        },
      ),
    );
  }
}

