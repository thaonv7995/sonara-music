import Foundation
import MusicAPI

/// Millisecond-accurate Synced LRC Parser & O(log n) Binary-Search Active Line Resolver
/// powering the Apple Music-style Sing Lyrics sheet on iOS 18.
public enum LRCParser {
    public static func parse(_ rawLRC: String) -> [LyricLine] {
        var parsedLines: [LyricLine] = []
        let pattern = #"\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]"#
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return [] }

        for rawLine in rawLRC.components(separatedBy: .newlines) {
            let trimmed = rawLine.trimmingCharacters(in: .whitespaces)
            guard !trimmed.isEmpty else { continue }
            let nsRange = NSRange(trimmed.startIndex ..< trimmed.endIndex, in: trimmed)
            let matches = regex.matches(in: trimmed, range: nsRange)
            guard !matches.isEmpty else { continue }

            let lyricText = regex
                .stringByReplacingMatches(in: trimmed, range: nsRange, withTemplate: "")
                .trimmingCharacters(in: .whitespaces)

            for match in matches {
                guard let minRange = Range(match.range(at: 1), in: trimmed),
                      let secRange = Range(match.range(at: 2), in: trimmed)
                else { continue }

                let minutes = Int(trimmed[minRange]) ?? 0
                let seconds = Int(trimmed[secRange]) ?? 0
                var fractionMs = 0

                if match.range(at: 3).location != NSNotFound,
                   let fracRange = Range(match.range(at: 3), in: trimmed)
                {
                    let fracStr = String(trimmed[fracRange])
                    switch fracStr.count {
                    case 1: fractionMs = (Int(fracStr) ?? 0) * 100
                    case 2: fractionMs = (Int(fracStr) ?? 0) * 10
                    default: fractionMs = Int(fracStr.prefix(3)) ?? 0
                    }
                }

                let totalMs = minutes * 60_000 + seconds * 1_000 + fractionMs
                parsedLines.append(LyricLine(timeMs: totalMs, text: lyricText))
            }
        }

        return parsedLines.sorted { $0.timeMs < $1.timeMs }
    }

    /// Binary search lookup returning active line index at `positionMs` in O(log n).
    public static func activeLineIndex(in lines: [LyricLine], atMs positionMs: Int) -> Int? {
        guard let first = lines.first, positionMs >= first.timeMs else { return nil }
        var low = 0
        var high = lines.count - 1
        var best = 0

        while low <= high {
            let mid = (low + high) / 2
            if lines[mid].timeMs <= positionMs {
                best = mid
                low = mid + 1
            } else {
                high = mid - 1
            }
        }
        return best
    }
}
