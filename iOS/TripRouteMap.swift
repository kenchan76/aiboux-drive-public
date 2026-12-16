import CoreLocation
import MapKit
import SwiftUI

/// Keep each observed GPS segment separate. Neither roads nor missing portions are inferred.
private struct TripMapTrace {
    let segments: [[CLLocationCoordinate2D]]
    let start: CLLocationCoordinate2D?
    let end: CLLocationCoordinate2D?
    let count: Int
    let viewport: MapCameraPosition
    let hasGap: Bool

    init(_ route: [RoutePoint]) {
        var groups: [[CLLocationCoordinate2D]] = []
        var previousPart: Int?
        var previousTime: Double?
        var bounds = MKMapRect.null
        var points = 0
        for point in route {
            guard let coordinate = Self.coordinate(point) else {
                previousPart = nil
                previousTime = nil
                continue
            }
            if previousPart != point.part || (previousTime.map { point.t <= $0 } ?? true) {
                groups.append([])
            }
            groups[groups.count - 1].append(coordinate)
            let q = MKMapPoint(coordinate)
            bounds = bounds.union(MKMapRect(x: q.x - 50, y: q.y - 50, width: 100, height: 100))
            points += 1
            previousPart = point.part
            previousTime = point.t
        }
        segments = groups
        start = route.first.flatMap(Self.coordinate)
        end = route.last.flatMap(Self.coordinate)
        count = points
        hasGap = groups.count > 1 || points < route.count
        viewport = bounds.isNull ? .automatic :
            .rect(bounds.insetBy(dx: -max(110, bounds.width * 0.30), dy: -max(110, bounds.height * 0.30)))
    }

    private static func coordinate(_ point: RoutePoint) -> CLLocationCoordinate2D? {
        guard point.lat.isFinite, point.lon.isFinite, point.t.isFinite,
              CLLocationCoordinate2DIsValid(point.coordinate) else { return nil }
        return point.coordinate
    }
}

struct TripRouteMap: View {
    let trip: Trip
    private let trace: TripMapTrace
    @State private var camera: MapCameraPosition
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    init(trip: Trip) {
        self.trip = trip
        let trace = TripMapTrace(trip.route)
        self.trace = trace
        self._camera = State(initialValue: trace.viewport)
    }

    var body: some View {
        Group {
            switch trace.count {
            case 0:
                ContentUnavailableView("位置情報のない記録です", systemImage: "mappin.slash",
                                       description: Text("この走行の経路は表示できません。地点名・時刻・距離は履歴で確認できます。"))
            default:
                VStack(spacing: 0) {
                    map
                    ScrollView {
                        VStack(alignment: .leading, spacing: 7) {
                            endpoint(trace.count == 1 ? "保存地点" : "出発",
                                     value: trace.count == 1 && trace.start == nil ? "保存された測位地点" : trip.originTitle,
                                     known: trace.count == 1 || trace.start != nil, symbol: "circle.fill", color: .teal)
                            if trace.count > 1 {
                                endpoint("到着", value: trip.destinationTitle,
                                         known: trace.end != nil, symbol: "mappin.circle.fill", color: .pink)
                            }
                            if trace.hasGap || trip.limited {
                                Label("欠測した区間は線でつないでいません。", systemImage: "exclamationmark.circle")
                                    .font(.footnote).foregroundStyle(.secondary)
                            } else if trace.count == 1 {
                                Text("位置は1点だけ保存されています。経路は表示されません。")
                                    .font(.footnote).foregroundStyle(.secondary)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 16).padding(.vertical, 10)
                    }
                    .frame(height: typeSize.isAccessibilitySize ? 190 : (trace.hasGap || trip.limited || trace.count == 1 ? 118 : 85))
                    .background(Color(uiColor: .secondarySystemBackground))
                }
            }
        }
        .navigationTitle("走行ルート")
        .navigationBarTitleDisplayMode(.inline)
    }

    private var map: some View {
        Map(position: $camera, interactionModes: [.pan, .zoom, .rotate]) {
            ForEach(Array(trace.segments.enumerated()), id: \.offset) { segment in
                if segment.element.count >= 2 {
                    MapPolyline(coordinates: segment.element).stroke(.blue, lineWidth: 5)
                }
            }
            if trace.count == 1, let point = trace.segments.first?.first {
                Marker("保存地点", coordinate: point).tint(.teal)
            } else {
                if let start = trace.start { Marker("出発", coordinate: start).tint(.teal) }
                if let end = trace.end { Marker("到着", coordinate: end).tint(.pink) }
            }
        }
        .mapControls { MapCompass(); MapScaleView() }
        .frame(minHeight: 160, maxHeight: .infinity)
        .accessibilityLabel("Apple地図。保存済みの走行ルート")
        .overlay(alignment: .topLeading) {
            Button {
                if reduceMotion { camera = trace.viewport }
                else { withAnimation(.easeInOut(duration: 0.25)) { camera = trace.viewport } }
            } label: {
                Label("全体を表示", systemImage: "scope")
                    .font(.subheadline.weight(.semibold))
                    .frame(minHeight: 44)
                    .padding(.horizontal, 12)
                    .background(.regularMaterial, in: Capsule())
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .padding(8)
        }
    }

    private func endpoint(_ title: String, value: String, known: Bool, symbol: String, color: Color) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: symbol).foregroundStyle(color).accessibilityHidden(true)
            Text(title).font(.footnote).foregroundStyle(.secondary).fixedSize()
            Text(known ? value : "位置は未記録")
                .font(.subheadline.weight(.semibold)).fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }
}

struct TripMapDirectory: View {
    let trips: [Trip]
    let day: Date

    var body: some View {
        Group {
            if trips.isEmpty {
                ContentUnavailableView("この日に走行記録はありません", systemImage: "map",
                                       description: Text("走行履歴から日付を選ぶと、その日の走行ルートを確認できます。"))
            } else {
                List {
                    Section(LocalClock.text(day, "M月d日（E）")) {
                        ForEach(trips) { trip in
                            NavigationLink {
                                TripRouteMap(trip: trip)
                            } label: {
                                TripRow(trip: trip)
                            }
                        }
                    }
                }
                .listStyle(.insetGrouped)
                .listSectionSpacing(.compact)
            }
        }
        .navigationTitle("地図")
        .navigationBarTitleDisplayMode(.inline)
    }
}
