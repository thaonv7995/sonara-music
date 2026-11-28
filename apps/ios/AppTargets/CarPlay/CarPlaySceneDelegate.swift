#if canImport(CarPlay)
import CarPlay
import Foundation

/// Native Apple CarPlay Integration (`CPTemplateApplicationSceneDelegate`)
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
        let recentItem = CPListItem(
            text: "Mới thêm gần đây",
            detailText: "Thư viện cá nhân & bản tải ngoại tuyến"
        )
        let playlistsItem = CPListItem(
            text: "Playlist của tôi",
            detailText: "Danh sách phát đã tạo"
        )
        let section = CPListSection(items: [favoritesItem, recentItem, playlistsItem])
        let listTemplate = CPListTemplate(title: "Personal Music", sections: [section])
        interfaceController.setRootTemplate(listTemplate, animated: true, completion: nil)
    }
}
#endif
