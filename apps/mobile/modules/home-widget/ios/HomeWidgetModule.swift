import ExpoModulesCore
import WidgetKit

/// The app writes; the widgets, a separate program, read. The shared group is the only place both can see.
public class HomeWidgetModule: Module {
  public func definition() -> ModuleDefinition {
    Name("HomeWidget")

    Function("show") { (data: String) in
      UserDefaults(suiteName: "group.com.promptspend.app")?.set(data, forKey: "widget")
      WidgetCenter.shared.reloadAllTimelines()
    }
  }
}
