import Charts
import CoreLocation
import SwiftUI
import UniformTypeIdentifiers
import UIKit

private func driveAdaptiveColor(light: UInt32, dark: UInt32) -> Color {
    Color(uiColor: UIColor { trait in
        let hex = trait.userInterfaceStyle == .dark ? dark : light
        return UIColor(red: CGFloat((hex >> 16) & 255) / 255,
                       green: CGFloat((hex >> 8) & 255) / 255,
                       blue: CGFloat(hex & 255) / 255, alpha: 1)
    })
}

// Identical category gradients power the chart, legend, and trip badges.
private extension TripCategory {
    var chartPalette: (base: Color, highlight: Color) {
        switch self {
        case .business: (driveAdaptiveColor(light: 0x1665E1, dark: 0x367FFF), driveAdaptiveColor(light: 0x52B6FF, dark: 0x85D4FF))
        case .personal: (driveAdaptiveColor(light: 0xC22494, dark: 0xDE3BBB), driveAdaptiveColor(light: 0xF871D2, dark: 0xFF92E1))
        case .commute: (driveAdaptiveColor(light: 0x069964, dark: 0x08B779), driveAdaptiveColor(light: 0x48EEB0, dark: 0x78FFD0))
        case .pending: (driveAdaptiveColor(light: 0x7C8FAB, dark: 0x8096B6), driveAdaptiveColor(light: 0xC3D1E5, dark: 0xCDDEF6))
        }
    }
    var chartBadge: Color {
        switch self {
        case .business: driveAdaptiveColor(light: 0x1258C5, dark: 0x85D4FF)
        case .personal: driveAdaptiveColor(light: 0xA82979, dark: 0xFF92E1)
        case .commute: driveAdaptiveColor(light: 0x08765E, dark: 0x78FFD0)
        case .pending: driveAdaptiveColor(light: 0x5C6678, dark: 0xCDDEF6)
        }
    }
}

enum DriveAppearance: String, CaseIterable, Identifiable {
    case system, light, dark
    var id: String { rawValue }
    var title: String {
        switch self { case .system: "デバイスに合わせる"; case .light: "ライト"; case .dark: "ダーク" }
    }
    var colorScheme: ColorScheme? {
        switch self { case .system: nil; case .light: .light; case .dark: .dark }
    }
}
@main
@MainActor
struct AibouxDriveApp: App {
    @StateObject private var model = DriveModel()
    @State private var homeMonth = LocalClock.monthStart
    @State private var reportMonth = LocalClock.monthStart
    @Environment(\.scenePhase) private var scenePhase
    var body: some Scene {
        WindowGroup {
            TabView {
                NavigationStack { HomePage(model: model, month: $homeMonth) }
                    .tabItem { Label("走行", systemImage: "car.side.fill") }
                NavigationStack { ReportsPage(model: model, month: $reportMonth) }
                    .tabItem { Label("精算", systemImage: "doc.text.fill") }
                NavigationStack { PreferencesPage(model: model) }
                    .tabItem { Label("設定", systemImage: "gearshape.fill") }
            }
            .tint(Color(uiColor: .systemBlue))
            .preferredColorScheme(model.settings.appearance.flatMap(DriveAppearance.init(rawValue:))?.colorScheme)
            .environment(\.timeZone, LocalClock.zone)
            .environment(\.calendar, LocalClock.calendar)
            .onAppear { model.refresh() }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active { model.refresh() }
            }
            .sheet(item: $model.offeredLock) { p in
                LockDecisionPage(model: model, period: p, action: .lock)
            }
            .alert("走行データ", isPresented: Binding(get: { model.issue != nil },
                                                         set: { if !$0 { model.setIssue(nil) } })) {
                Button("閉じる") { model.setIssue(nil) }
            } message: {
                Text(model.issue ?? "")
            }
        }
    }
}

@MainActor
struct HomePage: View {
    @ObservedObject var model: DriveModel
    @Binding var month: Date
    @State private var selected = LocalClock.today
    @State private var pendingOnly = false
    @State private var showAllTrips = false
    @State private var showRateSetup = false
    @State private var showCalendar = false
    @State private var showChart = false
    @State private var showMapDirectory = false
    @Environment(\.dynamicTypeSize) private var typeSize
    #if DEBUG && targetEnvironment(simulator)
    @State private var smokeRoute: Trip?
    @State private var smokeRecordingStarted = false
    #endif
    private var daily: [Trip] {
        model.trips.filter { LocalClock.calendar.isDate($0.start, inSameDayAs: selected) }
            .sorted { $0.start > $1.start }
    }
    private var visible: [Trip] { pendingOnly ? daily.filter { $0.category == .pending } : daily }
    private var pendingCount: Int { daily.filter { $0.category == .pending }.count }

