import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../shared/models/ingest_job.dart';
import '../../core/state/app_state.dart';

enum LinkProvider { auto, youtube, soundcloud, other }

class SettingsPage extends StatefulWidget {
  const SettingsPage({super.key});

  @override
  State<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<SettingsPage> {
  late final TextEditingController _linkController;
  late final TextEditingController _uploadTitleController;

  bool _isSubmittingLink = false;
  String? _linkError;

  bool _isUploading = false;
  String? _uploadError;
  String? _pickedFilePath;
  String? _pickedFileName;

  @override
  void initState() {
    super.initState();
    _linkController = TextEditingController();
    _uploadTitleController = TextEditingController();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      context.read<AppState>().loadJobs();
    });
  }

  @override
  void dispose() {
    _linkController.dispose();
    _uploadTitleController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Library settings'),
        actions: [
          IconButton(
            tooltip: 'Upload local audio',
            onPressed: _openUploadSheet,
            icon: const Icon(Icons.upload_file_rounded),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () => context.read<AppState>().loadJobs(),
        child: ListView(
          padding: const EdgeInsets.all(20),
          physics: const AlwaysScrollableScrollPhysics(),
          children: [
            _buildQuickImportCard(theme),
            const SizedBox(height: 24),
            _JobsSection(onRefresh: () => context.read<AppState>().loadJobs()),
          ],
        ),
      ),
    );
  }

  Widget _buildQuickImportCard(ThemeData theme) {
    final provider = _detectProvider(_linkController.text);
    final providerLabel = _providerLabel(provider);
    final placeholder = _providerPlaceholder(provider);

    return Card(
      color: const Color(0xFF0F1522),
      elevation: 3,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 22, 20, 22),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Quick import',
                        style: theme.textTheme.titleMedium
                            ?.copyWith(fontWeight: FontWeight.w600),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        'Paste a YouTube or SoundCloud URL and Personal Music will grab the audio for you.',
                        style: theme.textTheme.bodyMedium
                            ?.copyWith(color: Colors.white70),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        providerLabel != null
                            ? 'Detected $providerLabel link.'
                            : 'Auto-detect supports YouTube & SoundCloud. Need a local file? Tap the upload icon.',
                        style: theme.textTheme.bodySmall
                            ?.copyWith(color: Colors.white54),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: 'Upload local audio instead',
                  onPressed: _openUploadSheet,
                  icon: const Icon(Icons.upload_rounded),
                ),
              ],
            ),
            const SizedBox(height: 20),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _linkController,
                    decoration: InputDecoration(
                      labelText: 'Source URL',
                      hintText: placeholder,
                      suffixIcon: IconButton(
                        tooltip: 'Paste from clipboard',
                        icon: const Icon(Icons.paste_rounded),
                        onPressed:
                            _isSubmittingLink ? null : _pasteFromClipboard,
                      ),
                    ),
                    keyboardType: TextInputType.url,
                    autofillHints: const [AutofillHints.url],
                    enabled: !_isSubmittingLink,
                    onChanged: (_) {
                      setState(() {
                        if (_linkError != null) _linkError = null;
                      });
                    },
                  ),
                ),
              ],
            ),
            if (_linkError != null)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Text(
                  _linkError!,
                  style: theme.textTheme.bodyMedium
                      ?.copyWith(color: Colors.redAccent),
                ),
              ),
            const SizedBox(height: 16),
            FilledButton.icon(
              onPressed: _isSubmittingLink ? null : _submitLink,
              icon: _isSubmittingLink
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.queue_music_rounded),
              label: Text(_isSubmittingLink ? 'Submitting…' : 'Queue link'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _pasteFromClipboard() async {
    try {
      final data = await Clipboard.getData('text/plain');
      final value = data?.text?.trim();
      if (value == null || value.isEmpty) {
        setState(() => _linkError = 'Clipboard is empty.');
        return;
      }
      setState(() {
        _linkController.text = value;
        _linkError = null;
      });
    } catch (_) {
      setState(() => _linkError = 'Unable to read clipboard.');
    }
  }

  Future<void> _submitLink() async {
    final url = _linkController.text.trim();
    if (url.isEmpty) {
      setState(() => _linkError = 'Paste a link to ingest.');
      return;
    }
    final provider = _detectProvider(url);
    final providerLabel = _providerLabel(provider);
    final autoNote = providerLabel != null ? '[$providerLabel]' : null;

    setState(() {
      _isSubmittingLink = true;
      _linkError = null;
    });

    final appState = context.read<AppState>();
    try {
      final message = await appState.ingestLink(
        url: url,
        note: autoNote,
      );
      if (!mounted) return;
      _linkController.clear();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(message ?? 'Link queued for processing')),
      );
    } catch (error) {
      if (!mounted) return;
      final message = error is HttpException ? error.message : error.toString();
      setState(() => _linkError = message);
    } finally {
      if (mounted) {
        setState(() => _isSubmittingLink = false);
      }
    }
  }

  Future<void> _openUploadSheet() async {
    setState(() {
      _uploadError = null;
      _pickedFilePath = null;
      _pickedFileName = null;
      _uploadTitleController.clear();
    });
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF0F1522),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) => Padding(
        padding: EdgeInsets.only(
          bottom: MediaQuery.of(context).viewInsets.bottom,
          left: 20,
          right: 20,
          top: 20,
        ),
        child: _buildUploadSheet(context),
      ),
    );
  }

  Widget _buildUploadSheet(BuildContext context) {
    final theme = Theme.of(context);
    return SafeArea(
      top: false,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(
                'Upload local audio',
                style: theme.textTheme.titleMedium
                    ?.copyWith(fontWeight: FontWeight.w600),
              ),
              const Spacer(),
              IconButton(
                tooltip: 'Close',
                onPressed: () => Navigator.of(context).pop(),
                icon: const Icon(Icons.close_rounded),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            'Use this when no public link exists. Files are transcoded automatically once queued.',
            style: theme.textTheme.bodySmall?.copyWith(color: Colors.white60),
          ),
          const SizedBox(height: 20),
          TextField(
            controller: _uploadTitleController,
            decoration: const InputDecoration(
              labelText: 'Track title (optional)',
              hintText: 'Auto-detect from tags if blank',
            ),
            textInputAction: TextInputAction.next,
          ),
          const SizedBox(height: 16),
          OutlinedButton.icon(
            onPressed: _isUploading ? null : _pickFile,
            icon: const Icon(Icons.folder_open_rounded),
            label: Text(_pickedFileName ?? 'Choose an audio file'),
          ),
          if (_uploadError != null)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(
                _uploadError!,
                style: theme.textTheme.bodyMedium
                    ?.copyWith(color: Colors.redAccent),
              ),
            ),
          const SizedBox(height: 20),
          Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  onPressed:
                      _isUploading ? null : () => Navigator.of(context).pop(),
                  child: const Text('Cancel'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: FilledButton(
                  onPressed: _isUploading ? null : _submitUpload,
                  child: _isUploading
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Text('Upload & queue'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
        ],
      ),
    );
  }

  Future<void> _pickFile() async {
    try {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: const ['mp3', 'm4a', 'aac', 'flac', 'wav', 'ogg'],
      );
      if (!mounted) return;
      if (result == null ||
          result.files.isEmpty ||
          result.files.single.path == null) {
        setState(() {
          _pickedFilePath = null;
          _pickedFileName = null;
        });
        return;
      }
      setState(() {
        _pickedFilePath = result.files.single.path;
        _pickedFileName = result.files.single.name;
        _uploadError = null;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _uploadError = 'Unable to open file picker.');
    }
  }

  Future<void> _submitUpload() async {
    if (_pickedFilePath == null) {
      setState(() => _uploadError = 'Select an audio file to upload.');
      return;
    }
    setState(() {
      _isUploading = true;
      _uploadError = null;
    });
    final appState = context.read<AppState>();
    try {
      final message = await appState.uploadLocalTrack(
        filePath: _pickedFilePath!,
        title: _uploadTitleController.text.trim().isEmpty
            ? null
            : _uploadTitleController.text.trim(),
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(message ?? 'Upload queued for processing')),
      );
      Navigator.of(context).pop();
    } catch (error) {
      if (!mounted) return;
      final message = error is HttpException ? error.message : error.toString();
      setState(() => _uploadError = message);
    } finally {
      if (mounted) {
        setState(() => _isUploading = false);
      }
    }
  }

  LinkProvider _detectProvider(String value) {
    final trimmed = value.trim().toLowerCase();
    if (trimmed.isEmpty) return LinkProvider.auto;
    if (trimmed.contains('soundcloud.com') || trimmed.contains('snd.sc')) {
      return LinkProvider.soundcloud;
    }
    if (trimmed.contains('youtube.com') ||
        trimmed.contains('youtu.be') ||
        trimmed.contains('music.youtube.com')) {
      return LinkProvider.youtube;
    }
    return LinkProvider.other;
  }

  String _providerPlaceholder(LinkProvider provider) {
    switch (provider) {
      case LinkProvider.youtube:
        return 'https://youtube.com/watch?v=…';
      case LinkProvider.soundcloud:
        return 'https://soundcloud.com/artist/track…';
      case LinkProvider.other:
      case LinkProvider.auto:
        return 'https://example.com/audio.mp3';
    }
  }

  String? _providerLabel(LinkProvider provider) {
    switch (provider) {
      case LinkProvider.youtube:
        return 'YouTube';
      case LinkProvider.soundcloud:
        return 'SoundCloud';
      case LinkProvider.other:
      case LinkProvider.auto:
        return null;
    }
  }
}

