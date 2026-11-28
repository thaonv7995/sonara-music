import AudioEngineKit
import MusicAPI
import SwiftUI

/// Native iOS 18+ AI Personal Music Assistant, Collection Completion & Discovery Sheet.
/// Keeps all view state on `@Bindable var player: PlaybackController` (zero `@State` macro usage
/// for clean Swift 6 + macOS CLI package self-check compatibility).
public struct AiAssistantSheet: View {
    @Bindable private var player: PlaybackController

    public init(player: PlaybackController) {
        self.player = player
    }

    private var theme: AppTheme {
        AppTheme.from(id: player.selectedThemeId)
    }

    public var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                Picker("Chế độ Trợ lý AI", selection: $player.aiAssistantTab) {
                    Text("Tổng quan").tag(0)
                    Text("Khám phá AI").tag(1)
                    Text("Đánh giá").tag(2)
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, 16)
                .padding(.vertical, 10)

                if player.aiAssistantTab == 0 {
                    overviewTab
                } else if player.aiAssistantTab == 1 {
                    discoveryTab
                } else {
                    reviewsTab
                }
            }
            .navigationTitle("Trợ lý AI Sonara")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Xong") {
                        player.isAiAssistantSheetPresented = false
                    }
                    .fontWeight(.semibold)
                }
            }
            .task {
                await player.refreshAiAssistantData()
            }
        }
        .tint(theme.accentColor)
        .preferredColorScheme(theme.colorScheme)
    }

    // MARK: - Tab 0: Daily Digest, Completeness & Pending Actions

    private var overviewTab: some View {
        List {
            if let digest = player.aiOverview?.latestDigest {
                Section("Bản tin hằng ngày (\(digest.digestDate))") {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(digest.headline)
                            .font(.subheadline.bold())
                        Text(digest.summary)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .padding(.vertical, 4)
                }
            }

            if let comp = player.aiOverview?.completeness ?? player.aiHome?.completeness {
                Section("Độ hoàn thiện bộ sưu tập · \(comp.completenessScore)%") {
                    VStack(alignment: .leading, spacing: 8) {
                        ProgressView(value: Double(comp.completenessScore), total: 100.0)
                            .tint(theme.accentColor)
                        HStack {
                            Text("Metadata \(comp.metadataCoverage)%")
                            Spacer()
                            Text("Ảnh bìa \(comp.artworkCoverage)%")
                            Spacer()
                            Text("Lời \(comp.lyricsCoverage)%")
                        }
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                    }
                    .padding(.vertical, 4)

                    Button {
                        Task { await player.runAiDailyCurator() }
                    } label: {
                        HStack {
                            if player.isRunningAiJob {
                                ProgressView().controlSize(.small)
                            } else {
                                Image(systemName: "sparkles")
                                    .foregroundStyle(theme.accentColor)
                            }
                            Text("Chạy Daily Curator ngay")
                                .font(.subheadline.weight(.semibold))
                        }
                    }
                    .disabled(player.isRunningAiJob)

                    Button {
                        Task { await player.runAiCollectionComplete() }
                    } label: {
                        HStack {
                            Image(systemName: "wand.and.stars")
                                .foregroundStyle(theme.accentColor)
                            Text("Tự hoàn thiện ảnh bìa, lời & metadata")
                                .font(.subheadline.weight(.medium))
                        }
                    }
                    .disabled(player.isRunningAiJob)
                }
            }

            let actions = player.aiOverview?.pendingActions ?? []
            Section("Đề xuất chờ duyệt (\(actions.count))") {
                if actions.isEmpty {
                    Text("Không có đề xuất nào đang chờ duyệt.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                } else {
                    ForEach(actions) { action in
                        VStack(alignment: .leading, spacing: 8) {
                            Text(actionTitle(for: action.actionType))
                                .font(.caption2.bold())
                                .foregroundStyle(theme.accentColor)
                            Text(action.reason)
                                .font(.caption)
                            HStack(spacing: 10) {
                                Button("Áp dụng") {
                                    Task { await player.resolveAiAction(action, apply: true) }
                                }
                                .buttonStyle(.borderedProminent)
                                .controlSize(.small)
                                .tint(theme.accentColor)

                                Button("Bỏ qua") {
                                    Task { await player.resolveAiAction(action, apply: false) }
                                }
                                .buttonStyle(.bordered)
                                .controlSize(.small)
                            }
                        }
                        .padding(.vertical, 4)
                    }
                }
            }
        }
        .refreshable {
            await player.refreshAiAssistantData()
        }
    }

    // MARK: - Tab 1: AI Discovery (Seed Picker -> Auto-Search -> 1-Tap Approve)

    private var discoveryTab: some View {
        List {
            Section("Tìm nhạc còn thiếu theo Ca sĩ / Tác giả / Mood") {
                Picker("Loại hạt giống", selection: $player.discoverySeedType) {
                    Text("Ca sĩ").tag("artist")
                    Text("Tác giả / Nhạc sĩ").tag("composer")
                    Text("Mood / Chủ đề").tag("mood")
                }

                Picker("Nguồn tìm kiếm", selection: $player.discoveryPlatform) {
                    Text("YouTube").tag("youtube")
                    Text("SoundCloud").tag("soundcloud")
                }
                .pickerStyle(.segmented)

                HStack(spacing: 8) {
                    TextField("Ví dụ: Vũ., Hà Anh Tuấn, Trịnh Công Sơn...", text: $player.discoverySeedInput)
                    Button {
                        Task { await player.runAiDiscovery() }
                    } label: {
                        if player.isRunningAiJob {
                            ProgressView().controlSize(.small)
                        } else {
                            Text("Tìm")
                                .fontWeight(.semibold)
                        }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(theme.accentColor)
                    .disabled(player.isRunningAiJob)
                }
            }

            if let seeds = player.aiDiscoverySeeds {
                let chipList = seeds.artists.prefix(8) + seeds.suggestedTopics.prefix(6)
                if !chipList.isEmpty {
                    Section("Chọn nhanh từ kho nhạc & gợi ý") {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(Array(chipList)) { seed in
                                    Button {
                                        Task {
                                            await player.runAiDiscovery(
                                                seedType: seed.seedType,
                                                seedValue: seed.value
                                            )
                                        }
                                    } label: {
                                        Text(seed.trackCount > 0 ? "\(seed.label) (\(seed.trackCount))" : seed.label)
                                            .font(.caption.weight(.semibold))
                                            .padding(.horizontal, 12)
                                            .padding(.vertical, 6)
                                            .background(theme.accentColor.opacity(0.15), in: Capsule())
                                            .foregroundStyle(theme.accentColor)
                                    }
                                    .buttonStyle(.plain)
                                    .disabled(player.isRunningAiJob)
                                }
                            }
                            .padding(.vertical, 4)
                        }
                    }
                }
            }

            Section("Chờ bạn duyệt tải (\(player.aiDiscoveryItems.count))") {
                if player.aiDiscoveryItems.isEmpty {
                    Text("Chọn một Ca sĩ / Tác giả ở trên để AI phân tích bài chưa có và tìm sẵn nguồn YouTube.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                } else {
                    ForEach(player.aiDiscoveryItems) { item in
                        let chosenIdx = player.discoveryCandidateChoices[item.id] ?? item.selectedCandidateIdx
                        let activeCand = item.candidates.indices.contains(chosenIdx)
                            ? item.candidates[chosenIdx]
                            : item.candidates.first

                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(item.title)
                                        .font(.subheadline.bold())
                                    Text(item.artistName)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                Text("\(Int(round(item.tasteMatchScore)))% hợp gu")
                                    .font(.caption2.bold())
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(theme.accentColor.opacity(0.16), in: Capsule())
                                    .foregroundStyle(theme.accentColor)
                            }

                            Text(item.reason)
                                .font(.caption2)
                                .foregroundStyle(.secondary)

                            if !item.candidates.isEmpty {
                                HStack(spacing: 6) {
                                    ForEach(Array(item.candidates.enumerated()), id: \.offset) { idx, cand in
                                        Button {
                                            player.discoveryCandidateChoices[item.id] = idx
                                        } label: {
                                            Text("Bản #\(idx + 1) · \(formatDurationSec(cand.durationSec))")
                                                .font(.caption2.weight(.semibold))
                                                .padding(.horizontal, 8)
                                                .padding(.vertical, 4)
                                                .background(
                                                    chosenIdx == idx
                                                        ? theme.accentColor.opacity(0.22)
                                                        : Color.secondary.opacity(0.14),
                                                    in: RoundedRectangle(cornerRadius: 8)
                                                )
                                                .foregroundStyle(chosenIdx == idx ? theme.accentColor : .secondary)
                                        }
                                        .buttonStyle(.plain)
                                    }
                                }

                                if let cand = activeCand {
                                    Text("\(cand.channel) · \(cand.title)")
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                        .lineLimit(1)
                                }
                            }

                            HStack(spacing: 10) {
                                Button {
                                    Task { await player.approveAiDiscoveryItem(item) }
                                } label: {
                                    Label("Duyệt & Tải", systemImage: "arrow.down.circle.fill")
                                        .font(.caption.weight(.semibold))
                                }
                                .buttonStyle(.borderedProminent)
                                .controlSize(.small)
                                .tint(theme.accentColor)

                                Button("Bỏ qua") {
                                    Task { await player.dismissAiDiscoveryItem(item) }
                                }
                                .buttonStyle(.bordered)
                                .controlSize(.small)
                            }
                        }
                        .padding(.vertical, 4)
                    }
                }
            }
        }
        .refreshable {
            await player.refreshAiAssistantData()
        }
    }

    // MARK: - Tab 2: Recent AI Track Reviews

    private var reviewsTab: some View {
        List {
            let reviews = player.aiOverview?.recentReviews ?? []
            Section("Đánh giá & Xếp hạng gần đây (\(reviews.count))") {
                if reviews.isEmpty {
                    Text("Chưa có đánh giá nào. Hãy chạy Daily Curator ở tab Tổng quan.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                } else {
                    ForEach(reviews.prefix(20)) { rev in
                        VStack(alignment: .leading, spacing: 5) {
                            HStack {
                                Text(rev.trackTitle ?? "Bài hát #\(rev.trackId)")
                                    .font(.subheadline.bold())
                                    .lineLimit(1)
                                Spacer()
                                Text("Ưu tiên \(Int(round(rev.priorityScore)))")
                                    .font(.caption2.bold())
                                    .foregroundStyle(theme.accentColor)
                            }
                            Text(rev.summary)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                            if !rev.moods.isEmpty {
                                Text(rev.moods.joined(separator: " · "))
                                    .font(.caption2.weight(.medium))
                                    .foregroundStyle(theme.accentColor)
                            }
                        }
                        .padding(.vertical, 3)
                    }
                }
            }
        }
    }

    private func actionTitle(for type: String) -> String {
        switch type {
        case "rename_track": return "LÀM SẠCH TIÊU ĐỀ"
        case "enrich_metadata": return "BỔ SUNG METADATA"
        case "add_to_playlist": return "XẾP VÀO PLAYLIST"
        case "remove_duplicate": return "XOÁ BẢN TRÙNG LẶP"
        case "fetch_missing_track": return "TẢI MẢNH GHÉP CÒN THIẾU"
        default: return "ĐỀ XUẤT AI"
        }
    }

    private func formatDurationSec(_ sec: Int?) -> String {
        guard let sec, sec > 0 else { return "--:--" }
        return String(format: "%d:%02d", sec / 60, sec % 60)
    }
}
