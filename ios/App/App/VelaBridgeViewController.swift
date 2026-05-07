import Capacitor

@objc(VelaBridgeViewController)
class VelaBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()

        bridge?.registerPluginInstance(HealthSyncPlugin())
        bridge?.registerPluginInstance(ReminderPlugin())
        bridge?.registerPluginInstance(BillingPlugin())
        bridge?.registerPluginInstance(AppleAuthPlugin())
        bridge?.registerPluginInstance(SecureStorePlugin())
        bridge?.registerPluginInstance(VelaDeepLinkPlugin())
        bridge?.registerPluginInstance(WatchSyncPlugin())
    }
}