class _JobsSection extends StatelessWidget {
  const _JobsSection({required this.onRefresh});

  final Future<void> Function() onRefresh;

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final jobs = state.jobs;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Text(
              'Recent activity',
              style: Theme.of(context)
                  .textTheme
                  .titleMedium
                  ?.copyWith(fontWeight: FontWeight.w600),
            ),
            const Spacer(),
            IconButton(
              tooltip: 'Refresh',
              onPressed: () => onRefresh(),
              icon: const Icon(Icons.refresh_rounded),
            ),
          ],
        ),
        const SizedBox(height: 12),
        if (state.jobsLoading && jobs.isEmpty)
          const Center(child: CircularProgressIndicator())
        else if (jobs.isEmpty)
          Text(
            'No recent jobs.',
            style: Theme.of(context)
                .textTheme
                .bodyMedium
                ?.copyWith(color: Colors.white54),
          )
        else
          Column(
            children: jobs
                .map(
                  (job) => _JobTile(job: job),
                )
                .toList(),
          ),
      ],
    );
  }
}

class _JobTile extends StatelessWidget {
  const _JobTile({required this.job});

  final IngestionJob job;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final status = job.status.toLowerCase();
    final isError = status.contains('fail') || status.contains('error');
    final isSuccess = status.contains('success') ||
        status.contains('done') ||
        status.contains('complete');
    Color borderColor;
    if (isError) {
      borderColor = Colors.redAccent.withValues(alpha: 0.4);
    } else if (isSuccess) {
      borderColor = Colors.greenAccent.withValues(alpha: 0.4);
    } else {
      borderColor = Colors.white24;
    }

    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 16),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: borderColor),
        color: const Color(0xFF121A29),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            job.trackTitle ?? 'Track #${job.trackId ?? job.id}',
            style: theme.textTheme.bodyLarge
                ?.copyWith(fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 4),
          Text(
            '${job.type} • ${job.status}',
            style: theme.textTheme.bodySmall?.copyWith(color: Colors.white60),
          ),
          const SizedBox(height: 4),
          Text(
            'Updated ${_formatTimestamp(job.updatedAt)}',
            style: theme.textTheme.bodySmall?.copyWith(color: Colors.white38),
          ),
          if (job.errorMessage != null && job.errorMessage!.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              job.errorMessage!,
              style:
                  theme.textTheme.bodySmall?.copyWith(color: Colors.redAccent),
            ),
          ],
        ],
      ),
    );
  }

  String _formatTimestamp(DateTime value) {
    return '${value.hour.toString().padLeft(2, '0')}:${value.minute.toString().padLeft(2, '0')} • '
        '${value.year}-${value.month.toString().padLeft(2, '0')}-${value.day.toString().padLeft(2, '0')}';
  }
}