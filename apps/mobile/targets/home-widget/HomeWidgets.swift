import SwiftUI
import WidgetKit

// What the app last left in the shared group. Nothing here goes to the network.

struct SavedEstimate: Decodable {
  let name: String
  let cost: String
  let model: String
  let opens: String
}

struct WatchedModel: Decodable {
  let name: String
  let price: String
  let change: String
  let cheaper: Bool
  let opens: String
}

struct WidgetData: Decodable {
  let checkedOn: String
  let checkedDay: String
  let saved: SavedEstimate?
  let watching: [WatchedModel]

  static let empty = WidgetData(checkedOn: "", checkedDay: "", saved: nil, watching: [])

  /// Shown in the widget gallery, before anything is saved.
  static let sample = WidgetData(
    checkedOn: day.string(from: Date()), checkedDay: "",
    saved: SavedEstimate(
      name: "Customer support", cost: "$6,687", model: "Claude Sonnet 5", opens: "promptspend://home"),
    watching: [
      WatchedModel(
        name: "Claude Sonnet 5", price: "$2.00 in · $10.00 out", change: "", cheaper: false,
        opens: "promptspend://home"),
      WatchedModel(
        name: "GPT-5.4", price: "$2.50 in · $15.00 out", change: "", cheaper: false,
        opens: "promptspend://home"),
    ])

  static func read() -> WidgetData {
    guard let text = UserDefaults(suiteName: "group.com.promptspend.app")?.string(forKey: "widget"),
      let data = try? JSONDecoder().decode(WidgetData.self, from: Data(text.utf8))
    else { return .empty }
    return data
  }

  static let day: DateFormatter = {
    let format = DateFormatter()
    format.calendar = Calendar(identifier: .gregorian)
    format.locale = Locale(identifier: "en_US_POSIX")
    format.timeZone = TimeZone(identifier: "UTC")
    format.dateFormat = "yyyy-MM-dd"
    return format
  }()

  /// "Today" is the day the prices were checked, not the day the widget was drawn.
  func checked(at date: Date) -> String {
    if checkedOn.isEmpty { return "" }
    return checkedOn == WidgetData.day.string(from: date) ? "Checked today" : "Checked \(checkedDay)"
  }
}

struct Entry: TimelineEntry {
  let date: Date
  let data: WidgetData
}

struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> Entry { Entry(date: Date(), data: .sample) }

  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
    completion(Entry(date: Date(), data: context.isPreview ? .sample : .read()))
  }

  // The app asks for a new drawing when something changes. The second entry only
  // turns "Checked today" into the day once that day is over.
  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    let data = WidgetData.read()
    let now = Date()
    var utc = Calendar(identifier: .gregorian)
    utc.timeZone = TimeZone(identifier: "UTC")!
    let tomorrow = utc.date(byAdding: .day, value: 1, to: utc.startOfDay(for: now))!
    completion(
      Timeline(entries: [Entry(date: now, data: data), Entry(date: tomorrow, data: data)], policy: .atEnd))
  }
}

extension Color {
  init(_ hex: UInt32) {
    self.init(
      red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255,
      blue: Double(hex & 0xFF) / 255)
  }
}

/// The app's cool light and dark colors.
struct Palette {
  let surface, text, muted, line, accent, savings, danger: Color

  static func of(_ scheme: ColorScheme) -> Palette {
    scheme == .dark
      ? Palette(
        surface: Color(0x121722), text: Color(0xE9ECF2), muted: Color(0x93A0B4), line: Color(0x27303F),
        accent: Color(0x7C9DFF), savings: Color(0x3CCB7F), danger: Color(0xF97066))
      : Palette(
        surface: Color(0xFFFFFF), text: Color(0x15181D), muted: Color(0x5F6B78), line: Color(0xDCE2EB),
        accent: Color(0x2456E6), savings: Color(0x0E7B43), danger: Color(0xC62828))
  }
}

struct Mark: View {
  let color: Color

  var body: some View {
    ZStack(alignment: .leading) {
      RoundedRectangle(cornerRadius: 4).strokeBorder(color, lineWidth: 1.5)
      VStack(alignment: .leading, spacing: 2) {
        Capsule().frame(width: 8, height: 1.5)
        Capsule().frame(width: 5, height: 1.5)
        Capsule().frame(width: 7, height: 1.5)
      }
      .foregroundColor(color)
      .padding(.leading, 4)
    }
    .frame(width: 16, height: 16)
    .accessibilityHidden(true)
  }
}

struct Checked: View {
  let words: String
  let palette: Palette

