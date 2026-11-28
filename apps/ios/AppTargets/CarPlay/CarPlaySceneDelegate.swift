#if canImport(CarPlay)
import AudioEngineKit
import CarPlay
import Foundation
import MusicAPI

/// Native Apple CarPlay Integration (`CPTemplateApplicationSceneDelegate`)
/// Wired directly to `SonaraAppBridge.sharedPlayer` so drivers can browse and play
/// Favorites, Recent Library tracks, and Playlists right from the vehicle screen.
public final class CarPlaySceneDelegate: UIResponder, CPTemplateApplicationSceneDelegate {
    private var interfaceController: CPInterfaceController?

    public func templateApplicationScene(
        _ templateApplicationScene: CPTemplateApplicationScene,
        didConnect interfaceController: CPInterfaceController
    ) {
        self.interfaceController = interfaceController

        let favoritesItem = CPListItem(
            text: "Bài hát yêu thích",
            detailText: "Phát nhanh các bản nhạc bạn đã thích"
        )
        favoritesItem.handler = { [weak self] _, completion in
            Task { @MainActor in
                self?.pushTrackList(title: "Bài hát yêu thích", favoritesOnly: true)
                completion()
            }
        }

        let recentItem = CPListItem(
            text: "Mới thêm gần đây",
            detailText: "Thư viện cá nhân & bản tải ngoại tuyến"
        )
        recentItem.handler = { [weak self] _, completion in
            Task { @MainActor in
                self?.pushTrackList(title: "Mới thêm gần đây", favoritesOnly: false)
                completion()
            }
        }

        let playlistsItem = CPListItem(
            text: "Playlist của tôi",
            detailText: "Danh sách phát đã tạo"
        )
        playlistsItem.handler = { [weak self] _, completion in
            Task { @MainActor in
                self?.pushPlaylistsList()
                completion()
            }
        }

        let section = CPListSection(items: [favoritesItem, recentItem, playlistsItem])
        let listTemplate = CPListTemplate(title: "Sonara", sections: [section])
        interfaceController.setRootTemplate(listTemplate, animated: true, completion: nil)
    }

    @MainActor
    private func pushTrackList(title: String, favoritesOnly: Bool) {
        guard let controller = SonaraAppBridge.sharedPlayer, let ic = interfaceController else { return }
        let source = favoritesOnly
            ? controller.libraryTracks.filter(\.isFavorite)
            : controller.libraryTracks
        let playable = source.filter { $0.status == "ready" || controller.downloadedTrackIds.contains($0.id) }

        let items = playable.prefix(40).map { track -> CPListItem in
            let item = CPListItem(text: track.title, detailText: track.artistSubtitle)
            item.handler = { _, done in
                Task { @MainActor in
                    await controller.play(track: track, in: playable)
                    ic.pushTemplate(CPNowPlayingTemplate.shared, animated: true, completion: nil)
                    done()
                }
            }
            return item
        }

        let template = CPListTemplate(title: title, sections: [CPListSection(items: items)])
        ic.pushTemplate(template, animated: true, completion: nil)
    }

    @MainActor
    private func pushPlaylistsList() {
        guard let controller = SonaraAppBridge.sharedPlayer, let ic = interfaceController else { return }
        let items = controller.playlists.prefix(24).map { pl -> CPListItem in
            let item = CPListItem(text: pl.title, detailText: "\(pl.trackCount) bài hát")
            item.handler = { _, done in
                Task { @MainActor in
                    await controller.loadPlaylistDetail(pl.id)
                    let tracks = controller.selectedPlaylistDetail?.tracks ?? []
                    if let first = tracks.first {
                        await controller.play(track: first, in: tracks)
                        ic.pushTemplate(CPNowPlayingTemplate.shared, animated: true, completion: nil)
                    }
                    done()
                }
            }
            return item
        }
        let template = CPListTemplate(title: "Playlist của tôi", sections: [CPListSection(items: items)])
        ic.pushTemplate(template, animated: true, completion: nil)
    }
}
#endif