    var body: some View {
        List {
            Section {
                HomeDaySummary(model: model, day: selected, count: daily.count,
                               meters: daily.reduce(0) { $0 + $1.meters },
                               openCalendar: { showCalendar = true }, openRate: { showRateSetup = true })
            }
            Section {
                if typeSize.isAccessibilitySize {
                    VStack(alignment: .leading, spacing: 5) {
                        recordButton
                        recordStatus
                    }
                    .padding(.vertical, 2)
                } else {
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 10) {
                            recordStatus
                            Spacer(minLength: 0)
                            recordButton
                        }
                        VStack(alignment: .leading, spacing: 6) {
                            recordStatus
                            recordButton
                        }
                    }
                    .padding(.vertical, 2)
                }
            } footer: {
                if model.manual && model.liveMeters == 0 {
                    Text("20 m未満の記録は保存しません。")
                }
            }
            if typeSize.isAccessibilitySize {
                Section { HomeSettlementSummary(model: model, day: selected) }
            }
            historySection
            Section {
                Button {
                    showChart = true
                } label: {
                    LabeledContent {
                        Text(model.calendarSummary(month)?.meters.kmLabel ?? "—").monospacedDigit()
                    } label: {
                        Label(LocalClock.text(month, "M月") + "の走行グラフ", systemImage: "chart.bar.xaxis")
                    }.frame(minHeight: 44)
                }
                .accessibilityHint("週ごとの走行距離と内訳を表示")
            }
        }
        .listStyle(.insetGrouped)
        .listSectionSpacing(.compact)
        .contentMargins(.top, 4, for: .scrollContent)
        .navigationTitle("走行")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { showMapDirectory = true } label: {
                    Image(systemName: "map")
                        .frame(minWidth: 44, minHeight: 44)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel("地図")
                .accessibilityHint("選んだ日の走行をApple地図で見る")
            }
        }
        .sheet(isPresented: $showMapDirectory) {
            NavigationStack {
                TripMapDirectory(trips: daily, day: selected)
                    .toolbar { ToolbarItem(placement: .cancellationAction) { Button("閉じる") { showMapDirectory = false } } }
            }
        }
        #if DEBUG && targetEnvironment(simulator)
        .sheet(item: $smokeRoute) { trip in
            NavigationStack { TripRouteMap(trip: trip) }
        }
        #endif
        .sheet(isPresented: $showRateSetup) { RateSetupPage(model: model) }
        .sheet(isPresented: $showCalendar) { calendarSheet }
        .sheet(isPresented: $showChart) { chartSheet }
        .onChange(of: selected) { _, _ in pendingOnly = false; showAllTrips = false }
        .onAppear {
            alignSelection()
            #if DEBUG && targetEnvironment(simulator)
            if ProcessInfo.processInfo.arguments.contains("--aiboux-smoke-route") {
                smokeRoute = model.trips.first
            }
            if ProcessInfo.processInfo.arguments.contains("--aiboux-smoke-record"), !smokeRecordingStarted {
                smokeRecordingStarted = true
                model.startManual()
            }
            #endif
        }
        .onChange(of: month) { _, _ in alignSelection() }
    }

    private var locationIsBlocked: Bool {
        model.authorization == .denied || model.authorization == .restricted
    }

    private var recordStatusTitle: String {
        if !model.canWrite { return "走行履歴を保存できません" }
        if model.waitingForManualPermission { return "位置情報の許可待ち" }
        if locationIsBlocked { return "位置情報の許可が必要" }
        if model.recording && !model.hasRecordedLocation { return "位置情報を取得中" }
        return model.status
    }

    private var recordStatus: some View {
        HStack(alignment: .center, spacing: 8) {
            Image(systemName: model.recording ? (model.hasRecordedLocation ? "location.fill" : "location") : "location")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(model.hasRecordedLocation
                    ? driveAdaptiveColor(light: 0x08765E, dark: 0x78FFD0)
                    : driveAdaptiveColor(light: 0x164E9C, dark: 0xA9CAFF))
                .frame(width: 30, height: 30)
                .background(model.hasRecordedLocation
                    ? driveAdaptiveColor(light: 0xE3F5EF, dark: 0x10382E)
                    : driveAdaptiveColor(light: 0xEAF2FF, dark: 0x132D4B), in: Circle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text("走行記録").font(.caption.weight(.medium)).foregroundStyle(.secondary)
                Text(recordStatusTitle).font(.subheadline.weight(.semibold))
                    .fixedSize(horizontal: false, vertical: true)
                if model.recording && model.hasRecordedLocation {
                    Text(model.liveMeters.kmLabel).font(.subheadline.weight(.semibold)).monospacedDigit()
                        .foregroundStyle(.secondary)
                }
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .combine)
    }

    private var recordButton: some View {
        let isStopping = model.manual
        let isSwitching = model.recording && !model.manual
        let isWaiting = model.waitingForManualPermission
        let unavailable = !model.canWrite
        let title = unavailable ? "記録できません" :
            (isWaiting ? "許可を確認中" : (isStopping ? "記録を終了" : (isSwitching ? "手動に切り替え" : "記録を開始")))
        return Button {
            if isStopping { model.stopManual() } else { model.startManual() }
        } label: {
            HStack(spacing: 8) {
                if isWaiting {
                    ProgressView().controlSize(.small).tint(.primary)
                        .frame(width: 24, height: 24)
                        .accessibilityHidden(true)
                } else {
                    Image(systemName: unavailable ? "lock.fill" : (isStopping ? "stop.fill" : (isSwitching ? "arrow.left.arrow.right" : "play.fill")))
                        .font(.system(.footnote, weight: .semibold))
                        .frame(width: 24, height: 24)
                        .background(unavailable ? Color.primary.opacity(0.07) : Color.white.opacity(0.17), in: Circle())
                        .accessibilityHidden(true)
                }
                Text(title).font(.subheadline.weight(.semibold))
                    .lineLimit(nil).fixedSize(horizontal: false, vertical: true)
            }
        }
        .buttonStyle(DriveRecordActionStyle(stopping: isStopping))
        .disabled(isWaiting || unavailable)
        .accessibilityLabel(unavailable || isWaiting ? title :
            (isStopping ? "手動記録を終了" : (isSwitching ? "手動記録に切り替え" : "手動で記録を開始")))
    }

    private var historySection: some View {
        Section {
            if visible.isEmpty {
                VStack(alignment: .leading, spacing: 2) {
                    Text(pendingOnly ? "この日に未分類の走行はありません" : "この日の走行はありません")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                    if !pendingOnly, !model.trips.isEmpty, let newest = model.trips.map(\.start).max() {
                        Button("最新の走行日へ") {
                            month = LocalClock.startOfMonth(newest)
                            selected = LocalClock.calendar.startOfDay(for: newest)
                        }.frame(minHeight: 44).buttonStyle(.borderless)
                    }
                }
                .frame(minHeight: 24, alignment: .leading)
            } else {
                ForEach(showAllTrips ? visible : Array(visible.prefix(3))) { trip in
                    NavigationLink {
                        TripPage(model: model, trip: trip)
                    } label: {
                        TripRow(trip: trip)
                    }
                }
                if !showAllTrips && visible.count > 3 {
                    Button("この日の履歴をすべて表示（\(visible.count)件）") { showAllTrips = true }
                        .frame(minHeight: 44)
                }
            }
        } header: {
            if pendingOnly || pendingCount > 0 {
                ViewThatFits(in: .horizontal) {
                    HStack {
                        Text("走行履歴")
                        Spacer(minLength: 8)
                        pendingButton
                    }
                    VStack(alignment: .leading, spacing: 2) {
                        Text("走行履歴")
                        pendingButton
                    }
                }
                .textCase(nil)
            } else {
                Text("走行履歴").textCase(nil)
            }
        }
    }

    private var pendingButton: some View {
        Button(pendingOnly ? "すべて表示" : "未分類 \(pendingCount)件") {
            pendingOnly.toggle()
            showAllTrips = false
        }
        .buttonStyle(.borderless)
        .font(.subheadline.weight(.semibold))
        .frame(minHeight: 44)
    }

    private var calendarSheet: some View {
        NavigationStack {
            ScrollView {
                DriveCalendar(month: $month, selected: $selected, summary: model.calendarSummary(month))
                    .padding(.horizontal, 10).padding(.bottom, 12)
            }
            .navigationTitle("走行カレンダー").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("完了") { showCalendar = false } } }
        }
    }

    private var chartSheet: some View {
        NavigationStack {
            List {
                if let summary = model.calendarSummary(month) {
                    Section { DistanceChart(month: month, selected: $selected, summary: summary) }
                }
            }
            .listStyle(.insetGrouped).listSectionSpacing(.compact)
            .navigationTitle("走行グラフ").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("完了") { showChart = false } } }
        }
    }

    private func alignSelection() {
        if !LocalClock.calendar.isDate(selected, equalTo: month, toGranularity: .month) {
            selected = LocalClock.calendar.isDate(.now, equalTo: month, toGranularity: .month) ? LocalClock.today : month
        }
    }
}

