import AuthenticationServices
import Capacitor
import CryptoKit
import Foundation
import Security
import UIKit

@objc(AppleAuthPlugin)
public class AppleAuthPlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public let identifier = "AppleAuthPlugin"
    public let jsName = "VelaAppleAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise)
    ]

    private var pendingCall: CAPPluginCall?
    private var currentNonce: String?

    @objc func getStatus(_ call: CAPPluginCall) {
        call.resolve([
            "available": true,
            "platform": "ios",
            "message": ""
        ])
    }

    @objc func signIn(_ call: CAPPluginCall) {
        guard pendingCall == nil else {
            call.reject("Another Sign in with Apple request is already running.")
            return
        }

        let nonce = randomNonceString()
        currentNonce = nonce
        pendingCall = call

        let provider = ASAuthorizationAppleIDProvider()
        let request = provider.createRequest()
        request.requestedScopes = [.fullName, .email]
        request.nonce = sha256(nonce)

        let controller = ASAuthorizationController(authorizationRequests: [request])
        controller.delegate = self
        controller.presentationContextProvider = self
        controller.performRequests()
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let call = pendingCall else {
            clearPendingSignIn()
            return
        }

        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential else {
            call.reject("Apple did not return an Apple ID credential.")
            clearPendingSignIn()
            return
        }

        guard let identityToken = credential.identityToken,
              let idToken = String(data: identityToken, encoding: .utf8),
              !idToken.isEmpty else {
            call.reject("Apple did not return an identity token.")
            clearPendingSignIn()
            return
        }

        let authorizationCode = credential.authorizationCode.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        let fullName = formatFullName(credential.fullName)

        call.resolve([
            "available": true,
            "platform": "ios",
            "message": "",
            "idToken": idToken,
            "nonce": currentNonce ?? "",
            "authorizationCode": authorizationCode,
            "user": credential.user,
            "email": credential.email ?? "",
            "fullName": fullName
        ])
        clearPendingSignIn()
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        guard let call = pendingCall else {
            clearPendingSignIn()
            return
        }

        if let authError = error as? ASAuthorizationError, authError.code == .canceled {
            call.reject("Sign in with Apple was cancelled.")
        } else {
            call.reject("Could not complete Sign in with Apple.", nil, error)
        }
        clearPendingSignIn()
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        if let window = bridge?.viewController?.view.window {
            return window
        }

        return UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap { $0.windows }
            .first { $0.isKeyWindow } ?? ASPresentationAnchor()
    }

    private func clearPendingSignIn() {
        pendingCall = nil
        currentNonce = nil
    }

    private func formatFullName(_ nameComponents: PersonNameComponents?) -> String {
        guard let nameComponents else {
            return ""
        }

        return PersonNameComponentsFormatter.localizedString(from: nameComponents, style: .default)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func sha256(_ input: String) -> String {
        let inputData = Data(input.utf8)
        let hashedData = SHA256.hash(data: inputData)
        return hashedData.map { String(format: "%02x", $0) }.joined()
    }

    private func randomNonceString(length: Int = 32) -> String {
        precondition(length > 0)
        let charset = Array("0123456789ABCDEFGHIJKLMNOPQRSTUVXYZabcdefghijklmnopqrstuvwxyz-._")
        var result = ""
        var remainingLength = length

        while remainingLength > 0 {
            var randomBytes = [UInt8](repeating: 0, count: 16)
            let status = SecRandomCopyBytes(kSecRandomDefault, randomBytes.count, &randomBytes)
            if status != errSecSuccess {
                fatalError("Unable to generate secure random bytes for Apple sign-in nonce.")
            }

            randomBytes.forEach { byte in
                if remainingLength == 0 {
                    return
                }

                if Int(byte) < charset.count {
                    result.append(charset[Int(byte)])
                    remainingLength -= 1
                }
            }
        }

        return result
    }
}
