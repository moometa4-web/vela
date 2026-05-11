import Capacitor
import Foundation

@objc(VelaDeepLinkPlugin)
class VelaDeepLinkPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "VelaDeepLinkPlugin"
    let jsName = "VelaDeepLink"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getLaunchUrl", returnType: CAPPluginReturnPromise)
    ]

    private static weak var shared: VelaDeepLinkPlugin?
    private static var latestUrl: String?

    override func load() {
        VelaDeepLinkPlugin.shared = self
        if let latestUrl = VelaDeepLinkPlugin.latestUrl {
            notifyListeners("deepLinkOpen", data: ["url": latestUrl], retainUntilConsumed: true)
        }
    }

    @objc func getLaunchUrl(_ call: CAPPluginCall) {
        call.resolve(["url": VelaDeepLinkPlugin.latestUrl ?? NSNull()])
    }

    static func handle(_ url: URL) {
        let urlString = url.absoluteString
        latestUrl = urlString

        DispatchQueue.main.async {
            shared?.notifyListeners("deepLinkOpen", data: ["url": urlString], retainUntilConsumed: true)
        }
    }
}