private struct DriveRecordActionStyle: ButtonStyle {
    let stopping: Bool
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
        let top = stopping ? driveAdaptiveColor(light: 0xD9118D, dark: 0xDB0F8C) :
            driveAdaptiveColor(light: 0x0069FF, dark: 0x0C63FF)
        let bottom = stopping ? driveAdaptiveColor(light: 0xBB1D8B, dark: 0xB81C87) :
            driveAdaptiveColor(light: 0x2656F5, dark: 0x2456F6)
        configuration.label
            .foregroundStyle(isEnabled ? Color.white : Color.primary)
            .padding(.horizontal, 13)
            .padding(.vertical, 7)
            .frame(minWidth: 44, minHeight: 52)
            .background {
                if isEnabled {
                    shape.fill(LinearGradient(colors: [top, bottom],
                                              startPoint: .topLeading, endPoint: .bottomTrailing))
                } else {
                    shape.fill(Color(uiColor: .tertiarySystemFill))
                }
            }
            .overlay { shape.strokeBorder(Color.white.opacity(isEnabled ? 0.13 : 0), lineWidth: 1) }
            .overlay { shape.fill(.black.opacity(configuration.isPressed && isEnabled ? 0.12 : 0)).allowsHitTesting(false) }
            .contentShape(shape)
            .shadow(color: isEnabled && colorScheme == .light ? bottom.opacity(0.18) : .clear,
                    radius: 6, x: 0, y: 3)
            .scaleEffect(configuration.isPressed && isEnabled && !reduceMotion ? 0.98 : 1)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.13), value: configuration.isPressed)
    }
}

@MainActor
struct HomeDaySummary: View {
    @ObservedObject var model: DriveModel
    let day: Date
    let count: Int
    let meters: Int
    let openCalendar: () -> Void
    let openRate: () -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if typeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 0) {
                    dayButton
                    rateButton
                }
            } else {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 6) {
                        dayButton
                        Spacer(minLength: 0)
                        rateButton
                    }
                    VStack(alignment: .leading, spacing: 0) {
                        dayButton
                        rateButton
                    }
                }
            }
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    distance
                    tripCount
                }
                VStack(alignment: .leading, spacing: 3) {
                    distance
                    tripCount
                }
            }
            if !typeSize.isAccessibilitySize {
                Divider().padding(.vertical, 2)
                HomeSettlementSummary(model: model, day: day)
            }
        }
        .padding(.vertical, 2)
    }

    private var dayButton: some View {
        Button(action: openCalendar) {
            Label(LocalClock.text(day, "M月d日（E）"), systemImage: "calendar")
                .font(.subheadline.weight(.semibold))
                .lineLimit(nil)
                .fixedSize(horizontal: false, vertical: true)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.borderless)
        .accessibilityHint("カレンダーで表示する日を選ぶ")
    }

    private var rateButton: some View {
        Button(action: openRate) {
            Text(model.rate == nil ? "単価を設定" : model.settings.rateText + " 円/km")
                .font(.subheadline).monospacedDigit()
                .lineLimit(nil)
                .fixedSize(horizontal: false, vertical: true)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.borderless)
        .accessibilityLabel(model.rate == nil ? "単価を設定" : "単価を変更、" + model.settings.rateText + " 円/km")
    }

    private var distance: some View {
        Text(meters.kmLabel)
            .font(.title.weight(.bold)).monospacedDigit()
            .accessibilityLabel("選んだ日の走行距離、" + meters.kmLabel)
    }

    private var tripCount: some View {
        Text("走行 \(count)件").font(.subheadline).foregroundStyle(.secondary)
    }

}

@MainActor
struct HomeSettlementSummary: View {
    @ObservedObject var model: DriveModel
    let day: Date
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let range = model.closingPeriod(containing: day)
        let daily = model.settlement(start: day, through: day)
        let period = range.flatMap { model.settlement(start: $0.start, through: $0.last) }
        let periodDates = range.map { LocalClock.text($0.start, "M/d") + "〜" + LocalClock.text($0.last, "M/d") }
        if typeSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 9) {
                settlementMetric("日別の精算", value: daily)
                settlementMetric("締め期間の精算", value: period, subtitle: periodDates)
            }
        } else {
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .top, spacing: 12) {
                    settlementMetric("日別の精算", value: daily).frame(maxWidth: .infinity, alignment: .leading)
                    settlementMetric("締め期間の精算", value: period, subtitle: periodDates)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                VStack(alignment: .leading, spacing: 8) {
                    settlementMetric("日別の精算", value: daily)
                    settlementMetric("締め期間の精算", value: period, subtitle: periodDates)
                }
            }
        }
    }

    private func settlementMetric(_ title: String, value: (meters: Int, amount: Int?)?, subtitle: String? = nil) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.subheadline.weight(.semibold))
            Text(value?.amount.map { $0.formatted() + " 円" } ?? "—")
                .font(.headline).monospacedDigit()
                .accessibilityLabel(value?.amount.map { $0.formatted() + " 円" } ?? (model.rate == nil ? "単価未設定" : "金額なし"))
            Text("業務 " + (value?.meters.kmLabel ?? "—")).font(.footnote).foregroundStyle(.secondary)
            if let subtitle {
                Text(subtitle).font(.footnote).foregroundStyle(.secondary).monospacedDigit()
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .combine)
    }
}

@MainActor
struct RateSetupPage: View {
    @ObservedObject var model: DriveModel
    @Environment(\.dismiss) private var dismiss
    @State private var draft = ""
    var body: some View {
        NavigationStack {
            Form {
                TextField("例：20", text: $draft).keyboardType(.decimalPad)
                    .accessibilityLabel("1kmあたりの単価（円）")
                if !draft.isEmpty && model.parseRate(draft) == nil {
                    Text("半角数字で小数第2位まで入力してください。").font(.footnote).foregroundStyle(.red)
                }
                Text("会社の規定に沿って入力してください。単価は後から設定でも変更できます。").font(.footnote).foregroundStyle(.secondary)
                Button("単価を保存") { if model.saveRate(draft) { dismiss() } }
                    .disabled(model.parseRate(draft) == nil)
            }
            .navigationTitle("1kmあたり何円？").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("閉じる") { dismiss() } } }
            .onAppear { draft = model.settings.rateText }
        }
    }
}

