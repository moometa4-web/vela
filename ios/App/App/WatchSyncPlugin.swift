import Foundation
import Capacitor

@objc(WatchSyncPlugin)
public class WatchSyncPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WatchSyncPlugin"
    public let jsName = "WatchSync"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise)
    ]

    private var waterObserver: NSObjectProtocol?

    public override func load() {
        waterObserver = NotificationCenter.default.addObserver(
            forName: .velaWatchWaterLogged,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            self?.notifyListeners(
                "waterLogged",
                data: notification.userInfo as? [String: Any] ?? [:],
                retainUntilConsumed: true
            )
        }
    }

    deinit {
        if let observer = waterObserver {
            NotificationCenter.default.removeObserver(observer)
        }
    }

    @objc func getStatus(_ call: CAPPluginCall) {
        call.resolve(WatchBridge.shared.statusPayload())
    }

    @objc func update(_ call: CAPPluginCall) {
        let snapshot: [String: Any] = [
            "name": call.getString("name") ?? "Vela",
            "level": call.getInt("level") ?? 1,
            "exp": call.getInt("exp") ?? 0,
            "score": call.getInt("score") ?? 0,
            "mood": call.getString("mood") ?? "happy",
            "streak": call.getInt("streak") ?? 0,
            "steps": call.getInt("steps") ?? 0,
            "water": call.getDouble("water") ?? 0,
            "sleepHours": call.getDouble("sleepHours") ?? 0,
            "workoutMinutes": call.getInt("workoutMinutes") ?? 0,
            "activeEnergyKcal": call.getInt("activeEnergyKcal") ?? 0,
            "updatedAt": call.getString("updatedAt") ?? ISO8601DateFormatter().string(from: Date())
        ]

        call.resolve(WatchBridge.shared.update(snapshot: snapshot))
    }
}
