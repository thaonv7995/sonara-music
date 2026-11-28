import 'package:flutter/material.dart';
import 'package:just_audio_background/just_audio_background.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:path_provider/path_provider.dart';
import 'app.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Initialize JustAudioBackground
  await JustAudioBackground.init(
    androidNotificationChannelId: 'com.thaonv.personal_music_mobile.audio',
    androidNotificationChannelName: 'Personal Music Audio',
    androidNotificationChannelDescription: 'Audio playback for Personal Music',
    androidNotificationOngoing: true,
  );

  // Initialize Hive
  final appDir = await getApplicationDocumentsDirectory();
  await Hive.initFlutter(appDir.path);

  runApp(const PersonalMusicApp());
}