struct DistanceChart: View {
    let month: Date
    @Binding var selected: Date
    let summary: CalendarSummary
    @State private var selection: Double?
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private let bands: [TripCategory] = [.business, .personal, .commute, .pending]
    private var dayNumber: Int { LocalClock.calendar.component(.day, from: selected) }
    private var current: DaySummary? {
        if !LocalClock.calendar.isDate(selected, equalTo: month, toGranularity: .month) { return nil }
        return summary.days.first { $0.day == dayNumber }
    }
    private var activeWeek: Int? {
        summary.weeks.first { $0.first <= dayNumber && dayNumber <= $0.last }?.index
    }
    private func moveToFocus(of week: WeekSummary) {
        if let newDay = LocalClock.calendar.date(byAdding: .day, value: week.focus - 1, to: month) {
            selected = newDay
        }
    }
    private var chartUpperBound: Double {
        let largest = Double(summary.weeks.map(\.meters).max() ?? 0) / 1000
        let step = largest < 10 ? 2.0 : 10.0
        return max(step, ceil(largest / step) * step)
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(LocalClock.text(selected, "M月d日（E）")).font(.subheadline.weight(.semibold))
                .foregroundStyle(.secondary)
            Text((current?.meters ?? 0).kmLabel)
                .font(.system(.largeTitle, design: .default).weight(.bold))
                .monospacedDigit().contentTransition(.identity)
                .accessibilityAddTraits(.isHeader)
            Text(LocalClock.text(month, "M月") + "の合計 " + summary.meters.kmLabel)
                .font(.subheadline).foregroundStyle(.secondary)
            if summary.meters == 0 {
                Label("この月はまだ走行がありません", systemImage: "chart.bar")
                    .font(.subheadline).foregroundStyle(.secondary).padding(.vertical, 7)
            } else if !typeSize.isAccessibilitySize {
                Chart {
                    if let activeWeek {
                        RectangleMark(xStart: .value("週の範囲・開始", Double(activeWeek) - 0.42),
                                      xEnd: .value("週の範囲・終了", Double(activeWeek) + 0.42),
                                      yStart: .value("基準", 0.0), yEnd: .value("最大", chartUpperBound))
                        .foregroundStyle(driveAdaptiveColor(light: 0xE5F2FF, dark: 0x1C375D))
                        .cornerRadius(7)
                        .accessibilityHidden(true)
                    }
                    ForEach(summary.weeks) { week in
                        ForEach(bands) { band in
                            if let meters = week.parts[band.rawValue], meters > 0 {
                                let colors = band.chartPalette
                                BarMark(x: .value("週", Double(week.index)), y: .value("走行距離（km）", Double(meters)/1000), stacking: .standard)
                                    .foregroundStyle(LinearGradient(colors: [colors.base, colors.highlight],
                                                                   startPoint: .bottom, endPoint: .top))
                                    .accessibilityLabel(Text("\(week.first)日から\(week.last)日の\(band.title)"))
                                    .accessibilityValue(Text(meters.kmLabel))
                            }
                        }
                    }
                }
                .chartXScale(domain: 0.5...(Double(summary.weeks.count) + 0.5))
                .chartYScale(domain: 0...chartUpperBound)
                .animation(reduceMotion ? nil : .easeInOut(duration: 0.15), value: activeWeek)
                .chartXAxis {
                    AxisMarks(values: summary.weeks.map { Double($0.index) }) { value in
                        AxisValueLabel {
                            if let number = value.as(Double.self) { Text("\(Int(number))週") }
                        }
                    }
                }
                .chartYAxis { AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) }
                .chartXSelection(value: $selection)
                .frame(height: 139)
                .accessibilityLabel("週ごとの走行距離を区分ごとに積み上げたグラフ。縦軸はキロメートル")
                .onChange(of: selection) { _, pick in
                    guard let pick, pick.isFinite,
                          let w = summary.weeks.first(where: { $0.index == Int(pick.rounded()) }) else { return }
                    moveToFocus(of: w)
                }
            } else {
                ForEach(summary.weeks) { week in
                    Button {
                        moveToFocus(of: week)
                    } label: {
                        LabeledContent("\(week.first)〜\(week.last)日", value: week.meters.kmLabel)
                    }
                    .buttonStyle(.borderless)
                    .accessibilityAddTraits(week.index == activeWeek ? .isSelected : [])
                }
            }
            if summary.meters > 0 {
                Text("選んだ日の内訳").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                let breakdown = current?.parts ?? [:]
                LazyVGrid(columns: [GridItem(.adaptive(minimum: typeSize.isAccessibilitySize ? 180 : 123), alignment: .leading)], alignment: .leading, spacing: 6) {
                    ForEach(bands) { category in
                        HStack(spacing: 5) {
                            RoundedRectangle(cornerRadius: 2).fill(LinearGradient(colors: [category.chartPalette.base, category.chartPalette.highlight], startPoint: .bottom, endPoint: .top)).frame(width: 8, height: 8).accessibilityHidden(true)
                            Text(category.title + " " + (breakdown[category.rawValue] ?? 0).kmLabel)
                                .font(.caption).foregroundStyle(.secondary).monospacedDigit()
                        }.accessibilityElement(children: .combine)
                    }
                }
            }
        }
        .padding(.vertical, 4)
    }
}

struct MonthNavigation: View {
    @Binding var month: Date
    var body: some View {
        HStack {
            Button {
                month = LocalClock.shiftMonth(month, -1)
            } label: {
                Image(systemName: "chevron.left").frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.borderless)
            .accessibilityLabel("前の月")
            Spacer(minLength: 2)
            Text(LocalClock.text(month, "yyyy年M月")).font(.headline).accessibilityAddTraits(.isHeader)
            Spacer(minLength: 2)
            Button {
                month = LocalClock.shiftMonth(month, 1)
            } label: {
                Image(systemName: "chevron.right").frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.borderless)
            .accessibilityLabel("次の月")
        }
    }
}

