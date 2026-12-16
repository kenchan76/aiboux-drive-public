import CoreLocation
import CoreMotion
import Foundation
import JavaScriptCore
import SwiftUI

enum RecordMode: String, CaseIterable, Codable, Identifiable {
    case off, hours, allDay
    var id: String { rawValue }
    var title: String {
        switch self { case .off: "オフ"; case .hours: "勤務時間のみ"; case .allDay: "時間制限なし" }
    }
}
enum TripCategory: String, CaseIterable, Codable, Identifiable {
    case pending, business, commute, personal
    var id: String { rawValue }
    var title: String {
        switch self { case .pending: "未分類"; case .business: "業務"; case .commute: "通勤"; case .personal: "私用" }
    }
    var symbol: String {
        switch self { case .pending: "questionmark.circle"; case .business: "briefcase"; case .commute: "house.and.flag"; case .personal: "person" }
    }
}
enum Rounding: String, CaseIterable, Codable, Identifiable {
    case nearest, down, up
    var id: String { rawValue }
    var title: String { switch self { case .nearest: "四捨五入"; case .down: "切り捨て"; case .up: "切り上げ" } }
}

struct DriveSettings: Codable, Equatable {
    var mode: RecordMode = .off
    var start = 540
    var end = 1080
    var weekdays = 62 // bit 0 = Sunday; Monday through Friday are on
    var rateText = ""
    var rateIntroDismissed: Bool? = nil
    var rounding: Rounding = .nearest
    var closingDay: Int? = nil // nil = 月末; optional for existing on-device saves
    var appearance: String? = nil // defaults to the device appearance
    var closingLockPrompt: Bool? = nil // nil is off; keep earlier files readable
}
struct RoutePoint: Codable {
    let lat: Double, lon: Double, t: Double, acc: Double, speed: Double
    var part: Int = 0
    init(_ location: CLLocation) {
        lat = location.coordinate.latitude; lon = location.coordinate.longitude
        t = location.timestamp.timeIntervalSince1970 * 1000
        acc = location.horizontalAccuracy; speed = location.speed.isFinite ? location.speed : -1
    }
    var js: [String: Double] { ["lat":lat,"lon":lon,"t":t,"acc":acc,"speed":speed] }
    var coordinate: CLLocationCoordinate2D { .init(latitude: lat, longitude: lon) }
}
struct Trip: Codable, Identifiable {
    var id = UUID()
    var start: Date
    var end: Date
    var meters: Int
    var category: TripCategory = .pending
    var car = ""
    var purpose = ""
    var origin: String? = nil
    var destination: String? = nil
    var limited = false
    var route: [RoutePoint] = []
    var originAddress: String? = nil
    var destinationAddress: String? = nil
    var originAddressLabel: String? { originAddress?.trimmingCharacters(in: .whitespacesAndNewlines).nonEmpty }
    var destinationAddressLabel: String? { destinationAddress?.trimmingCharacters(in: .whitespacesAndNewlines).nonEmpty }
    var originTitle: String { origin?.nonEmpty ?? originAddressLabel ?? "地点名未設定" }
    var destinationTitle: String { destination?.nonEmpty ?? destinationAddressLabel ?? "地点名未設定" }
    var workbookRow: [String: Any] {
        ["start":start.timeIntervalSince1970*1000, "end":end.timeIntervalSince1970*1000,
         "meters":meters, "category":category.rawValue, "car":car, "purpose":purpose, "origin": origin ?? "", "destination":destination ?? "", "limited":limited]
    }
}
struct LockPeriod: Codable, Equatable, Identifiable {
    let month: String
    let first: Date
    let end: Date
    var last: Date { end.addingTimeInterval(-1) }
    var id: String { String(Int64(first.timeIntervalSince1970*1000)) + ":" + String(Int64(end.timeIntervalSince1970*1000)) }
    var title: String { LocalClock.text(first, "yyyy/M/d") + "〜" + LocalClock.text(last, "yyyy/M/d") }
    var js: [String: Any] { ["month":month,"first":first.timeIntervalSince1970*1000,"end":end.timeIntervalSince1970*1000] }
    func covers(_ date: Date) -> Bool { date >= first && date < end }
}
enum LockAction: String, Codable {
    case lock, unlock
    var title: String { self == .lock ? "ロック" : "解除" }
}
struct LockEvent: Codable, Identifiable {
    var id = UUID()
    let action: LockAction
    let period: LockPeriod
    let at: Date
    var js: [String:Any] { ["action":action.rawValue,"period":period.js,"at":at.timeIntervalSince1970*1000] }
}
struct LockInfo {
    let status: String
    let count: Int
    let pending: Int
}
private struct SavedState: Codable {
    var version = 1
    var settings = DriveSettings()
    var trips: [Trip] = []
    var interrupted: Trip?
    var lockEvents: [LockEvent]? = nil
    var lastLockOffer: String? = nil
    var offeredLockIDs: [String]? = nil
}
private struct ActiveTrip {
    var id = UUID()
    var key: String
    var route: [RoutePoint] = []
    var part = 0
    var meters = 0.0
    var lastSeen = 0.0
    var lastReliable = 0.0
    var limited = false
    var lastMotion: Date = .now
    var lastWrite: Date = .distantPast
    var trip: Trip? {
        guard let first = route.first, let last = route.last, meters >= 20, meters <= 1e9 else { return nil }
        return Trip(id: id, start: Date(timeIntervalSince1970: first.t/1000),
                    end: Date(timeIntervalSince1970: last.t/1000), meters: Int(meters.rounded()),
                    limited: limited, route: route)
    }
}

