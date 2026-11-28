#if canImport(XCTest)
import AudioEngineKit
import Foundation
import MusicAPI
import OfflineStoreKit
import XCTest

final class PersonalMusicKitTests: XCTestCase {
    func testLrcBinarySearch() {
        let lines = LRCParser.parse("[00:05.25] Line 1\n[00:11.80] Line 2")
        XCTAssertEqual(lines.count, 2)
        XCTAssertEqual(LRCParser.activeLineIndex(in: lines, atMs: 8_400), 0)
    }
}
#endif