struct DriveCalendar: View {
    @Binding var month: Date
    @Binding var selected: Date
    var summary: CalendarSummary?
    @Environment(\.dynamicTypeSize) private var typeSize
    @ScaledMetric(relativeTo: .callout) private var cellHeight: CGFloat = 44
    private let columns = Array(repeating: GridItem(.flexible(), spacing: 2), count: 7)
    private let selectedFill = driveAdaptiveColor(light: 0x075FC9, dark: 0x78B5FF)
    private let selectedInk = driveAdaptiveColor(light: 0xFFFFFF, dark: 0x081B37)
    private let todayInk = driveAdaptiveColor(light: 0x1258C5, dark: 0x9ED3FF)
    private let tripRing = driveAdaptiveColor(light: 0x08765E, dark: 0x78FFD0)
    var body: some View {
        VStack(spacing: 5) {
            MonthNavigation(month: $month)
            HStack(spacing: 7) {
                Label("記録あり", systemImage: "circle")
                    .font(.caption).foregroundStyle(.secondary)
                    .accessibilityLabel("日付の丸印は走行記録あり")
                Spacer(minLength: 2)
                Button("今日へ") {
                    let today = LocalClock.today
                    month = LocalClock.startOfMonth(today)
                    selected = today
                }
                .buttonStyle(.borderless)
                .font(.subheadline.weight(.semibold))
                .frame(minHeight: 44)
                .accessibilityLabel("今日の走行を表示")
            }
            .padding(.horizontal, 6)
            if typeSize.isAccessibilitySize {
                DatePicker("走行日", selection: $selected, in: LocalClock.startOfMonth(month)...LocalClock.endOfMonthInclusive(month), displayedComponents: .date)
                if LocalClock.calendar.isDate(selected, inSameDayAs: LocalClock.today) {
                    Text("今日は選択中です").font(.caption).foregroundStyle(.secondary)
                }
            } else if let summary {
                LazyVGrid(columns: columns, spacing: 2) {
                    ForEach(Array(["日","月","火","水","木","金","土"].enumerated()), id: \.offset) { d in
                        Text(d.element).font(.caption).foregroundStyle(.secondary).accessibilityHidden(true)
                    }
                    ForEach(0..<summary.weekday, id: \.self) { _ in
                        Color.clear.frame(height: cellHeight).accessibilityHidden(true)
                    }
                    ForEach(summary.days) { day in
                        let date = LocalClock.calendar.date(byAdding: .day, value: day.day-1, to: month) ?? month
                        let isSelected = LocalClock.calendar.isDate(selected, inSameDayAs: date)
                        let isToday = LocalClock.calendar.isDate(date, inSameDayAs: LocalClock.today)
                        Button { selected = date } label: {
                            VStack(spacing: 1) {
                                Text(String(day.day)).font(.callout.weight(isSelected || isToday ? .bold : .regular))
                                    .frame(width: 27, height: 27)
                                    .overlay { Circle().strokeBorder(day.count > 0 ? (isSelected ? selectedInk : tripRing) : .clear, lineWidth: 1.4) }
                                Text(isToday ? "今日" : " ").font(.system(size: 9, weight: .semibold))
                                    .foregroundStyle(isSelected ? selectedInk : todayInk)
                            }
                            .foregroundStyle(isSelected ? selectedInk : (isToday ? todayInk : .primary))
                            .frame(maxWidth: .infinity, minHeight: cellHeight)
                            .background(isSelected ? selectedFill : .clear, in: RoundedRectangle(cornerRadius: 9))
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.borderless)
                        .accessibilityLabel(LocalClock.text(date, "yyyy年M月d日（E）") + (isToday ? "、今日" : ""))
                        .accessibilityValue(day.count == 0 ? "走行なし" : "\(day.count)件、\(day.meters.kmLabel)")
                        .accessibilityAddTraits(isSelected ? .isSelected : [])
                    }
                }
            } else {
                Text("カレンダーを表示できませんでした。").font(.subheadline)
            }
        }
    }
}

struct TripRow: View {
    var trip: Trip
    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            VStack(alignment: .leading, spacing: 5) {
                endpoint("出発", icon: "circle", place: trip.originTitle, address: trip.originAddressLabel, reached: false)
                endpoint("到着", icon: "location.circle.fill", place: trip.destinationTitle, address: trip.destinationAddressLabel, reached: true)
            }
            HStack(spacing: 8) {
                Text(LocalClock.text(trip.start, "H:mm") + "〜" + LocalClock.text(trip.end, "H:mm"))
                    .font(.footnote).monospacedDigit().foregroundStyle(.secondary)
                Label(trip.category.title, systemImage: trip.category.symbol)
                    .font(.footnote).foregroundStyle(trip.category.chartBadge)
                Spacer(minLength: 4)
                Text(trip.meters.kmLabel).font(.subheadline.weight(.semibold)).monospacedDigit()
            }
            if trip.limited {
                Label("距離を要確認", systemImage: "exclamationmark.triangle")
                    .font(.caption).foregroundStyle(.orange)
            }
            if !trip.purpose.isEmpty { Text(trip.purpose).font(.caption).lineLimit(1).foregroundStyle(.secondary) }
        }
        .padding(.vertical, 6)
    }
    private func endpoint(_ label: String, icon: String, place: String, address: String?, reached: Bool) -> some View {
        HStack(alignment: .top, spacing: 7) {
            Image(systemName: icon).font(.caption.weight(.semibold))
                .foregroundStyle(reached ? Color.blue : Color.teal)
                .frame(width: 14).padding(.top, 3).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(label).font(.caption).foregroundStyle(.secondary).fixedSize()
                    Text(place).font(.subheadline.weight(.semibold)).fixedSize(horizontal: false, vertical: true)
                }
                if let address, address != place {
                    Text(address).font(.caption).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                }
            }.accessibilityElement(children: .combine)
        }
    }
}

