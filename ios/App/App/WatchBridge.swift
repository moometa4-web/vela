import Foundation
import WatchConnectivity

extension Notification.Name {
    static let velaWatchWaterLogged = Notification.Name("vela.watch.waterLogged")
}

final class WatchBridge: NSObject, WCSessionDelegate {
    static let shared = WatchBridge()

    private let defaultsKey = "vela.watch.latestSnapshot"
    private let dateFormatter = ISO8601DateFormatter()
    private var latestSnapshot: [String: Any] = [:]

    private override init() {
        super.init()
        latestSnapshot = storedSnapshot()
    }

    func start() {
        guard WCSession.isSupported() else { return }

        let session = WCSession.default
        session.delegate = self
        session.activate()
    }

    @discardableResult
    func update(snapshot: [String: Any]) -> [String: Any] {
        latestSnapshot = normalizedSnapshot(snapshot)
        persistLatestSnapshot()
        sendLatestSnapshot()
        return statusPayload()
    }

    func statusPayload() -> [String: Any] {
        guard WCSession.isSupported() else {
            return [
                "available": false,
                "paired": false,
                "watchAppInstalled": false,
                "reachable": false
            ]
        }

        let session = WCSession.default
        return [
            "available": true,
            "paired": session.isPaired,
            "watchAppInstalled": session.isWatchAppInstalled,
            "reachable": session.isReachable,
            "activationState": activationStateName(session.activationState)
        ]
    }

    private func sendLatestSnapshot() {
        guard WCSession.isSupported() else { return }

        let session = WCSession.default
        guard session.activationState == .activated else { return }

        do {
            try session.updateApplicationContext(latestSnapshot)
        } catch {
            // The next activation/update will retry with the latest stored snapshot.
        }

        if session.isReachable {
            session.sendMessage(latestSnapshot, replyHandler: nil, errorHandler: nil)
        } else {
            session.transferUserInfo(latestSnapshot)
        }
    }

    private func persistLatestSnapshot() {
        UserDefaults.standard.set(latestSnapshot, forKey: defaultsKey)
    }

    private func storedSnapshot() -> [String: Any] {
        if let snapshot = UserDefaults.standard.dictionary(forKey: defaultsKey) {
            return normalizedSnapshot(snapshot)
        }

        return normalizedSnapshot([:])
    }

    private func normalizedSnapshot(_ snapshot: [String: Any]) -> [String: Any] {
        [
            "name": stringValue(snapshot["name"], fallback: "Vela"),
            "level": intValue(snapshot["level"], fallback: 1),
            "exp": intValue(snapshot["exp"], fallback: 0),
            "score": intValue(snapshot["score"], fallback: 0),
            "mood": stringValue(snapshot["mood"], fallback: "happy"),
            "streak": intValue(snapshot["streak"], fallback: 0),
            "steps": intValue(snapshot["steps"], fallback: 0),
            "water": doubleValue(snapshot["water"], fallback: 0),
            "sleepHours": doubleValue(snapshot["sleepHours"], fallback: 0),
            "workoutMinutes": intValue(snapshot["workoutMinutes"], fallback: 0),
            "activeEnergyKcal": intValue(snapshot["activeEnergyKcal"], fallback: 0),
            "updatedAt": stringValue(snapshot["updatedAt"], fallback: dateFormatter.string(from: Date()))
        ]
    }

    @discardableResult
    private func handleIncomingPayload(_ payload: [String: Any]) -> Bool {
        guard stringValue(payload["action"], fallback: "") == "addWater" else {
            return false
        }

        let amount = max(0, doubleValue(payload["amount"], fallback: 1))
        guard amount > 0 else { return false }

        let updatedAt = stringValue(payload["updatedAt"], fallback: dateFormatter.string(from: Date()))
        var mergedSnapshot = latestSnapshot
        mergedSnapshot["water"] = min(99, doubleValue(latestSnapshot["water"], fallback: 0) + amount)
        mergedSnapshot["updatedAt"] = updatedAt
        latestSnapshot = normalizedSnapshot(mergedSnapshot)
        persistLatestSnapshot()

        NotificationCenter.default.post(
            name: .velaWatchWaterLogged,
            object: nil,
            userInfo: [
                "amount": amount,
                "water": latestSnapshot["water"] ?? 0,
                "updatedAt": updatedAt,
                "source": "watch"
            ]
        )

        return true
    }

    private func stringValue(_ value: Any?, fallback: String) -> String {
        if let value = value as? String, !value.isEmpty { return value }
        return fallback
    }

    private func intValue(_ value: Any?, fallback: Int) -> Int {
        if let value = value as? Int { return value }
        if let value = value as? Double { return Int(value.rounded()) }
        if let value = value as? NSNumber { return value.intValue }
        if let value = value as? String, let number = Int(value) { return number }
        return fallback
    }

    private func doubleValue(_ value: Any?, fallback: Double) -> Double {
        if let value = value as? Double { return value }
        if let value = value as? Int { return Double(value) }
        if let value = value as? NSNumber { return value.doubleValue }
        if let value = value as? String, let number = Double(value) { return number }
        return fallback
    }

    private func activationStateName(_ state: WCSessionActivationState) -> String {
        switch state {
        case .notActivated:
            return "notActivated"
        case .inactive:
            return "inactive"
        case .activated:
            return "activated"
        @unknown default:
            return "unknown"
        }
    }

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        if activationState == .activated {
            sendLatestSnapshot()
        }
    }

    func sessionReachabilityDidChange(_ session: WCSession) {
        if session.isReachable {
            sendLatestSnapshot()
        }
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        handleIncomingPayload(message)
        sendLatestSnapshot()
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        handleIncomingPayload(message)
        replyHandler(latestSnapshot)
        sendLatestSnapshot()
    }

    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        if handleIncomingPayload(userInfo) {
            sendLatestSnapshot()
        }
    }

    func sessionDidBecomeInactive(_ session: WCSession) {}

    func sessionDidDeactivate(_ session: WCSession) {
        session.activate()
    }
}
