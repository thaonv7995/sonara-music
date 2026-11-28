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
        let libraryItem = CPListItem(
            text: "Bài hát đã thích",
            detailText: "Phát trực tuyến chuẩn Apple CMAF / Offline"
        )
        let mixesItem = CPListItem(
            text: "AI Harmonic DJ Mixes",
            detailText: "Phối nhạc tự động theo nhịp BPM"
        )
        let section = CPListSection(items: [libraryItem, mixesItem])
        let listTemplate = CPListTemplate(title: "Personal Music", sections: [section])
        interfaceController.setRootTemplate(listTemplate, animated: true, completion: nil)
    }
}
#endif