@MainActor
struct TripPage: View {
    @ObservedObject var model: DriveModel
    @State var trip: Trip
    @State private var confirmDelete = false
    @Environment(\.dismiss) private var dismiss
    private var isLocked: Bool { model.lock(for: trip.start) != nil }
    var body: some View {
        Form {
            if isLocked {
                Section {
                    Label("この期間の記録はロック中です", systemImage: "lock.fill")
                        .font(.headline)
                    Text("内容は閲覧・出力できます。変更するには精算画面またはロック履歴で解除してください。")
                        .font(.subheadline).foregroundStyle(.secondary)
                }
            }
            Section {
                LabeledContent("出発", value: LocalClock.text(trip.start, "yyyy/MM/dd H:mm"))
                LabeledContent("終了", value: LocalClock.text(trip.end, "yyyy/MM/dd H:mm"))
                LabeledContent("走行距離", value: trip.meters.kmLabel)
                if trip.limited { Label("GPSの欠測があります。距離を確認してください。", systemImage: "exclamationmark.triangle") }
            }
            Section {
                NavigationLink {
                    TripRouteMap(trip: trip)
                } label: {
                    Label("地図で見る", systemImage: "map").frame(minHeight: 44)
                }
            }
            Section("出発地・到着地") {
                if isLocked {
                    Label(trip.originTitle, systemImage: "circle")
                    if let address = trip.originAddressLabel, address != trip.originTitle { Text(address).font(.footnote) }
                    Label(trip.destinationTitle, systemImage: "location.circle.fill")
                    if let address = trip.destinationAddressLabel, address != trip.destinationTitle { Text(address).font(.footnote) }
                } else {
                    TextField("出発地（任意）", text: Binding(get: { trip.origin ?? "" }, set: { trip.origin = $0 }), axis: .vertical)
                    TextField("出発の住所（端末内のみ）", text: Binding(get: { trip.originAddress ?? "" }, set: { trip.originAddress = $0 }), axis: .vertical)
                    TextField("到着地（任意）", text: Binding(get: { trip.destination ?? "" }, set: { trip.destination = $0 }), axis: .vertical)
                    TextField("到着の住所（端末内のみ）", text: Binding(get: { trip.destinationAddress ?? "" }, set: { trip.destinationAddress = $0 }), axis: .vertical)
                }
                Text("事業所名などは業務走行のExcelに出ます。住所欄は出力せず、自動で調べません。")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            Section("精算用メモ") {
                Picker("分類", selection: $trip.category) {
                    ForEach(TripCategory.allCases) { value in Text(value.title).tag(value) }
                }
                TextField("訪問先・用件", text: $trip.purpose, axis: .vertical).lineLimit(1...3)
                TextField("車両（任意）", text: $trip.car)
                if trip.category == .business, let yen = model.estimate(trip.meters) {
                    LabeledContent("精算見込", value: "\(yen.formatted()) 円")
                }
                Button("変更を保存") {
                    trip.purpose = String(trip.purpose.prefix(300))
                    trip.car = String(trip.car.prefix(80))
                    trip.origin = String((trip.origin ?? "").trimmingCharacters(in: .whitespacesAndNewlines).prefix(100))
                    trip.destination = String((trip.destination ?? "").trimmingCharacters(in: .whitespacesAndNewlines).prefix(100))
                    trip.originAddress = String((trip.originAddress ?? "").trimmingCharacters(in: .whitespacesAndNewlines).prefix(150))
                    trip.destinationAddress = String((trip.destinationAddress ?? "").trimmingCharacters(in: .whitespacesAndNewlines).prefix(150))
                    if model.updateTrip(trip) { dismiss() }
                }.fontWeight(.semibold)
            }.disabled(isLocked)
            Section { Button("この走行を削除", role: .destructive) { confirmDelete = true }.disabled(isLocked) }
        }
        .navigationTitle("走行の詳細").navigationBarTitleDisplayMode(.inline)
        .confirmationDialog("この走行を削除しますか？", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("削除", role: .destructive) { if model.deleteTrip(trip.id) { dismiss() } }
            Button("キャンセル", role: .cancel) {}
        }
    }
}

enum ReportRange: String, CaseIterable, Identifiable {
    case month, custom
    var id: String { rawValue }
    var title: String { self == .month ? "締め月" : "期間指定" }
}

@MainActor
struct ReportsPage: View {
    @ObservedObject var model: DriveModel
    @Binding var month: Date
    @State private var range: ReportRange = .month
    @State private var first = LocalClock.monthStart
    @State private var last: Date = LocalClock.today
    @State private var doc: DriveWorkbook?
    @State private var chooseFile = false
    @State private var sharedItem: SharedWorkbook?
    @State private var shareFolder: URL?
    @State private var lockAction: LockSheetChoice?
    private var closing: (start: Date, last: Date, clamped: Bool)? { model.closingPeriod(for: month) }
    private var period: (Date, Date)? {
        if range == .custom { return (first,last) }
        return closing.map { ($0.start,$0.last) }
    }
    private var filename: String {
        guard let (a,b) = period else { return "AibouxDrive.xlsx" }
        let key = range == .month ? "_" + LocalClock.text(month, "yyyy-MM") : ""
        return "AibouxDrive" + key + "_" + LocalClock.text(a, "yyyyMMdd") + "-" + LocalClock.text(b, "yyyyMMdd") + ".xlsx"
    }
    private var summary: (Int, Int, Int)? {
        guard let (a,b) = period else { return nil }
        return model.reportSummary(start: a, through: b)
    }
    var body: some View {
        Form {
            Section("対象期間（日本時間）") {
                Picker("集計方法", selection: $range) {
                    ForEach(ReportRange.allCases) { value in Text(value.title).tag(value) }
                }.pickerStyle(.segmented)
                if range == .month {
                    MonthNavigation(month: $month)
                    LabeledContent("締め日", value: model.settings.closingDay.map { "\($0)日" } ?? "月末")
                    if closing?.clamped == true {
                        Text("この月は指定日がないため、月末締めになります。")
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                } else {
                    DatePicker("開始日", selection: $first, displayedComponents: .date)
                    DatePicker("終了日", selection: $last, displayedComponents: .date)
                }
                if let (a,b) = period, LocalClock.calendar.startOfDay(for: a) <= LocalClock.calendar.startOfDay(for: b) {
                    Text(LocalClock.text(a, "yyyy年M月d日") + "〜" + LocalClock.text(b, "yyyy年M月d日"))
                        .font(.subheadline.weight(.semibold))
                }
                Text("出発日で集計").font(.footnote).foregroundStyle(.secondary)
            }
            Section(content: {
                if let summary {
                    if summary.0 == 0 {
                        Text("この期間に業務走行はありません。").foregroundStyle(.secondary)
                    } else {
                        LabeledContent("業務走行", value: "\(summary.0) 件")
                        LabeledContent("距離", value: summary.1.kmLabel)
                        LabeledContent("精算見込", value: "\(summary.2.formatted()) 円").fontWeight(.semibold)
                    }
                } else {
                    Text("対象期間と設定の単価を確認してください。")
                }
                Button {
                    guard let bytes = prepareExport() else { return }
                    doc = DriveWorkbook(data: bytes); chooseFile = true
                } label: { Label("Excelを保存", systemImage: "arrow.down.document") }
                .disabled((summary?.0 ?? 0) == 0)
                Button {
                    guard let bytes = prepareExport() else { return }
                    exportForSharing(bytes)
                } label: { Label("共有・メール", systemImage: "square.and.arrow.up") }
                .disabled((summary?.0 ?? 0) == 0)
            }, header: { Text("精算明細") },
               footer: { Text("業務走行だけを出力します。入力した地名は含めますが、私用・通勤・未分類の走行や地図の座標は含めません。メールは共有画面からご自身で送信できます。") })
            if range == .month, let candidate = model.lockPeriod(for: month) {
                let state = model.lockInfo(candidate)
                Section("記録のロック") {
                    if state.status == "locked" {
                        Label("この期間はロック済み", systemImage: "lock.fill")
                        Button("ロックを解除", role: .destructive) {
                            lockAction = LockSheetChoice(period: candidate, action: .unlock)
                        }
                    } else if state.status == "ready" {
                        Button {
                            lockAction = LockSheetChoice(period: candidate, action: .lock)
                        } label: { Label("この期間をロック", systemImage: "lock") }
                        if state.pending > 0 {
                            Text("未分類 \(state.pending) 件。必要なら先に分類してください。")
                                .font(.subheadline).foregroundStyle(.secondary)
                        }
                    } else {
                        Text(lockStatusText(state.status)).foregroundStyle(.secondary)
                    }
                }
            }
        }
        .listSectionSpacing(.compact)
        .contentMargins(.top, 4, for: .scrollContent)
        .navigationTitle("精算").navigationBarTitleDisplayMode(.inline)
        .fileExporter(isPresented: $chooseFile, document: doc, contentType: DriveWorkbook.type, defaultFilename: filename) { result in
            if case .failure = result { model.setIssue("Excelを保存できませんでした。") }
            doc = nil
        }
        .sheet(item: $sharedItem, onDismiss: cleanShareFolder) { item in
            ShareWorkbookView(item: item)
        }
        .sheet(item: $lockAction) { choice in
            LockDecisionPage(model: model, period: choice.period, action: choice.action)
        }
    }
    private func lockStatusText(_ status: String) -> String {
        switch status {
        case "open": "締め日が終わるとロックできます。"
        case "empty": "この期間にロックする走行はありません。"
        case "overlap": "一部が別の期間でロックされています。設定のロック履歴をご確認ください。"
        case "recording": "対象期間に開始した走行の記録を終えてからロックしてください。"
        default: "この期間はロックできません。"
        }
    }
    private func prepareExport() -> Data? {
        guard let (a,b) = period else { return nil }
        let data = model.workbook(start: a, through: b)
        if data == nil { model.setIssue("Excelを作成できませんでした。対象期間を見直してください。") }
        return data
    }
    private func exportForSharing(_ data: Data) {
        let folder = FileManager.default.temporaryDirectory
            .appendingPathComponent("AibouxDriveShare-" + UUID().uuidString, isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
            let url = folder.appendingPathComponent(filename, isDirectory: false)
            try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            shareFolder = folder
            sharedItem = SharedWorkbook(url: url)
        } catch {
            try? FileManager.default.removeItem(at: folder)
            model.setIssue("共有用のExcelを作れませんでした。「Excelを保存」からお試しください。")
        }
    }
    private func cleanShareFolder() {
        if let shareFolder { try? FileManager.default.removeItem(at: shareFolder) }
        shareFolder = nil
    }
}
struct SharedWorkbook: Identifiable {
    let url: URL
    var id: URL { url }
}
struct ShareWorkbookView: UIViewControllerRepresentable {
    let item: SharedWorkbook
    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: [item.url], applicationActivities: nil)
    }
    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}


