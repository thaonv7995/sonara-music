import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:glassmorphism/glassmorphism.dart';

import '../../shared/models/ingest_job.dart';
import '../../core/state/app_state.dart';
import '../../core/design_system/app_design_system.dart';

enum LinkProvider { auto, youtube, soundcloud, other }

/// ⚙️ Enhanced SettingsPage với Card-based Layout
/// 
/// Modern settings page với:
/// - Card-based layout cho settings sections
/// - Improved UI cho ingest job và upload functionality
/// - Theme selection options (light/dark/system)
/// - Clearer error/success feedback
/// - Glassmorphism effects
/// - Smooth animations
/// - Better organization và navigation

class EnhancedSettingsPage extends StatefulWidget {
  const EnhancedSettingsPage({super.key});

  @override
  State<EnhancedSettingsPage> createState() => _EnhancedSettingsPageState();
}

class _EnhancedSettingsPageState extends State<EnhancedSettingsPage>
    with TickerProviderStateMixin {
  late final TextEditingController _linkController;
  late final TextEditingController _uploadTitleController;
  late final AnimationController _animationController;
  late final Animation<double> _fadeAnimation;

  bool _isSubmittingLink = false;
  String? _linkError;
  bool _isUploading = false;
  String? _uploadError;
  String? _pickedFilePath;
  String? _pickedFileName;
  LinkProvider _selectedProvider = LinkProvider.auto;

  @override
  void initState() {
    super.initState();
    _linkController = TextEditingController();
    _uploadTitleController = TextEditingController();
    
    _animationController = AnimationController(
      duration: AppAnimations.slow,
      vsync: this,
    );
    
    _fadeAnimation = Tween<double>(
      begin: 0.0,
      end: 1.0,
    ).animate(CurvedAnimation(
      parent: _animationController,
      curve: AppAnimations.easeOut,
    ));
    
    _animationController.forward();
    
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      context.read<AppState>().loadJobs();
    });
  }

  @override
  void dispose() {
    _linkController.dispose();
    _uploadTitleController.dispose();
    _animationController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: AnimatedBuilder(
        animation: _fadeAnimation,
        builder: (context, child) {
          return Opacity(
            opacity: _fadeAnimation.value,
            child: CustomScrollView(
              slivers: [
                // App Bar
                _buildAppBar(context),
                
                // Content
                SliverPadding(
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  sliver: SliverList(
                    delegate: SliverChildListDelegate([
                      // Quick Import Section
                      _buildQuickImportSection(context),
                      
                      const SizedBox(height: AppSpacing.xl),
                      
                      // Upload Section
                      _buildUploadSection(context),
                      
                      const SizedBox(height: AppSpacing.xl),
                      
                      // Theme Settings Section
                      _buildThemeSettingsSection(context),
                      
                      const SizedBox(height: AppSpacing.xl),
                      
                      // Recent Jobs Section
                      _buildRecentJobsSection(context),
                      
                      const SizedBox(height: AppSpacing.xxl),
                    ]),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildAppBar(BuildContext context) {
    return SliverAppBar(
      expandedHeight: 120,
      floating: false,
      pinned: true,
      backgroundColor: AppColors.surface,
      elevation: 0,
      flexibleSpace: FlexibleSpaceBar(
        title: Text(
          'Settings',
          style: AppTypography.headlineSmall.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        background: Container(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [
                AppColors.primary.withAlpha(51),
                AppColors.secondary.withAlpha(51),
              ],
            ),
          ),
        ),
      ),
      leading: IconButton(
        icon: const Icon(Icons.arrow_back),
        onPressed: () => Navigator.pop(context),
      ),
    );
  }

  Widget _buildQuickImportSection(BuildContext context) {
    return _SettingsCard(
      title: 'Quick Import',
      subtitle: 'Import tracks from external links',
      icon: Icons.link,
      child: Column(
        children: [
          // Link Input
          _buildLinkInput(context),
          
          const SizedBox(height: AppSpacing.md),
          
          // Provider Selection
          _buildProviderSelection(context),
          
          const SizedBox(height: AppSpacing.lg),
          
          // Submit Button
          _buildSubmitButton(context),
          
          // Error Display
          if (_linkError != null) _buildErrorDisplay(_linkError!),
        ],
      ),
    );
  }

  Widget _buildLinkInput(BuildContext context) {
    return GlassmorphicContainer(
      width: double.infinity,
      height: 56,
      borderRadius: AppRadius.lg,
      blur: 10,
      alignment: Alignment.center,
      border: 1,
      linearGradient: AppGlassmorphism.glassGradient,
      borderGradient: LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [
          AppColors.glassPrimary.withAlpha(128),
          AppColors.glassPrimary.withAlpha(64),
        ],
      ),
      child: TextField(
        controller: _linkController,
        decoration: InputDecoration(
          hintText: 'Paste YouTube, SoundCloud, or other audio link...',
          hintStyle: AppTypography.bodyMedium.copyWith(
            color: Theme.of(context).colorScheme.onSurfaceVariant.withAlpha(128),
          ),
          prefixIcon: Icon(
            Icons.link,
            color: Theme.of(context).colorScheme.onSurfaceVariant,
          ),
          border: InputBorder.none,
          contentPadding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.md,
            vertical: AppSpacing.sm,
          ),
        ),
        onChanged: (value) {
          setState(() {
            _linkError = null;
          });
        },
      ),
    );
  }

  Widget _buildProviderSelection(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Provider',
          style: AppTypography.labelLarge.copyWith(
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: AppSpacing.sm),
        Wrap(
          spacing: AppSpacing.sm,
          children: LinkProvider.values.map((provider) {
            final isSelected = _selectedProvider == provider;
            return GestureDetector(
              onTap: () {
                setState(() {
                  _selectedProvider = provider;
                });
              },
              child: AnimatedContainer(
                duration: AppAnimations.quick,
                padding: const EdgeInsets.symmetric(
                  horizontal: AppSpacing.md,
                  vertical: AppSpacing.sm,
                ),
                decoration: BoxDecoration(
                  color: isSelected 
                      ? AppColors.primary 
                      : Theme.of(context).colorScheme.surfaceContainerHighest,
                  borderRadius: BorderRadius.circular(AppRadius.md),
                  border: Border.all(
                    color: isSelected 
                        ? AppColors.primary 
                        : Theme.of(context).colorScheme.surfaceContainerHigh,
                    width: 1,
                  ),
                ),
                child: Text(
                  provider.name.toUpperCase(),
                  style: AppTypography.labelSmall.copyWith(
                    color: isSelected 
                        ? AppColors.surface 
                        : Theme.of(context).colorScheme.onSurfaceVariant,
                    fontWeight: isSelected ? FontWeight.w600 : FontWeight.w400,
                  ),
                ),
              ),
            );
          }).toList(),
        ),
      ],
    );
  }

  Widget _buildSubmitButton(BuildContext context) {
    return SizedBox(
      width: double.infinity,
      child: ElevatedButton(
        onPressed: _isSubmittingLink ? null : _submitLink,
        style: ElevatedButton.styleFrom(
          backgroundColor: AppColors.primary,
          foregroundColor: AppColors.surface,
          padding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppRadius.lg),
          ),
        ),
        child: _isSubmittingLink
            ? const SizedBox(
                height: 20,
                width: 20,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  valueColor: AlwaysStoppedAnimation<Color>(AppColors.surface),
                ),
              )
            : Text(
                'Import Track',
                style: AppTypography.labelLarge.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
      ),
    );
  }

  Widget _buildUploadSection(BuildContext context) {
    return _SettingsCard(
      title: 'Upload Audio',
      subtitle: 'Upload local audio files',
      icon: Icons.upload_file,
      child: Column(
        children: [
          // File Picker Button
          _buildFilePickerButton(context),
          
          if (_pickedFileName != null) ...[
            const SizedBox(height: AppSpacing.md),
            _buildSelectedFileInfo(context),
          ],
          
          const SizedBox(height: AppSpacing.md),
          
          // Title Input
          _buildTitleInput(context),
          
          const SizedBox(height: AppSpacing.lg),
          
          // Upload Button
          _buildUploadButton(context),
          
          // Error Display
          if (_uploadError != null) _buildErrorDisplay(_uploadError!),
        ],
      ),
    );
  }

  Widget _buildFilePickerButton(BuildContext context) {
    return SizedBox(
      width: double.infinity,
      child: OutlinedButton.icon(
        onPressed: _pickFile,
        icon: const Icon(Icons.folder_open),
        label: const Text('Select Audio File'),
        style: OutlinedButton.styleFrom(
          foregroundColor: AppColors.primary,
          side: const BorderSide(color: AppColors.primary),
          padding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppRadius.lg),
          ),
        ),
      ),
    );
  }

  Widget _buildSelectedFileInfo(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.success.withAlpha(51),
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(
          color: AppColors.success.withAlpha(128),
          width: 1,
        ),
      ),
      child: Row(
        children: [
          Icon(
            Icons.check_circle,
            color: AppColors.success,
            size: 20,
          ),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Text(
              'Selected: $_pickedFileName',
              style: AppTypography.bodyMedium.copyWith(
                color: AppColors.success,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildTitleInput(BuildContext context) {
    return TextField(
      controller: _uploadTitleController,
      decoration: InputDecoration(
        labelText: 'Track Title',
        hintText: 'Enter track title...',
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.md),
        ),
        prefixIcon: const Icon(Icons.music_note),
      ),
    );
  }

  Widget _buildUploadButton(BuildContext context) {
    return SizedBox(
      width: double.infinity,
      child: ElevatedButton(
        onPressed: _pickedFilePath != null && !_isUploading ? _uploadFile : null,
        style: ElevatedButton.styleFrom(
          backgroundColor: AppColors.secondary,
          foregroundColor: AppColors.surface,
          padding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppRadius.lg),
          ),
        ),
        child: _isUploading
            ? const SizedBox(
                height: 20,
                width: 20,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  valueColor: AlwaysStoppedAnimation<Color>(AppColors.surface),
                ),
              )
            : Text(
                'Upload Track',
                style: AppTypography.labelLarge.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
      ),
    );
  }

  Widget _buildThemeSettingsSection(BuildContext context) {
    return _SettingsCard(
      title: 'Appearance',
      subtitle: 'Customize your app experience',
      icon: Icons.palette,
      child: Column(
        children: [
          _buildThemeOption(
            context,
            title: 'Light Theme',
            subtitle: 'Clean and bright interface',
            icon: Icons.light_mode,
            onTap: () {
              // TODO: Set light theme
            },
          ),
          const Divider(),
          _buildThemeOption(
            context,
            title: 'Dark Theme',
            subtitle: 'Easy on the eyes',
            icon: Icons.dark_mode,
            onTap: () {
              // TODO: Set dark theme
            },
          ),
          const Divider(),
          _buildThemeOption(
            context,
            title: 'System Theme',
            subtitle: 'Follow system settings',
            icon: Icons.settings,
            onTap: () {
              // TODO: Set system theme
            },
          ),
        ],
      ),
    );
  }

  Widget _buildThemeOption(
    BuildContext context, {
    required String title,
    required String subtitle,
    required IconData icon,
    required VoidCallback onTap,
  }) {
    return ListTile(
      leading: Icon(icon),
      title: Text(title),
      subtitle: Text(subtitle),
      trailing: const Icon(Icons.arrow_forward_ios, size: 16),
      onTap: onTap,
    );
  }

  Widget _buildRecentJobsSection(BuildContext context) {
    return Consumer<AppState>(
      builder: (context, state, child) {
        return _SettingsCard(
          title: 'Recent Jobs',
          subtitle: 'Track your import progress',
          icon: Icons.history,
          child: state.jobs.isEmpty
              ? _buildEmptyJobsState()
              : _buildJobsList(state.jobs),
        );
      },
    );
  }

  Widget _buildEmptyJobsState() {
    return Padding(
      padding: const EdgeInsets.all(AppSpacing.lg),
      child: Column(
        children: [
          Icon(
            Icons.hourglass_empty,
            size: 48,
            color: Theme.of(context).colorScheme.onSurfaceVariant,
          ),
          const SizedBox(height: AppSpacing.md),
          Text(
            'No recent jobs',
            style: AppTypography.titleMedium.copyWith(
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          Text(
            'Import tracks to see your job history here',
            textAlign: TextAlign.center,
            style: AppTypography.bodyMedium.copyWith(
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildJobsList(List<IngestionJob> jobs) {
    return ListView.separated(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      itemCount: jobs.length,
      separatorBuilder: (context, index) => const Divider(height: 1),
      itemBuilder: (context, index) {
        final job = jobs[index];
        return _JobTile(job: job);
      },
    );
  }

  Widget _buildErrorDisplay(String error) {
    return Container(
      margin: const EdgeInsets.only(top: AppSpacing.md),
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.error.withAlpha(51),
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(
          color: AppColors.error.withAlpha(128),
          width: 1,
        ),
      ),
      child: Row(
        children: [
          Icon(
            Icons.error_outline,
            color: AppColors.error,
            size: 20,
          ),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Text(
              error,
              style: AppTypography.bodyMedium.copyWith(
                color: AppColors.error,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _submitLink() async {
    if (_linkController.text.trim().isEmpty) {
      setState(() {
        _linkError = 'Please enter a valid link';
      });
      return;
    }

    setState(() {
      _isSubmittingLink = true;
      _linkError = null;
    });

    try {
      final appState = context.read<AppState>();
      await appState.ingestLink(url: _linkController.text.trim());
      
      if (mounted) {
        _linkController.clear();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: const Text('Track import started successfully!'),
            backgroundColor: AppColors.success,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _linkError = e.toString();
        });
      }
    } finally {
      if (mounted) {
        setState(() {
          _isSubmittingLink = false;
        });
      }
    }
  }

  Future<void> _pickFile() async {
    try {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.audio,
        allowMultiple: false,
      );

      if (result != null && result.files.isNotEmpty) {
        final file = result.files.first;
        setState(() {
          _pickedFilePath = file.path;
          _pickedFileName = file.name;
          _uploadError = null;
        });
      }
    } catch (e) {
      setState(() {
        _uploadError = 'Failed to pick file: $e';
      });
    }
  }

  Future<void> _uploadFile() async {
    if (_pickedFilePath == null || _uploadTitleController.text.trim().isEmpty) {
      setState(() {
        _uploadError = 'Please select a file and enter a title';
      });
      return;
    }

    setState(() {
      _isUploading = true;
      _uploadError = null;
    });

    try {
      final appState = context.read<AppState>();
      await appState.uploadFile(
        File(_pickedFilePath!),
        _uploadTitleController.text.trim(),
      );
      
      if (mounted) {
        _uploadTitleController.clear();
        setState(() {
          _pickedFilePath = null;
          _pickedFileName = null;
        });
        
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: const Text('File uploaded successfully!'),
            backgroundColor: AppColors.success,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _uploadError = e.toString();
        });
      }
    } finally {
      if (mounted) {
        setState(() {
          _isUploading = false;
        });
      }
    }
  }
}

/// 🎴 Settings Card Component
class _SettingsCard extends StatelessWidget {
  const _SettingsCard({
    required this.title,
    required this.subtitle,
    required this.icon,
    required this.child,
  });

  final String title;
  final String subtitle;
  final IconData icon;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        boxShadow: [AppShadows.medium],
        border: Border.all(
          color: AppColors.surfaceContainerHigh,
          width: 1,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Header
          Container(
            padding: const EdgeInsets.all(AppSpacing.lg),
            decoration: BoxDecoration(
              border: Border(
                bottom: BorderSide(
                  color: AppColors.surfaceContainerHigh,
                  width: 1,
                ),
              ),
            ),
            child: Row(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: AppColors.primary.withAlpha(51),
                    borderRadius: BorderRadius.circular(AppRadius.md),
                  ),
                  child: Icon(
                    icon,
                    color: AppColors.primary,
                    size: 20,
                  ),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: AppTypography.titleMedium.copyWith(
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      Text(
                        subtitle,
                        style: AppTypography.bodyMedium.copyWith(
                          color: AppColors.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          
          // Content
          Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: child,
          ),
        ],
      ),
    );
  }
}

/// 📋 Job Tile Component
class _JobTile extends StatelessWidget {
  const _JobTile({required this.job});

  final IngestionJob job;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      leading: _buildStatusIcon(),
      title: Text(
        job.title ?? 'Unknown Track',
        style: AppTypography.bodyMedium.copyWith(
          fontWeight: FontWeight.w500,
        ),
      ),
      subtitle: Text(
        _formatDate(job.createdAt),
        style: AppTypography.bodySmall.copyWith(
          color: AppColors.onSurfaceVariant,
        ),
      ),
      trailing: _buildStatusBadge(),
    );
  }

  Widget _buildStatusIcon() {
    switch (job.status) {
      case 'pending':
        return Container(
          width: 32,
          height: 32,
          decoration: BoxDecoration(
            color: AppColors.warning.withAlpha(51),
            shape: BoxShape.circle,
          ),
          child: Icon(
            Icons.hourglass_empty,
            color: AppColors.warning,
            size: 16,
          ),
        );
      case 'processing':
        return Container(
          width: 32,
          height: 32,
          decoration: BoxDecoration(
            color: AppColors.info.withAlpha(51),
            shape: BoxShape.circle,
          ),
          child: Icon(
            Icons.sync,
            color: AppColors.info,
            size: 16,
          ),
        );
      case 'ready':
        return Container(
          width: 32,
          height: 32,
          decoration: BoxDecoration(
            color: AppColors.success.withAlpha(51),
            shape: BoxShape.circle,
          ),
          child: Icon(
            Icons.check_circle,
            color: AppColors.success,
            size: 16,
          ),
        );
      case 'failed':
        return Container(
          width: 32,
          height: 32,
          decoration: BoxDecoration(
            color: AppColors.error.withAlpha(51),
            shape: BoxShape.circle,
          ),
          child: Icon(
            Icons.error,
            color: AppColors.error,
            size: 16,
          ),
        );
      default:
        return Container(
          width: 32,
          height: 32,
          decoration: BoxDecoration(
            color: AppColors.onSurfaceVariant.withAlpha(51),
            shape: BoxShape.circle,
          ),
          child: Icon(
            Icons.help,
            color: AppColors.onSurfaceVariant,
            size: 16,
          ),
        );
    }
  }

  Widget _buildStatusBadge() {
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.sm,
        vertical: AppSpacing.xs,
      ),
      decoration: BoxDecoration(
        color: _getStatusColor().withAlpha(51),
        borderRadius: BorderRadius.circular(AppRadius.sm),
      ),
      child: Text(
        job.status.toUpperCase(),
        style: AppTypography.labelSmall.copyWith(
          color: _getStatusColor(),
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }

  Color _getStatusColor() {
    switch (job.status) {
      case 'pending':
        return AppColors.warning;
      case 'processing':
        return AppColors.info;
      case 'ready':
        return AppColors.success;
      case 'failed':
        return AppColors.error;
      default:
        return AppColors.onSurfaceVariant;
    }
  }

  String _formatDate(DateTime date) {
    final now = DateTime.now();
    final difference = now.difference(date);
    
    if (difference.inDays > 0) {
      return '${difference.inDays} days ago';
    } else if (difference.inHours > 0) {
      return '${difference.inHours} hours ago';
    } else if (difference.inMinutes > 0) {
      return '${difference.inMinutes} minutes ago';
    } else {
      return 'Just now';
    }
  }
}
