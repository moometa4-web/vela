import Foundation
import WatchConnectivity

struct WatchSnapshot: Codable, Equatable {
    var name: String
    var level: Int
    var exp: Int
    var score: Int
    var mood: String
    var streak: Int
    var steps: Int
    var water: Double
    var sleepHours: Double
    var workoutMinutes: Int
    var activeEnergyKcal: Int
    var updatedAt: String

    static let fallback = WatchSnapshot(
        name: "Vela",
        level: 1,
        exp: 0,
        score: 75,
        mood: "happy",
        streak: 0,
        steps: 0,
        water: 0,
        sleepHours: 0,
        workoutMinutes: 0,
        activeEnergyKcal: 0,
        updatedAt: ISO8601DateFormatter().string(from: Date())
    )
}

final class WatchConnectivityStore: NSObject, ObservableObject, WCSessionDelegate {
    @Published var snapshot: WatchSnapshot = .fallback
    @Published var connectionText = "พร้อมใช้งาน"

    private let defaultsKey = "vela.watch.snapshot"

    override init() {
        super.init()
        snapshot = loadSnapshot()
        startSession()
    }

    private func startSession() {
        guard WCSession.isSupported() else {
            connectionText = "โหมดนาฬิกา"
            return
        }

        let session = WCSession.default
        session.delegate = self
        session.activate()
    }

    private func applyPayload(_ payload: [String: Any]) {
        let nextSnapshot = WatchSnapshot(
            name: stringValue(payload["name"], fallback: snapshot.name),
            level: intValue(payload["level"], fallback: snapshot.level),
            exp: intValue(payload["exp"], fallback: snapshot.exp),
            score: min(100, max(0, intValue(payload["score"], fallback: snapshot.score))),
            mood: stringValue(payload["mood"], fallback: snapshot.mood),
            streak: intValue(payload["streak"], fallback: snapshot.streak),
            steps: intValue(payload["steps"], fallback: snapshot.steps),
            water: min(99, max(0, doubleValue(payload["water"], fallback: snapshot.water))),
            sleepHours: doubleValue(payload["sleepHours"], fallback: snapshot.sleepHours),
            workoutMinutes: intValue(payload["workoutMinutes"], fallback: snapshot.workoutMinutes),
            activeEnergyKcal: intValue(payload["activeEnergyKcal"], fallback: snapshot.activeEnergyKcal),
            updatedAt: stringValue(payload["updatedAt"], fallback: ISO8601DateFormatter().string(from: Date()))
        )

        DispatchQueue.main.async {
            self.snapshot = nextSnapshot
            self.connectionText = "อัปเดตแล้ว"
            self.saveSnapshot(nextSnapshot)
        }
    }

    private func saveSnapshot(_ snapshot: WatchSnapshot) {
        if let data = try? JSONEncoder().encode(snapshot) {
            UserDefaults.standard.set(data, forKey: defaultsKey)
        }
    }

    private func loadSnapshot() -> WatchSnapshot {
        guard let data = UserDefaults.standard.data(forKey: defaultsKey),
              let snapshot = try? JSONDecoder().decode(WatchSnapshot.self, from: data) else {
            return .fallback
        }

        return snapshot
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

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        DispatchQueue.main.async {
            self.connectionText = activationState == .activated ? "เชื่อมต่อ iPhone" : "รอ iPhone"
        }

        if activationState == .activated, !session.receivedApplicationContext.isEmpty {
            applyPayload(session.receivedApplicationContext)
        }

        requestSnapshot()
    }

    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        applyPayload(applicationContext)
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        applyPayload(message)
    }

    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        applyPayload(userInfo)
    }

#if os(iOS)
    func sessionDidBecomeInactive(_ session: WCSession) {
        DispatchQueue.main.async {
            self.connectionText = "รอ iPhone"
        }
    }

    func sessionDidDeactivate(_ session: WCSession) {
        session.activate()
    }
#endif

    func requestSnapshot() {
        guard WCSession.isSupported() else { return }

        let session = WCSession.default
        guard session.activationState == .activated, session.isReachable else { return }

        session.sendMessage(["request": "snapshot"], replyHandler: { [weak self] reply in
            self?.applyPayload(reply)
        }, errorHandler: nil)
    }

    func addWater() {
        let amount = 1.0
        let updatedAt = ISO8601DateFormatter().string(from: Date())
        let nextWater = min(99, snapshot.water + amount)

        applyPayload([
            "water": nextWater,
            "updatedAt": updatedAt
        ])

        guard WCSession.isSupported() else { return }

        let session = WCSession.default
        guard session.activationState == .activated else {
            DispatchQueue.main.async {
                self.connectionText = "บันทึกน้ำแล้ว"
            }
            return
        }

        let message: [String: Any] = [
            "action": "addWater",
            "amount": amount,
            "updatedAt": updatedAt
        ]

        if session.isReachable {
            session.sendMessage(message, replyHandler: { [weak self] reply in
                self?.applyPayload(reply)
            }, errorHandler: { [weak self] _ in
                session.transferUserInfo(message)
                DispatchQueue.main.async {
                    self?.connectionText = "รอซิงก์ iPhone"
                }
            })
        } else {
            session.transferUserInfo(message)
            DispatchQueue.main.async {
                self.connectionText = "รอซิงก์ iPhone"
            }
        }
    }
}