enum LocalClock {
    static let zone = TimeZone(secondsFromGMT: 32400)!
    static var calendar: Calendar {
        var cal = Calendar(identifier: .gregorian); cal.timeZone = zone; return cal
    }
    static var monthStart: Date { startOfMonth(.now) }
    static var today: Date { calendar.startOfDay(for: .now) }
    static func startOfMonth(_ date: Date) -> Date {
        calendar.dateInterval(of: .month, for: date)?.start ?? calendar.startOfDay(for: date)
    }
    static func shiftMonth(_ date: Date, _ by: Int) -> Date {
        calendar.date(byAdding: .month, value: by, to: startOfMonth(date)) ?? startOfMonth(date)
    }
    static func endOfMonthInclusive(_ date: Date) -> Date {
        calendar.date(byAdding: .day, value: -1, to: shiftMonth(date,1)) ?? startOfMonth(date)
    }
    static func minute(_ t: Date) -> Int {
        let c = calendar.dateComponents([.hour, .minute], from: t)
        return (c.hour ?? 0) * 60 + (c.minute ?? 0)
    }
    static func time(_ value: Int) -> Date {
        calendar.date(bySettingHour: value/60, minute: value%60, second: 0, of: .now) ?? .now
    }
    static func text(_ date: Date, _ format: String) -> String {
        let f = DateFormatter(); f.timeZone = zone; f.locale = Locale(identifier: "ja_JP")
        f.calendar = calendar; f.dateFormat = format; return f.string(from: date)
    }
}

struct DaySummary: Decodable, Identifiable {
    let day: Int
    let key: String
    let meters: Int
    let count: Int
    let pending: Int
    let parts: [String: Int]
    var id: String { key }
}
struct WeekSummary: Decodable, Identifiable {
    let index: Int
    let first: Int
    let last: Int
    let focus: Int
    let meters: Int
    let parts: [String: Int]
    var id: Int { index }
}
struct CalendarSummary: Decodable {
    let weekday: Int
    let days: [DaySummary]
    let weeks: [WeekSummary]
    let meters: Int
}

