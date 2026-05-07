import Foundation
import Capacitor
import UserNotifications

@objc(ReminderPlugin)
public class ReminderPlugin: CAPPlugin, CAPBridgedPlugin, UNUserNotificationCenterDelegate {
    public let identifier = "ReminderPlugin"
    public let jsName = "VelaReminders"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scheduleDaily", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancelAll", returnType: CAPPluginReturnPromise)
    ]

    private let notificationCenter = UNUserNotificationCenter.current()
    private let identifierPrefix = "vela-"

    public override func load() {
        notificationCenter.delegate = self
    }

    @objc func getStatus(_ call: CAPPluginCall) {
        notificationCenter.getNotificationSettings { settings in
            DispatchQueue.main.async {
                call.resolve(self.statusPayload(settings.authorizationStatus))
            }
        }
    }

    @objc func requestPermission(_ call: CAPPluginCall) {
        notificationCenter.requestAuthorization(options: [.alert, .sound, .badge]) { _, error in
            if let error {
                DispatchQueue.main.async {
                    call.reject("Could not request notification permission.", nil, error)
                }
                return
            }

            self.notificationCenter.getNotificationSettings { settings in
                DispatchQueue.main.async {
                    call.resolve(self.statusPayload(settings.authorizationStatus))
                }
            }
        }
    }

    @objc func scheduleDaily(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), !id.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            call.reject("Reminder id is required.")
            return
        }
        guard let time = call.getString("time"), let dateComponents = dateComponents(from: time) else {
            call.reject("Reminder time must use HH:mm format.")
            return
        }

        let title = call.getString("title") ?? "Vela Reminder"
        let body = call.getString("body") ?? "Check in with Vela."
        let identifier = notificationIdentifier(for: id)

        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        content.userInfo = [
            "source": "vela",
            "reminderId": id
        ]

        let trigger = UNCalendarNotificationTrigger(dateMatching: dateComponents, repeats: true)
        let request = UNNotificationRequest(identifier: identifier, content: content, trigger: trigger)

        notificationCenter.removePendingNotificationRequests(withIdentifiers: [identifier])
        notificationCenter.add(request) { error in
            DispatchQueue.main.async {
                if let error {
                    call.reject("Could not schedule reminder.", nil, error)
                } else {
                    call.resolve([
                        "scheduled": true,
                        "id": id
                    ])
                }
            }
        }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), !id.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            call.reject("Reminder id is required.")
            return
        }

        let identifier = notificationIdentifier(for: id)
        notificationCenter.removePendingNotificationRequests(withIdentifiers: [identifier])
        notificationCenter.removeDeliveredNotifications(withIdentifiers: [identifier])
        call.resolve([
            "cancelled": true,
            "id": id
        ])
    }

    @objc func cancelAll(_ call: CAPPluginCall) {
        notificationCenter.getPendingNotificationRequests { requests in
            let identifiers = requests
                .map(\.identifier)
                .filter { $0.hasPrefix(self.identifierPrefix) }

            self.notificationCenter.removePendingNotificationRequests(withIdentifiers: identifiers)
            self.notificationCenter.removeDeliveredNotifications(withIdentifiers: identifiers)

            DispatchQueue.main.async {
                call.resolve([
                    "cancelled": identifiers.count
                ])
            }
        }
    }

    private func statusPayload(_ status: UNAuthorizationStatus) -> [String: Any] {
        [
            "available": true,
            "platform": "ios",
            "status": statusString(status)
        ]
    }

    private func statusString(_ status: UNAuthorizationStatus) -> String {
        switch status {
        case .notDetermined:
            return "notDetermined"
        case .denied:
            return "denied"
        case .authorized:
            return "authorized"
        case .provisional:
            return "provisional"
        case .ephemeral:
            return "ephemeral"
        @unknown default:
            return "unknown"
        }
    }

    private func notificationIdentifier(for id: String) -> String {
        "\(identifierPrefix)\(id.trimmingCharacters(in: .whitespacesAndNewlines))"
    }

    private func dateComponents(from time: String) -> DateComponents? {
        let parts = time.split(separator: ":")
        guard parts.count == 2,
              let hour = Int(parts[0]),
              let minute = Int(parts[1]),
              (0...23).contains(hour),
              (0...59).contains(minute) else {
            return nil
        }

        var components = DateComponents()
        components.hour = hour
        components.minute = minute
        components.second = 0
        return components
    }

    public func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        guard notification.request.identifier.hasPrefix(identifierPrefix) else {
            completionHandler([])
            return
        }

        if #available(iOS 14.0, *) {
            completionHandler([.banner, .sound, .badge, .list])
        } else {
            completionHandler([.alert, .sound, .badge])
        }
    }
}