  var body: some View {
    if !words.isEmpty {
      HStack(spacing: 5) {
        Circle().fill(palette.savings).frame(width: 7, height: 7).accessibilityHidden(true)
        Text(words).font(.system(size: 11)).foregroundColor(palette.muted).lineLimit(1)
      }
    }
  }
}

extension View {
  /// iOS 17 draws the card itself and wants its color declared this way.
  @ViewBuilder func card(_ color: Color) -> some View {
    if #available(iOS 17.0, *) {
      containerBackground(color, for: .widget)
    } else {
      padding(16).frame(maxWidth: .infinity, maxHeight: .infinity).background(color)
    }
  }
}

struct SavedEstimateView: View {
  @Environment(\.colorScheme) private var scheme
  let entry: Entry

  var body: some View {
    let palette = Palette.of(scheme)
    let saved = entry.data.saved
    VStack(alignment: .leading, spacing: 0) {
      HStack(spacing: 6) {
        Mark(color: palette.accent)
        Text(saved?.name ?? "PromptSpend").font(.system(size: 13, weight: .semibold)).lineLimit(1)
      }
      Spacer(minLength: 4)
      if let saved {
        Text(saved.cost).font(.system(size: 28, weight: .bold, design: .monospaced))
          .lineLimit(1).minimumScaleFactor(0.5)
        Text("a month").font(.system(size: 12)).foregroundColor(palette.muted)
        Text(saved.model).font(.system(size: 12)).foregroundColor(palette.muted).lineLimit(1)
        Spacer(minLength: 4)
        Checked(words: entry.data.checked(at: entry.date), palette: palette)
      } else {
        Text("Save an estimate in PromptSpend to see its cost here.")
          .font(.system(size: 13)).foregroundColor(palette.muted)
        Spacer(minLength: 4)
      }
    }
    .foregroundColor(palette.text)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .card(palette.surface)
    .widgetURL(URL(string: saved?.opens ?? "promptspend://home"))
  }
}

struct WatchingView: View {
  @Environment(\.colorScheme) private var scheme
  let entry: Entry

  var body: some View {
    let palette = Palette.of(scheme)
    let models = Array(entry.data.watching.prefix(3))
    VStack(alignment: .leading, spacing: 4) {
      HStack(spacing: 6) {
        Mark(color: palette.accent)
        Text("Watching").font(.system(size: 13, weight: .semibold))
        Spacer()
        Checked(words: entry.data.checked(at: entry.date), palette: palette)
      }
      if models.isEmpty {
        Spacer()
        Text("Watch a model in PromptSpend to see its price here.")
          .font(.system(size: 13)).foregroundColor(palette.muted)
        Spacer()
      } else {
        VStack(spacing: 0) {
          ForEach(Array(models.enumerated()), id: \.offset) { index, model in
            if index > 0 { Rectangle().fill(palette.line).frame(height: 1) }
            Link(destination: URL(string: model.opens) ?? URL(string: "promptspend://home")!) {
              row(model, palette)
            }
          }
        }
      }
    }
    .foregroundColor(palette.text)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .card(palette.surface)
    .widgetURL(URL(string: "promptspend://home"))
  }

  private func row(_ model: WatchedModel, _ palette: Palette) -> some View {
    HStack(spacing: 6) {
      Text(model.name).font(.system(size: 14, weight: .semibold)).lineLimit(1)
      Spacer(minLength: 4)
      if !model.change.isEmpty {
        Text(model.change).font(.system(size: 12, weight: .semibold))
          .foregroundColor(model.cheaper ? palette.savings : palette.danger)
      }
      Text(model.price).font(.system(size: 12, design: .monospaced))
        .lineLimit(1).minimumScaleFactor(0.7).layoutPriority(1)
    }
    .frame(maxHeight: .infinity)
    .contentShape(Rectangle())
    .accessibilityElement(children: .combine)
  }
}

struct SavedEstimateWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "SavedEstimate", provider: Provider()) { SavedEstimateView(entry: $0) }
      .configurationDisplayName("Saved estimate")
      .description("The monthly cost of your newest saved estimate.")
      .supportedFamilies([.systemSmall])
  }
}

struct WatchingWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "Watching", provider: Provider()) { WatchingView(entry: $0) }
      .configurationDisplayName("Watching")
      .description("Prices of the models you watch.")
      .supportedFamilies([.systemMedium])
  }
}

@main
struct HomeWidgets: WidgetBundle {
  var body: some Widget {
    SavedEstimateWidget()
    WatchingWidget()
  }
}
