import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/state/app_state.dart';
import '../../core/design_system/app_design_system.dart';

/// 🐛 Debug Page để test API calls
class DebugPage extends StatefulWidget {
  const DebugPage({super.key});

  @override
  State<DebugPage> createState() => _DebugPageState();
}

class _DebugPageState extends State<DebugPage> {
  String _debugOutput = '';

  void _addDebugOutput(String message) {
    setState(() {
      _debugOutput += '$message\n';
    });
    print(message);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('🐛 Debug API'),
        backgroundColor: AppColors.primary,
        foregroundColor: AppColors.surface,
      ),
      body: Padding(
        padding: const EdgeInsets.all(AppSpacing.lg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Debug Output:',
              style: AppTypography.titleLarge.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            Expanded(
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.all(AppSpacing.md),
                decoration: BoxDecoration(
                  color: AppColors.surfaceContainer,
                  borderRadius: BorderRadius.circular(AppRadius.lg),
                  border: Border.all(color: AppColors.primary.withAlpha(128)),
                ),
                child: SingleChildScrollView(
                  child: Text(
                    _debugOutput.isEmpty ? 'No debug output yet...' : _debugOutput,
                    style: AppTypography.bodyMedium.copyWith(
                      fontFamily: 'monospace',
                      color: AppColors.onSurface,
                    ),
                  ),
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.lg),
            Row(
              children: [
                Expanded(
                  child: ElevatedButton(
                    onPressed: () async {
                      _addDebugOutput('🔍 Testing API call...');
                      try {
                        final appState = context.read<AppState>();
                        await appState.loadTracks();
                        _addDebugOutput('✅ API call completed successfully');
                        _addDebugOutput('📊 Tracks loaded: ${appState.tracks.length}');
                        _addDebugOutput('📊 Total tracks: ${appState.totalTracks}');
                        _addDebugOutput('📊 Loading: ${appState.loading}');
                        _addDebugOutput('📊 Error: ${appState.error ?? "None"}');
                      } catch (e) {
                        _addDebugOutput('❌ API call failed: $e');
                      }
                    },
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.primary,
                      foregroundColor: AppColors.surface,
                    ),
                    child: const Text('Test API Call'),
                  ),
                ),
                const SizedBox(width: AppSpacing.md),
                ElevatedButton(
                  onPressed: () {
                    setState(() {
                      _debugOutput = '';
                    });
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.secondary,
                    foregroundColor: AppColors.surface,
                  ),
                  child: const Text('Clear'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