struct LockSheetChoice: Identifiable {
    let period: LockPeriod
    let action: LockAction
    var id: String { period.id + ":" + action.rawValue }
}

@MainActor
struct LockDecisionPage: View {
    @ObservedObject var model: DriveModel
    let period: LockPeriod
    let action: LockAction
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        let info = model.lockInfo(period)
        NavigationStack {
            Form {
                Section {
                    LabeledContent("対象期間（日本時間）", value: period.title)
                    LabeledContent("対象の走行", value: "\(info.count) 件")
                    if action == .lock && info.pending > 0 {
                        Label("未分類が \(info.pending) 件あります。Excelの業務明細には入りません。", systemImage: "exclamationmark.triangle")
                            .foregroundStyle(.orange)
                    }
                }
                Section {
                    Text(action == .lock ? "この期間の走行を編集・削除できなくします。閲覧やExcel出力は引き続きできます。あとで解除できます。" :
                         "この期間を再び編集できるようにします。ロックと解除は端末の履歴に残ります。保存済みのExcelは変わりません。")
                    Text("端末内の誤編集を防ぐ機能です。改ざん不能の証明ではありません。")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                Section {
                    Button(action == .lock ? "記録をロックする" : "ロックを解除する",
                           role: action == .unlock ? .destructive : nil) {
                        if action == .lock { model.lockPeriod(period) } else { model.unlockPeriod(period) }
                        dismiss()
                    }.disabled(action == .lock ? info.status != "ready" : info.status != "locked")
                }
            }
            .navigationTitle(action == .lock ? "記録をロックしますか？" : "ロックを解除しますか？")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("キャンセル") { dismiss() } } }
        }
    }
}

@MainActor
struct LockHistoryPage: View {
    @ObservedObject var model: DriveModel
    @State private var selection: LockPeriod?
    var body: some View {
        List {
            Section("ロック中の期間") {
                if model.activeLocks.isEmpty { Text("ロック中の期間はありません。").foregroundStyle(.secondary) }
                ForEach(model.activeLocks) { period in
                    Button { selection = period } label: {
                        Label(period.title + "  の解除", systemImage: "lock.fill")
                    }
                }
            }
            Section("履歴") {
                if model.lockEvents.isEmpty { Text("操作履歴はありません。").foregroundStyle(.secondary) }
                ForEach(model.lockEvents.reversed()) { event in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(event.action.title + "・" + event.period.title)
                        Text(LocalClock.text(event.at, "yyyy/M/d H:mm")).font(.caption).foregroundStyle(.secondary)
                    }
                }
            }
        }
        .navigationTitle("記録ロックの履歴").navigationBarTitleDisplayMode(.inline)
        .sheet(item: $selection) { p in LockDecisionPage(model: model, period: p, action: .unlock) }
    }
}