@MainActor
final class DriveModel: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published private(set) var settings = DriveSettings()
    @Published private(set) var trips: [Trip] = []
    @Published private(set) var status = "記録はオフ"
    @Published private(set) var manual = false
    @Published private(set) var recording = false
    @Published private(set) var waitingForManualPermission = false
    @Published private(set) var hasRecordedLocation = false
    @Published private(set) var canWrite = true
    @Published private(set) var liveMeters = 0
    @Published private(set) var authorization: CLAuthorizationStatus = .notDetermined
    @Published private(set) var lockEvents: [LockEvent] = []
    @Published var offeredLock: LockPeriod?
    private var offeredLockIDs: Set<String> = []
    @Published private(set) var issue: String?
    private let location = CLLocationManager()
    private let activity = CMMotionActivityManager()
    private var automotive = false
    private var motionRunning = false
    private var significantRunning = false
    private var preciseRunning = false
    private var manualStart: Date?
    private var active: ActiveTrip?
    private var timer: Timer?
    private var stateURL: URL?
    private var jsContext: JSContext?
    private var jsCore: JSValue?

    override init() {
        super.init()
        prepareCore()
        prepareStorage()
        location.activityType = .automotiveNavigation
        location.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
        location.distanceFilter = 12
        location.pausesLocationUpdatesAutomatically = false
        location.showsBackgroundLocationIndicator = true
        authorization = location.authorizationStatus
        location.delegate = self
        sync()
        timer = Timer.scheduledTimer(withTimeInterval: 10, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.sync() }
        }
    }

    private func prepareCore() {
        guard let ctx = JSContext(),
              let url = Bundle.main.url(forResource: "DriveCore", withExtension: "js"),
              let text = try? String(contentsOf: url, encoding: .utf8) else {
            issue = "アプリの設定を読み込めません。再インストール前にサポートにご相談ください。"
            canWrite = false; return
        }
        ctx.evaluateScript(text, withSourceURL: url)
        let core = ctx.objectForKeyedSubscript("DriveCore")
        guard ctx.exception == nil, let core, !core.isUndefined else {
            issue = "距離計算を初期化できません。"; canWrite = false; return
        }
        jsContext = ctx; jsCore = core
    }
    func setIssue(_ msg: String?) { issue = msg }
    private func prepareStorage() {
        do {
            var folder = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
                .appendingPathComponent("AibouxDrive", isDirectory: true)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            var values = URLResourceValues(); values.isExcludedFromBackup = true
            try folder.setResourceValues(values)
            let url = folder.appendingPathComponent("drive-v1.json")
            stateURL = url
            if FileManager.default.fileExists(atPath: url.path) {
                let old = try JSONDecoder().decode(SavedState.self, from: Data(contentsOf: url))
                guard old.version == 1 else { throw CocoaError(.fileReadCorruptFile) }
                settings = old.settings; trips = old.trips
                lockEvents = old.lockEvents ?? []; offeredLockIDs = Set(old.offeredLockIDs ?? [])
                if let former = old.lastLockOffer { offeredLockIDs.insert(former) }
                if var recovered = old.interrupted, !trips.contains(where: { $0.id == recovered.id }), lock(for: recovered.start) == nil {
                    recovered.limited = true; trips.insert(recovered, at: 0); save()
                }
            }
        } catch {
            canWrite = false
            issue = "走行履歴を開けませんでした。履歴は上書きしていません。"
        }
    }
    @discardableResult
    private func save() -> Bool {
        guard canWrite, let url = stateURL else { return false }
        do {
            try JSONEncoder().encode(SavedState(settings: settings, trips: trips, interrupted: active?.trip,
                                                lockEvents: lockEvents, offeredLockIDs: offeredLockIDs.sorted()))
                .write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            return true
        } catch {
            issue = "保存できませんでした。アプリを閉じる前に空き容量などをご確認ください。"
            return false
        }
    }
    func change(_ values: DriveSettings) {
        if values.mode != settings.mode || values.start != settings.start ||
           values.end != settings.end || values.weekdays != settings.weekdays {
            if active?.key != "manual" { finish() }
        }
        let requested = values.mode != .off && settings.mode != values.mode
        settings = values; save(); sync()
        if requested && authorization == .notDetermined { location.requestWhenInUseAuthorization() }
    }
    func enableBackgroundPermission() {
        if authorization == .authorizedWhenInUse { location.requestAlwaysAuthorization() }
        else if authorization == .notDetermined { location.requestWhenInUseAuthorization() }
    }
    func refresh() { sync(); maybeOfferLock() }
    func startManual() {
        guard canWrite else { return }
        switch authorization {
        case .notDetermined:
            guard !waitingForManualPermission else { return }
            waitingForManualPermission = true
            location.requestWhenInUseAuthorization()
        case .authorizedAlways, .authorizedWhenInUse:
            if location.accuracyAuthorization != .fullAccuracy {
                issue = "設定で「正確な位置情報」をオンにしてください。"; return
            }
            finish(); manual = true; manualStart = .now; active = ActiveTrip(key: "manual")
            sync()
        case .denied, .restricted:
            issue = "iPhoneの設定でAIBOUX Driveの位置情報を許可してください。"
        @unknown default: issue = "位置情報を取得できません。"
        }
    }
    func stopManual() {
        manual = false; manualStart = nil; finish(); sync()
    }
    var autoAvailable: Bool {
        canWrite && authorization == .authorizedAlways && location.accuracyAuthorization == .fullAccuracy &&
          CMMotionActivityManager.isActivityAvailable() &&
          CMMotionActivityManager.authorizationStatus() != .denied && CMMotionActivityManager.authorizationStatus() != .restricted
    }
    func parseRate(_ input: String) -> Int? {
        guard let v = jsCore?.invokeMethod("parseRate", withArguments: [input]), v.isNumber else { return nil }
        return Int(v.toInt32())
    }
    var rate: Int? { parseRate(settings.rateText) }
    @discardableResult
    func saveRate(_ input: String) -> Bool {
        let value = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard parseRate(value) != nil else { return false }
        let old = settings
        settings.rateText = value; settings.rateIntroDismissed = true
        guard save() else { settings = old; return false }
        return true
    }
    func dismissRateIntro() {
        let old = settings
        settings.rateIntroDismissed = true
        if !save() { settings = old }
    }
    func estimate(_ meters: Int) -> Int? {
        guard let rate, let val = jsCore?.invokeMethod("yenFor", withArguments: [meters, rate, settings.rounding.rawValue]),
              val.isNumber else { return nil }
        return Int(val.toDouble())
    }
    @discardableResult
    func updateTrip(_ revised: Trip) -> Bool {
        guard canWrite, let i = trips.firstIndex(where: { $0.id == revised.id }) else { return false }
        if lock(for: trips[i].start) != nil {
            issue = "この走行はロックされています。編集するには記録ロックを解除してください。"; return false
        }
        let old = trips[i]
        trips[i] = revised
        guard save() else { trips[i] = old; return false }
        return true
    }
    @discardableResult
    func deleteTrip(_ id: UUID) -> Bool {
        guard canWrite, let trip = trips.first(where: { $0.id == id }) else { return false }
        guard lock(for: trip.start) == nil else { issue = "ロック中の走行は削除できません。"; return false }
        let old = trips
        trips.removeAll { $0.id == id }
        guard save() else { trips = old; return false }
        return true
    }
    func deleteAll() {
        guard activeLocks.isEmpty else { issue = "ロック中の走行があります。まとめて削除するには、記録ロックを解除してください。"; return }
        let stop = DriveSettings(mode: .off, start: settings.start, end: settings.end, weekdays: settings.weekdays,
                                 rateText: settings.rateText, rateIntroDismissed: settings.rateIntroDismissed, rounding: settings.rounding, closingDay: settings.closingDay, appearance: settings.appearance, closingLockPrompt: settings.closingLockPrompt)
        manual = false; manualStart = nil; active = nil; recording = false; hasRecordedLocation = false; liveMeters = 0
        trips.removeAll(); change(stop); sync()
    }
    private func window(_ at: Date) -> String? {
        jsCore?.invokeMethod("scheduleKey", withArguments: [at.timeIntervalSince1970*1000,
                       settings.mode.rawValue, settings.start, settings.end, settings.weekdays])?.toStringUnlessNull
    }
    private func sync(now: Date = .now) {
        let autoOn = settings.mode != .off && autoAvailable
        if autoOn && !motionRunning {
            motionRunning = true
            activity.startActivityUpdates(to: OperationQueue.main) { [weak self] result in
                let driving = result.map { $0.automotive && $0.confidence != .low } ?? false
                Task { @MainActor in
                    self?.automotive = driving; self?.sync()
                }
            }
        } else if !autoOn && motionRunning {
            activity.stopActivityUpdates(); automotive = false; motionRunning = false
        }
        if autoOn && !significantRunning && CLLocationManager.significantLocationChangeMonitoringAvailable() {
            location.startMonitoringSignificantLocationChanges(); significantRunning = true
        } else if !autoOn && significantRunning {
            location.stopMonitoringSignificantLocationChanges(); significantRunning = false
        }

        let key = autoOn ? window(now) : nil
        if let trip = active, trip.key != "manual", trip.key != key || now.timeIntervalSince(trip.lastMotion) >= 180 {
            finish()
        }
        let manualAuthorized = manual && (authorization == .authorizedAlways || authorization == .authorizedWhenInUse)
            && location.accuracyAuthorization == .fullAccuracy && canWrite
        if manual && !manualAuthorized { manual = false; manualStart = nil; active?.limited = true; finish() }
        let needsGPS = manualAuthorized || (key != nil && (automotive || active != nil))
        if needsGPS && !preciseRunning {
            location.allowsBackgroundLocationUpdates = true
            location.startUpdatingLocation(); preciseRunning = true
        } else if !needsGPS && preciseRunning {
            location.stopUpdatingLocation(); location.allowsBackgroundLocationUpdates = false; preciseRunning = false
        }
        recording = active != nil
        hasRecordedLocation = active?.route.isEmpty == false
        if !canWrite { status = "走行履歴を保存できません" }
        else if manual { status = "手動記録中" }
        else if active != nil { status = "自動記録中" }
        else if settings.mode == .off { status = "自動記録はオフ" }
        else if authorization != .authorizedAlways { status = "自動記録には位置情報の「常に許可」が必要です" }
        else if !autoAvailable { status = "正確な位置情報とモーションの許可を確認してください" }
        else if key == nil { status = "勤務時間外・記録しません" }
        else { status = "運転を検知すると記録します" }
    }
    private func finish() {
        guard let state = active else { return }
        active = nil; liveMeters = 0; recording = false; hasRecordedLocation = false
        if let trip = state.trip, lock(for: trip.start) == nil { trips.insert(trip, at: 0) }
        save()
    }
    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        Task { @MainActor in
            self.authorization = self.location.authorizationStatus
            if self.waitingForManualPermission && self.authorization != .notDetermined {
                self.waitingForManualPermission = false
                self.startManual()
            }
            self.sync()
        }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        let code = (error as? CLError)?.code
        Task { @MainActor in
            if code == .locationUnknown { self.active?.limited = true }
            if code == .denied {
                self.authorization = self.location.authorizationStatus
                self.manual = false; self.manualStart = nil
                self.active?.limited = true
                self.finish()
            }
            self.sync()
        }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        let feedback = locations.map(RoutePoint.init).sorted { $0.t < $1.t }
        Task { @MainActor in self.consume(feedback) }
    }
    private func consume(_ points: [RoutePoint]) {
        let now = Date()
        let ms = now.timeIntervalSince1970 * 1000
        let authorized = location.authorizationStatus == .authorizedAlways || location.authorizationStatus == .authorizedWhenInUse
        let precise = location.accuracyAuthorization == .fullAccuracy
        guard canWrite else { sync(now: now); return }
        for var p in points {
            let when = Date(timeIntervalSince1970: p.t/1000)
            let event: [String: Any] = ["now":ms, "manual":manual, "automotive":automotive, "point":p.js]
            let state: [String: Any] = ["key":active.map { $0.key as Any } ?? NSNull(), "lastSeen":active?.lastSeen ?? 0,
                                        "manualStart":manualStart.map { ($0.timeIntervalSince1970 * 1000) as Any } ?? NSNull()]
            let rules: [String: Any] = ["locationAuthorized":authorized, "precise":precise, "autoReady":autoAvailable,
                                        "mode":settings.mode.rawValue, "start":settings.start, "end":settings.end, "days":settings.weekdays]
            guard let decision = jsCore?.invokeMethod("planSample", withArguments: [event, state, rules]) else { continue }
            if decision.forProperty("finish")?.toBool() == true {
                if !authorized || !precise { active?.limited = true }
                finish()
            }
            guard decision.forProperty("accept")?.toBool() == true else { continue }
            if decision.forProperty("start")?.toBool() == true, let key = decision.forProperty("key")?.toStringUnlessNull {
                active = ActiveTrip(key: key)
            }
            guard var trip = active else { continue }
            let baseline: Any = trip.route.last.map { $0.js as Any } ?? NSNull()
            guard let result = jsCore?.invokeMethod("segment", withArguments: [baseline,p.js,trip.lastReliable]),
                  let kind = result.forProperty("kind")?.toString() else { continue }
            trip.lastSeen = p.t
            if kind != "ignore" { trip.lastReliable = p.t }
            switch kind {
            case "move":
                trip.meters += result.forProperty("m")?.toDouble() ?? 0
                trip.lastMotion = when; p.part = trip.part; trip.route.append(p)
            case "start":
                trip.lastMotion = when; p.part = trip.part; trip.route.append(p)
            case "gap":
                trip.part += 1; p.part = trip.part; trip.route.append(p)
                trip.limited = true; trip.lastMotion = when
            default: break
            }
            let checkpoint = now.timeIntervalSince(trip.lastWrite) >= 30 && trip.trip != nil
            if checkpoint { trip.lastWrite = now }
            active = trip; liveMeters = Int(trip.meters.rounded())
            if checkpoint { save() }
        }
        sync(now: now)
    }

    var activeLocks: [LockPeriod] {
        var events: [String: LockPeriod] = [:]
        for event in lockEvents {
            switch event.action {
            case .lock: events[event.period.id] = event.period
            case .unlock: events.removeValue(forKey: event.period.id)
            }
        }
        return events.values.sorted { $0.first < $1.first }
    }
    func lock(for date: Date) -> LockPeriod? { activeLocks.first { $0.covers(date) } }
    private var jsClosing: Any { settings.closingDay.map { $0 as Any } ?? NSNull() }
    private func parseLock(_ value: JSValue?) -> LockPeriod? {
        guard let value, !value.isNull, !value.isUndefined,
              let month = value.forProperty("month")?.toStringUnlessNull,
              let first = value.forProperty("first"), first.isNumber,
              let end = value.forProperty("end"), end.isNumber else { return nil }
        return LockPeriod(month: month, first: Date(timeIntervalSince1970: first.toDouble()/1000),
                          end: Date(timeIntervalSince1970: end.toDouble()/1000))
    }
    func lockPeriod(for month: Date) -> LockPeriod? {
        parseLock(jsCore?.invokeMethod("closingPeriod", withArguments: [LocalClock.text(month, "yyyy-MM"), jsClosing]))
    }
    func lockInfo(_ period: LockPeriod, now: Date = .now) -> LockInfo {
        let activeStart: Any = active?.route.first.map { $0.t as Any } ??
          manualStart.map { ($0.timeIntervalSince1970 * 1000) as Any } ?? NSNull()
        guard canWrite, let value = jsCore?.invokeMethod("assessLock",
            withArguments: [period.js, now.timeIntervalSince1970*1000,
                            trips.map(\.workbookRow), lockEvents.map(\.js), activeStart]),
              let status = value.forProperty("status")?.toStringUnlessNull else {
            return LockInfo(status: "invalid", count: 0, pending: 0)
        }
        return LockInfo(status: status, count: Int(value.forProperty("count")?.toInt32() ?? 0),
                        pending: Int(value.forProperty("pending")?.toInt32() ?? 0))
    }
    func maybeOfferLock(now: Date = .now) {
        guard settings.closingLockPrompt == true, offeredLock == nil,
              let period = parseLock(jsCore?.invokeMethod("pastClose", withArguments: [now.timeIntervalSince1970*1000,jsClosing])),
              !offeredLockIDs.contains(period.id), lockInfo(period, now: now).status == "ready" else { return }
        // Remember the offer, not an approval. A dismissed offer never locks.
        offeredLockIDs.insert(period.id)
        guard save() else { offeredLockIDs.remove(period.id); return }
        offeredLock = period
    }
    func lockPeriod(_ period: LockPeriod) {
        guard canWrite, lockInfo(period).status == "ready" else {
            issue = "この期間はロックできません。締め日・記録中の走行・既存のロックを確認してください。"; return
        }
        lockEvents.append(LockEvent(action: .lock, period: period, at: .now))
        if !save() { lockEvents.removeLast() }
    }
    func unlockPeriod(_ period: LockPeriod) {
        guard canWrite, activeLocks.contains(where: { $0.id == period.id }) else { return }
        lockEvents.append(LockEvent(action: .unlock, period: period, at: .now))
        if !save() { lockEvents.removeLast() }
    }

    func calendarSummary(_ month: Date) -> CalendarSummary? {
        guard let r = jsCore?.invokeMethod("calendarDays", withArguments: [
            LocalClock.text(month, "yyyy-MM"), trips.map(\.workbookRow)]),
              let dict = r.toDictionary(),
              let json = try? JSONSerialization.data(withJSONObject: dict) else { return nil }
        return try? JSONDecoder().decode(CalendarSummary.self, from: json)
    }
    func closingPeriod(for month: Date) -> (start: Date, last: Date, clamped: Bool)? {
        let day: Any = settings.closingDay.map { $0 as Any } ?? NSNull()
        guard let p = jsCore?.invokeMethod("closingPeriod", withArguments: [LocalClock.text(month, "yyyy-MM"), day]),
              !p.isNull, !p.isUndefined,
              let first = p.forProperty("first"), first.isNumber,
              let last = p.forProperty("last"), last.isNumber else { return nil }
        return (Date(timeIntervalSince1970: first.toDouble()/1000), Date(timeIntervalSince1970: last.toDouble()/1000),
                p.forProperty("clamped")?.toBool() ?? false)
    }
    func closingPeriod(containing date: Date) -> (start: Date, last: Date)? {
        guard let p = jsCore?.invokeMethod("closingPeriodContaining", withArguments: [date.timeIntervalSince1970*1000, jsClosing]),
              !p.isNull, let first = p.forProperty("first"), first.isNumber,
              let last = p.forProperty("last"), last.isNumber else { return nil }
        return (Date(timeIntervalSince1970: first.toDouble()/1000),Date(timeIntervalSince1970: last.toDouble()/1000))
    }
    func settlement(start: Date, through: Date) -> (meters: Int, amount: Int?)? {
        let first = LocalClock.calendar.startOfDay(for: start)
        guard let end = LocalClock.calendar.date(byAdding: .day, value: 1, to: LocalClock.calendar.startOfDay(for: through)), first < end,
              let val = jsCore?.invokeMethod("settlementSummary", withArguments: [
                trips.map(\.workbookRow),first.timeIntervalSince1970*1000,end.timeIntervalSince1970*1000,
                rate.map { $0 as Any } ?? NSNull(),settings.rounding.rawValue]),
              let meters = val.forProperty("meters"), meters.isNumber else { return nil }
        let amount = val.forProperty("amount")
        return (Int(meters.toDouble()), amount?.isNumber == true ? amount.map { Int($0.toDouble()) } : nil)
    }
    func reportSummary(start: Date, through: Date) -> (Int, Int, Int)? {
        guard let end = LocalClock.calendar.date(byAdding: .day, value: 1, to: LocalClock.calendar.startOfDay(for: through)), let rate else { return nil }
        let first = LocalClock.calendar.startOfDay(for: start)
        jsContext?.exception = nil
        guard first < end, let val = jsCore?.invokeMethod("report",
            withArguments: [trips.map(\.workbookRow),first.timeIntervalSince1970*1000,end.timeIntervalSince1970*1000,rate,settings.rounding.rawValue]),
            !val.isUndefined, let rows = val.forProperty("rows") else { return nil }
        return (Int(rows.forProperty("length")?.toInt32() ?? 0),
                Int(val.forProperty("meters")?.toDouble() ?? 0), Int(val.forProperty("amount")?.toDouble() ?? 0))
    }
    func workbook(start: Date, through: Date) -> Data? {
        guard let end = LocalClock.calendar.date(byAdding: .day, value: 1, to: LocalClock.calendar.startOfDay(for: through)), let rate else { return nil }
        let first = LocalClock.calendar.startOfDay(for: start)
        guard first < end else { return nil }
        jsContext?.exception = nil
        let result = jsCore?.invokeMethod("workbookBase64", withArguments: [
            trips.map(\.workbookRow),first.timeIntervalSince1970*1000,end.timeIntervalSince1970*1000,rate,settings.rounding.rawValue
        ])
        guard jsContext?.exception == nil, let b64 = result?.toStringUnlessNull else { return nil }
        return Data(base64Encoded: b64)
    }
}
private extension JSValue {
    var toStringUnlessNull: String? { isNull || isUndefined ? nil : toString() }
}

private extension String { var nonEmpty: String? { isEmpty ? nil : self } }
