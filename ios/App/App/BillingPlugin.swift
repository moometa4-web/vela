import Foundation
import Capacitor
import StoreKit

@objc(BillingPlugin)
public class BillingPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BillingPlugin"
    public let jsName = "VelaBilling"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchaseMonthly", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise)
    ]

    private let defaultProductId = "com.vela.health.premium.monthly"
    private let isoFormatter = ISO8601DateFormatter()

    private struct VerifiedTransactionSnapshot {
        let transaction: Transaction
        let signedTransactionJws: String
    }

    @objc func getStatus(_ call: CAPPluginCall) {
        let productId = call.getString("productId") ?? defaultProductId

        Task {
            do {
                let product = try await loadProduct(productId: productId)
                let payload = await statusPayload(productId: productId, product: product, message: "")
                call.resolve(payload)
            } catch {
                call.resolve(await statusPayload(productId: productId, product: nil, message: error.localizedDescription))
            }
        }
    }

    @objc func purchaseMonthly(_ call: CAPPluginCall) {
        let productId = call.getString("productId") ?? defaultProductId
        let appAccountTokenValue = call.getString("appAccountToken") ?? ""

        Task {
            do {
                guard let product = try await loadProduct(productId: productId) else {
                    call.reject("Subscription product was not found in StoreKit. Check App Store Connect product id.")
                    return
                }

                let result: Product.PurchaseResult
                if let appAccountToken = UUID(uuidString: appAccountTokenValue) {
                    result = try await product.purchase(options: [.appAccountToken(appAccountToken)])
                } else {
                    result = try await product.purchase()
                }

                switch result {
                case .success(let verification):
                    let transaction = try checkVerified(verification)
                    await transaction.finish()
                    let payload = await statusPayload(productId: productId, product: product, message: "Purchase verified.")
                    call.resolve(payload)
                case .userCancelled:
                    call.resolve(await statusPayload(productId: productId, product: product, message: "Purchase cancelled."))
                case .pending:
                    call.resolve(await statusPayload(productId: productId, product: product, message: "Purchase pending approval."))
                @unknown default:
                    call.resolve(await statusPayload(productId: productId, product: product, message: "Purchase status is unknown."))
                }
            } catch {
                call.reject("Could not start StoreKit purchase.", nil, error)
            }
        }
    }

    @objc func restore(_ call: CAPPluginCall) {
        let productId = call.getString("productId") ?? defaultProductId

        Task {
            do {
                try await AppStore.sync()
                let product = try await loadProduct(productId: productId)
                let payload = await statusPayload(productId: productId, product: product, message: "Purchases restored.")
                call.resolve(payload)
            } catch {
                call.reject("Could not restore StoreKit purchases.", nil, error)
            }
        }
    }

    private func loadProduct(productId: String) async throws -> Product? {
        try await Product.products(for: [productId]).first
    }

    private func statusPayload(productId: String, product: Product?, message: String) async -> [String: Any] {
        let snapshot = await currentVerifiedTransaction(productId: productId)
        let transaction = snapshot?.transaction
          let now = Date()
          let expiresAt = transaction?.expirationDate
          let isRevoked = transaction?.revocationDate != nil
          let isCurrent = !isRevoked && expiresAt.map { $0 > now } ?? (transaction != nil)
          let isIntroOffer = transaction?.offerType == .introductory
          let status = isRevoked ? "revoked" : isCurrent ? (isIntroOffer ? "trial" : "active") : transaction == nil ? "free" : "expired"

          return [
            "available": true,
            "platform": "ios",
            "productId": productId,
            "displayName": product?.displayName ?? "",
            "displayPrice": product?.displayPrice ?? "",
            "message": message,
            "status": status,
              "entitlement": isCurrent ? "premium" : "free",
              "source": "storekit",
              "startedAt": isoString(transaction?.purchaseDate),
              "trialEndsAt": isIntroOffer ? isoString(expiresAt) : "",
              "currentPeriodEndsAt": isoString(expiresAt),
              "renewsAt": isoString(expiresAt),
              "lastVerifiedAt": isoFormatter.string(from: now),
              "originalTransactionId": transaction.map { String($0.originalID) } ?? "",
              "environment": "unknown",
              "signedTransactionJws": snapshot?.signedTransactionJws ?? ""
          ]
      }

    private func currentVerifiedTransaction(productId: String) async -> VerifiedTransactionSnapshot? {
        for await result in Transaction.currentEntitlements {
            guard case .verified(let transaction) = result else {
                continue
            }
            guard transaction.productID == productId else {
                continue
            }
            return VerifiedTransactionSnapshot(transaction: transaction, signedTransactionJws: result.jwsRepresentation)
        }

        return nil
    }

    private func checkVerified<T>(_ result: VerificationResult<T>) throws -> T {
        switch result {
        case .verified(let safe):
            return safe
        case .unverified(_, let error):
            throw error
        }
    }

    private func isoString(_ date: Date?) -> String {
        guard let date else {
            return ""
        }
        return isoFormatter.string(from: date)
    }
}
