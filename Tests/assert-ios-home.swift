import Darwin
import Foundation
import Vision

// Validate the actual pixels from the clean Simulator's first screen.
// Capture either clean startup or a labeled disposable Simulator fixture; no user history.
guard (2...3).contains(CommandLine.arguments.count) else {
    fputs("Expected a Simulator screenshot path.\n", stderr)
    exit(2)
}
func normalized(_ text: String) -> String {
    let compact = text.precomposedStringWithCompatibilityMapping.lowercased()
    return String(String.UnicodeScalarView(compact.unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) }))
}
let source = URL(fileURLWithPath: CommandLine.arguments[1])
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.revision = VNRecognizeTextRequestRevision3
request.recognitionLanguages = ["ja-JP", "en-US"]
request.usesLanguageCorrection = true
do {
    try VNImageRequestHandler(url: source, options: [:]).perform([request])
} catch {
    fputs("Reading Simulator screenshot failed: \(error)\n", stderr)
    exit(1)
}
let mode = CommandLine.arguments.count == 3 ? CommandLine.arguments[2] : "home"
// The home has a tab bar; the map sheet does not and its GPS note is in the visible footer.
let minimumY: CGFloat = (mode == "map" || mode == "no-map") ? 0.02 : 0.075
let lines = (request.results ?? []).filter { $0.boundingBox.minY >= minimumY && $0.boundingBox.maxY <= 0.98 }
var text = lines.compactMap { $0.topCandidates(1).first?.string }
if mode == "map" {
    // Give the small on-screen GPS note its own pass, isolated from background street names.
    let footer = VNRecognizeTextRequest()
    footer.recognitionLevel = .accurate
    footer.revision = VNRecognizeTextRequestRevision3
    footer.recognitionLanguages = ["ja-JP"]
    footer.usesLanguageCorrection = true
    footer.regionOfInterest = CGRect(x: 0.02, y: 0.02, width: 0.96, height: 0.15)
    do {
        try VNImageRequestHandler(url: source, options: [:]).perform([footer])
        text.append(contentsOf: (footer.results ?? []).compactMap { $0.topCandidates(1).first?.string })
    } catch {
        fputs("Map footer OCR unavailable: \(error)\n", stderr)
    }
}
let readable = normalized(text.joined(separator: " "))
let goals: [(String, [String])]
switch mode {
case "large":
    goals = [
        ("daily mileage", ["0.00 km"]),
        ("rate setup", ["単価を設定"]),
        ("untruncated start recording button", ["記録を開始"]),
        ("untruncated date weekday", ["（月）", "（火）", "（水）", "（木）", "（金）", "（土）", "（日）"])
    ]
case "record-waiting":
    goals = [("stop action before a valid fix", ["記録を終了"]),
             ("honest waiting state", ["位置情報を取得中"])]
case "record-active":
    goals = [("stop action after a valid simulated fix", ["記録を終了"]),
             ("manual recording status", ["手動記録中"])]
case "record-denied":
    goals = [("application explains denied permission", ["位置情報を許可してください"])]
case "map":
    goals = [
        ("map title", ["走行ルート"]),
        ("reset viewport", ["全体を表示"]),
        ("origin", ["サンプル出発"]),
        ("destination", ["サンプル到着"]),
        ("missing positions notice", ["欠測した区間", "線でつないでいません"])
    ]
case "no-map":
    goals = [("missing-coordinate fallback", ["位置情報のない記録です"]),
             ("history remains available", ["履歴で確認できます"])]
default:
    goals = [
    ("daily mileage", ["0.00 km"]),
    ("daily settlement", ["日別の精算"]),
    ("settlement period", ["締め期間の精算"]),
    ("start recording", ["記録を開始"]),
    ("daily history", ["走行履歴", "この日の走行はありません"])
    ]
}
var missing: [String] = []
for (description, phrases) in goals {
    let found: Bool
    if description == "untruncated date weekday" {
        let textWithPunctuation = text.joined().precomposedStringWithCompatibilityMapping
            .replacingOccurrences(of: #"\s+"#, with: "", options: .regularExpression)
        found = textWithPunctuation.range(of: #"[0-9]{1,2}日\([月火水木金土日]\)"#, options: .regularExpression) != nil
    } else {
        found = phrases.contains { readable.contains(normalized($0)) }
    }
    print("\(found ? "PASS" : "FAIL"): \(mode) screenshot contains \(description)")
    if !found { missing.append(description) }
}
if mode == "record-denied" && readable.contains(normalized("記録を終了")) {
    missing.append("must not show stop after permission is denied")
}
if mode == "record-waiting" && readable.contains(normalized("手動記録中")) {
    missing.append("must not mark the trip active before an accepted fix")
}
if !missing.isEmpty {
    fputs("OCR could not confirm: \(missing.joined(separator: ", "))\n", stderr)
    print("Recognized synthetic text: " + text.joined(separator: " | "))
    exit(1)
}
