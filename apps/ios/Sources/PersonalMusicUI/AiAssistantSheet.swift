import AudioEngineKit
import MusicAPI
import SwiftUI

/// Minimal, calm Native iOS 18+ Personal Music Assistant Sheet:
/// 1) Pending approval inbox (only when there are suggestions) + 1-tap refresh
/// 2) Find & add new music by Artist / Composer / Mood with 1-tap Approve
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
            List {
                // Concise status & single refresh trigger
                Section {
                    if let summary = player.aiOverview?.latestDigest?.summary {
                        Text(summary)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    Button {
                        Task {
                            await player.runAiDailyCurator()
                            await player.runAiCollectionComplete()
                        }
                    } label: {
                        HStack(spacing: 10) {
                            if player.isRunningAiJob {
                                ProgressView().controlSize(.small)
                            } else {
                                Image(systemName: "arrow.triangle.2.circlepath")
                                    .foregroundStyle(theme.accentColor)
                            }
                            Text("Làm mới hôm nay")
                                .font(.subheadline.weight(.semibold))
                        }
                    }
                    .disabled(player.isRunningAiJob)
                }

                // Compact, high-precision library hygiene inbox — max 3 visible by default
                let actions = player.aiOverview?.pendingActions ?? []
                if !actions.isEmpty {
                    let visibleActions = player.showAllPendingAiActions ? actions : Array(actions.prefix(3))
                    let renameCount = actions.filter { $0.actionType == "rename_track" }.count

                    Section {
                        ForEach(visibleActions) { action in
                            let isRename = action.actionType == "rename_track"
                            let isDup = action.actionType == "remove_duplicate"
                            VStack(alignment: .leading, spacing: 6) {
                                if isRename,
                                   let cur = action.payload?.currentTitle,
                                   let sug = action.payload?.suggestedTitle {
                                    Text(cur)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                        .strikethrough()
                                        .lineLimit(1)
                                    Text("→ \(sug)\(action.payload?.suggestedArtist.map { " · \($0)" } ?? "")")
                                        .font(.subheadline.weight(.semibold))
                                        .lineLimit(2)
                                } else if isDup,
                                          let keep = action.payload?.keepTitle,
                                          let del = action.payload?.deleteTitle {
                                    Text("Giữ: \(keep)\(action.payload?.keepQuality.map { " · \($0)" } ?? "")")
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(.green)
                                        .lineLimit(1)
                                    Text("Xoá: \(del)\(action.payload?.deleteQuality.map { " · \($0)" } ?? "")")
                                        .font(.caption)
                                        .foregroundStyle(.red)
                                        .lineLimit(1)
                                } else {
                                    Text(action.reason)
                                        .font(.subheadline)
                                }

                                HStack(spacing: 10) {
                                    Button(isDup ? "Xoá bản trùng" : "Đồng ý") {
                                        Task { await player.resolveAiAction(action, apply: true) }
                                    }
                                    .buttonStyle(.borderedProminent)
                                    .controlSize(.small)
                                    .tint(isDup ? .red : theme.accentColor)

                                    Button("Bỏ qua") {
                                        Task { await player.resolveAiAction(action, apply: false) }
                                    }
                                    .buttonStyle(.bordered)
                                    .controlSize(.small)
                                }
                            }
                            .padding(.vertical, 4)
                        }

                        if actions.count > 3 {
                            Button(player.showAllPendingAiActions ? "Thu gọn" : "Xem thêm \(actions.count - 3) mục nữa") {
                                player.showAllPendingAiActions.toggle()
                            }
                            .font(.caption.weight(.semibold))
                        }

                        HStack(spacing: 12) {
                            if renameCount >= 2 {
                                Button("Duyệt đổi tên (\(renameCount))") {
                                    Task { await player.resolveAiActionsBatch(mode: "apply_safe") }
                                }
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(theme.accentColor)
                            }
                            Spacer()
                            Button("Bỏ qua hết") {
                                Task { await player.resolveAiActionsBatch(mode: "dismiss_all") }
                            }
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        }
                    } header: {
                        Text("Cần bạn duyệt (\(actions.count))")
                    }
                }

                // Find & Add New Music with live DB Auto-Suggestion
                Section("Tìm & thêm nhạc mới") {
                    HStack(spacing: 8) {
                        TextField("Gõ tên ca sĩ, nhạc sĩ hoặc chủ đề...", text: $player.discoverySeedInput)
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

                    let allCatalogSeeds = player.aiDiscoverySeeds?.items ?? player.aiDiscoverySeeds?.suggestedTopics ?? []
                    let trimmedQuery = player.discoverySeedInput.trimmingCharacters(in: .whitespacesAndNewlines)
                    if !trimmedQuery.isEmpty {
                        let normQ = trimmedQuery.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
                        let matched = allCatalogSeeds.filter { seed in
                            let normName = seed.label.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
                            let normSub = (seed.subtitle ?? "").folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
                            return normName.contains(normQ) || normSub.contains(normQ)
                        }.prefix(6)

                        ForEach(Array(matched)) { seed in
                            Button {
                                Task {
                                    await player.runAiDiscovery(
                                        seedType: seed.seedType,
                                        seedValue: seed.value
                                    )
                                }
                            } label: {
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(seed.label)
                                            .font(.subheadline.weight(.semibold))
                                            .foregroundStyle(.primary)
                                        if let sub = seed.subtitle, !sub.isEmpty {
                                            Text(sub)
                                                .font(.caption2)
                                                .foregroundStyle(.secondary)
                                        }
                                    }
                                    Spacer()
                                    Text(seedKindLabel(seed.seedType))
                                        .font(.caption2.weight(.semibold))
                                        .padding(.horizontal, 8)
                                        .padding(.vertical, 3)
                                        .background(Color.secondary.opacity(0.14), in: Capsule())
                                        .foregroundStyle(.secondary)
                                }
                            }
                            .buttonStyle(.plain)
                        }
                    } else if !allCatalogSeeds.isEmpty {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(Array(allCatalogSeeds.prefix(10))) { seed in
                                    Button {
                                        Task {
                                            await player.runAiDiscovery(
                                                seedType: seed.seedType,
                                                seedValue: seed.value
                                            )
                                        }
                                    } label: {
                                        Text(seed.value)
                                            .font(.caption.weight(.semibold))
                                            .padding(.horizontal, 12)
                                            .padding(.vertical, 6)
                                            .background(theme.accentColor.opacity(0.14), in: Capsule())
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

                if !player.aiDiscoveryItems.isEmpty {
                    Section("Chờ thêm vào thư viện (\(player.aiDiscoveryItems.count))") {
                        ForEach(player.aiDiscoveryItems) { item in
                            HStack(spacing: 12) {
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(item.title)
                                        .font(.subheadline.weight(.semibold))
                                        .lineLimit(1)
                                    Text(item.artistName)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                        .lineLimit(1)
                                }
                                Spacer()
                                Button {
                                    Task { await player.approveAiDiscoveryItem(item) }
                                } label: {
                                    Text("Thêm")
                                        .font(.caption.weight(.semibold))
                                }
                                .buttonStyle(.borderedProminent)
                                .controlSize(.small)
                                .tint(theme.accentColor)

                                Button {
                                    Task { await player.dismissAiDiscoveryItem(item) }
                                } label: {
                                    Image(systemName: "xmark")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                .buttonStyle(.plain)
                            }
                            .padding(.vertical, 2)
                        }
                    }
                }
            }
            .navigationTitle("Trợ lý")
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
            .refreshable {
                await player.refreshAiAssistantData()
            }
        }
        .tint(theme.accentColor)
        .preferredColorScheme(theme.colorScheme)
    }

    private func seedKindLabel(_ kind: String) -> String {
        switch kind {
        case "composer": return "Nhạc sĩ"
        case "mood": return "Chủ đề"
        default: return "Ca sĩ"
        }
    }
}