@MainActor
struct PreferencesPage: View {
    @ObservedObject var model: DriveModel
    @State private var confirmDelete = false
    private func setting<T>(_ path: WritableKeyPath<DriveSettings, T>) -> Binding<T> {
        Binding(get: { model.settings[keyPath: path] }, set: { value in
            var s = model.settings; s[keyPath: path] = value; model.change(s)
        })
    }
    private func weekday(_ index: Int) -> Binding<Bool> {
        Binding(get: { (model.settings.weekdays & (1<<index)) != 0 }, set: { enabled in
            var s = model.settings
            if enabled { s.weekdays |= 1<<index } else { s.weekdays &= ~(1<<index) }
            model.change(s)
        })
    }
    var body: some View {
        Form {
            Section(content: {
                Picker("自動記録", selection: setting(\.mode)) {
                    ForEach(RecordMode.allCases) { value in Text(value.title).tag(value) }
                }
                if model.settings.mode != .off && !model.autoAvailable {
                    if model.authorization == .authorizedWhenInUse || model.authorization == .notDetermined {
                        Button("バックグラウンドでの利用を許可") { model.enableBackgroundPermission() }
                    }
                    if let url = URL(string: UIApplication.openSettingsURLString) { Link("iPhoneの設定を開く", destination: url) }
                    Text(model.status).font(.subheadline).foregroundStyle(.secondary)
                }
                if model.settings.mode == .hours {
                    DatePicker("開始", selection: Binding(get: { LocalClock.time(model.settings.start) },
                        set: { setting(\.start).wrappedValue = LocalClock.minute($0) }), displayedComponents: .hourAndMinute)
                    DatePicker("終了", selection: Binding(get: { LocalClock.time(model.settings.end) },
                        set: { setting(\.end).wrappedValue = LocalClock.minute($0) }), displayedComponents: .hourAndMinute)
                    NavigationLink("対象の曜日") {
                        Form {
                            ForEach(Array(["日曜日","月曜日","火曜日","水曜日","木曜日","金曜日","土曜日"].enumerated()), id: \.offset) { day in
                                Toggle(day.element, isOn: weekday(day.offset))
                            }
                        }.navigationTitle("対象の曜日").navigationBarTitleDisplayMode(.inline)
                    }
                    if model.settings.start == model.settings.end || model.settings.weekdays == 0 {
                        Text("開始と終了を別の時刻にし、曜日を1つ以上選んでください。").foregroundStyle(.red)
                    }
                }
            }, header: { Text("記録") },
               footer: { Text("勤務時間外の位置は履歴に保存しません。手動記録は時間設定にかかわらず使えます。") })
            Section(content: {
                HStack {
                    Text("走行単価")
                    Spacer()
                    TextField("例：20", text: setting(\.rateText)).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                        .accessibilityLabel("走行単価")
                    Text("円/km").foregroundStyle(.secondary)
                }
                Picker("締め日", selection: Binding(get: { model.settings.closingDay ?? 0 },
                        set: { day in setting(\.closingDay).wrappedValue = day == 0 ? nil : day })) {
                    Text("月末").tag(0)
                    ForEach(1...31, id: \.self) { day in Text("\(day)日").tag(day) }
                }
                Picker("1円未満の端数", selection: setting(\.rounding)) {
                    ForEach(Rounding.allCases) { v in Text(v.title).tag(v) }
                }
                if model.rate == nil && !model.settings.rateText.isEmpty { Text("単価は半角数字、小数第2位までで入力してください。").foregroundStyle(.red) }
            }, header: { Text("経費精算") },
               footer: { Text("締め日がない月は月末になります。精算設定は1組です。書き出し時の単価で1走行ずつ精算します。") })
            Section("表示") {
                Picker("外観", selection: Binding(get: { model.settings.appearance.flatMap(DriveAppearance.init(rawValue:)) ?? .system },
                        set: { value in setting(\.appearance).wrappedValue = value.rawValue })) {
                    ForEach(DriveAppearance.allCases) { value in Text(value.title).tag(value) }
                }
            }
            Section("記録のロック") {
                Toggle("締め日後にロックを案内", isOn: Binding(get: { model.settings.closingLockPrompt ?? false },
                       set: { setting(\.closingLockPrompt).wrappedValue = $0 }))
                Text("締め後に開いたときに一度だけ確認します。自動ではロックしません。")
                    .font(.footnote).foregroundStyle(.secondary)
                NavigationLink("記録ロックの履歴") { LockHistoryPage(model: model) }
            }
            Section("位置情報とデータ") {
                NavigationLink("データの取り扱い") { DataPage() }
                Button("すべての走行記録を削除", role: .destructive) { confirmDelete = true }
                    .disabled((model.trips.isEmpty && !model.recording) || !model.activeLocks.isEmpty)
                if !model.activeLocks.isEmpty {
                    Text("ロック中の期間があるため、一括削除は解除後に行えます。")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }
        }
        .listSectionSpacing(.compact)
        .contentMargins(.top, 4, for: .scrollContent)
        .navigationTitle("設定").navigationBarTitleDisplayMode(.inline)
        .confirmationDialog("全ての走行記録を削除しますか？", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("すべて削除", role: .destructive) { model.deleteAll() }
            Button("キャンセル", role: .cancel) {}
        } message: { Text("記録を停止し、このiPhone内の走行記録を削除します。元には戻せません。") }
    }
}

struct DataPage: View {
    var body: some View {
        List {
            Section("位置情報") {
                Text("記録をオンにした場合に限り、運転の検知や走行距離の計算に位置情報とモーションを使用します。運転の検知には、iOSのバックグラウンド位置情報が必要です。勤務時間外の位置は保存しません。")
                Text("GPSが弱い場所や、iOSの設定、アプリの強制終了によって記録できないことがあります。運転中は操作せず、停車後に確認してください。")
            }
            Section("保存と共有") {
                Text("走行データはこのiPhoneに保存します。地図の表示にはAppleの地図サービスを使用します。Excelは自分で選んだ場所に保存します。")
                Text("走行データは個別に、または設定からまとめて削除できます。すでに書き出したファイルは別途削除してください。")
            }
        }.navigationTitle("データの取り扱い").navigationBarTitleDisplayMode(.inline)
    }
}
struct DriveWorkbook: FileDocument {
    static let type = UTType(filenameExtension: "xlsx") ?? .spreadsheet
    static let readableContentTypes: [UTType] = [type]
    let data: Data
    init(data: Data) { self.data = data }
    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents else { throw CocoaError(.fileReadCorruptFile) }
        self.data = data
    }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        .init(regularFileWithContents: data)
    }
}
private extension Int {
    var kmLabel: String { (Double(self)/1000).formatted(.number.precision(.fractionLength(2)))+" km" }
}
