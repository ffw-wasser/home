import SwiftUI
import WebKit
import UIKit
import SafariServices
import AVFoundation

struct PortalWebView: UIViewRepresentable {
    @ObservedObject var model: PortalModel
    func makeCoordinator() -> Coordinator { Coordinator(model) }
    func makeUIView(context: Context) -> WKWebView {
        model.web.navigationDelegate = context.coordinator
        model.web.uiDelegate = context.coordinator
        let controller = model.web.configuration.userContentController
        controller.removeScriptMessageHandler(forName: "h2oPdf")
        controller.add(WeakPdfHandler(context.coordinator), name: "h2oPdf")
        controller.removeScriptMessageHandler(forName: "h2oHaptics")
        controller.add(WeakPdfHandler(context.coordinator), name: "h2oHaptics")
        controller.removeScriptMessageHandler(forName: "h2oWidget")
        controller.add(WeakPdfHandler(context.coordinator), name: "h2oWidget")
        controller.removeScriptMessageHandler(forName: "h2oNotifications")
        controller.add(WeakPdfHandler(context.coordinator), name: "h2oNotifications")
        if let url = Bundle.main.url(forResource: "ios-entry", withExtension: "js"), let script = try? String(contentsOf: url, encoding: .utf8) {
            controller.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        }
        if let url = Bundle.main.url(forResource: "pdf-export", withExtension: "js"), let script = try? String(contentsOf: url, encoding: .utf8) {
            controller.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        }
        NativePdfPresenter.clean()
        return model.web
    }
    func updateUIView(_ view: WKWebView, context: Context) {}
    final class WeakPdfHandler: NSObject, WKScriptMessageHandler {
        weak var target: Coordinator?
        init(_ target: Coordinator) { self.target = target }
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) { target?.userContentController(controller, didReceive: message) }
    }
    @MainActor final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
        private let model: PortalModel
        private let pullHaptic = UISelectionFeedbackGenerator()
        private var lastPullHaptic: TimeInterval = -1
        private let openURL: @MainActor (URL) async -> Bool
        init(_ model: PortalModel, openURL: @escaping @MainActor (URL) async -> Bool = { await UIApplication.shared.open($0, options: [:]) }) {
            self.model = model; self.openURL = openURL
        }
        func openCalendarDay(_ date: Date) async {
            guard !model.review, PortalLinks.host == "ffw-wasser.github.io" else { return }
            let url = URL(string: "calshow:\(Int(date.timeIntervalSinceReferenceDate))")!
            if await openURL(url) { return }
            if !(await openURL(PortalLinks.calendarDayFallback(date))) {
                model.message = "Der Kalender konnte nicht geöffnet werden. Bitte erneut versuchen."
            }
        }
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            let origin = message.frameInfo.securityOrigin
            guard ["h2oPdf", "h2oWidget", "h2oNotifications", "h2oHaptics"].contains(message.name), message.frameInfo.isMainFrame, origin.protocol == "https", origin.host == PortalLinks.host, [0,443].contains(origin.port),
                  let frameURL = message.frameInfo.request.url, PortalLinks.trusted(frameURL),
                  let webView = message.webView, let url = webView.url, PortalLinks.trusted(url) else { return }
            if message.name == "h2oHaptics" {
                guard let body = message.body as? [String: String], body.count == 1,
                      let action = body["action"], ["prepare", "threshold"].contains(action) else { return }
                if action == "prepare" { pullHaptic.prepare() }
                else {
                    let now = ProcessInfo.processInfo.systemUptime
                    guard now - lastPullHaptic >= 0.7 else { return }
                    lastPullHaptic = now; pullHaptic.selectionChanged()
                }
                return
            }
            if message.name == "h2oWidget" {
                H2OWidgetBridge.accept(message.body)
                return
            }
            if message.name == "h2oNotifications" {
                if model.review {
                    guard let body = message.body as? [String: String], let id = body["id"],
                          id.range(of: "^[a-f0-9-]{36}$", options: .regularExpression) != nil else { return }
                    let reply = ["id": id, "permission": "unavailable"]
                    if let data = try? JSONSerialization.data(withJSONObject: reply), let json = String(data: data, encoding: .utf8) {
                        webView.evaluateJavaScript("window.dispatchEvent(new CustomEvent('h2o-native-notifications', {detail: \(json)}))")
                    }
                    return
                }
                NativeNotifications.handle(message.body, web: webView)
                return
            }
            NativePdfPresenter.show(body: message.body, webView: webView) { self.model.message = $0 }
        }
        func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                     initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                     decisionHandler: @escaping @MainActor @Sendable (WKPermissionDecision) -> Void) {
            func isPortalCamera() -> Bool {
                type == .camera && webView === model.web && !model.review &&
                    PortalLinks.permitsCamera(originScheme: origin.protocol, originHost: origin.host,
                                              originPort: origin.port, frameURL: frame.request.url,
                                              currentURL: webView.url, mainFrame: frame.isMainFrame)
            }
            guard isPortalCamera() else { decisionHandler(.deny); return }

            switch AVCaptureDevice.authorizationStatus(for: .video) {
            case .authorized:
                decisionHandler(.grant)
            case .notDetermined:
                Task { @MainActor in
                    let allowed = await AVCaptureDevice.requestAccess(for: .video)
                    decisionHandler(allowed && isPortalCamera() ? .grant : .deny)
                }
            case .denied, .restricted:
                decisionHandler(.deny)
            @unknown default:
                decisionHandler(.deny)
            }
        }
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard action.targetFrame?.isMainFrame != false else { decisionHandler(.allow); return }
            guard let url = action.request.url else { decisionHandler(.cancel); return }
            if let source = webView.url,
               model.requestReview(from: source, to: url, mainFrame: action.sourceFrame.isMainFrame,
                                   userInitiated: action.navigationType == .linkActivated) {
                decisionHandler(.cancel); return
            }
            if model.review && PortalLinks.isPublicPrivacy(url) { UIApplication.shared.open(url); decisionHandler(.cancel); return }
            if model.review && !PortalLinks.isReview(url) {
                model.message = "Prüfdemo: Externe Aufrufe, Zahlungen und Kalenderinstallationen sind gesperrt."
                decisionHandler(.cancel); return
            }
            if !model.review && PortalLinks.isReview(url) { decisionHandler(.cancel); return }
            if !model.review, let source = action.sourceFrame.request.url,
               PortalLinks.opensRadioVideo(from: source, to: url, mainFrame: action.sourceFrame.isMainFrame,
                                          userInitiated: action.navigationType == .linkActivated) {
                decisionHandler(.cancel)
                guard let controller = webView.window?.rootViewController, controller.presentedViewController == nil else {
                    model.message = "Das Video konnte nicht geöffnet werden. Bitte erneut versuchen."
                    return
                }
                let browser = SFSafariViewController(url: PortalLinks.radioVideo)
                browser.dismissButtonStyle = .close
                controller.present(browser, animated: true)
                return
            }
            if PortalLinks.trusted(url) {
                if let destination = PortalLinks.destination(url), destination != url {
                    decisionHandler(.cancel)
                    model.open(url)
                } else { decisionHandler(.allow) }
                return
            }
            if let source = webView.url,
               let date = PortalLinks.calendarDay(from: source, to: url, mainFrame: action.sourceFrame.isMainFrame, userInitiated: action.navigationType == .linkActivated) {
                Task { await self.openCalendarDay(date) }
                decisionHandler(.cancel); return
            }
            if action.navigationType == .linkActivated && PortalLinks.calendarSubscription(url) {
                UIApplication.shared.open(url); decisionHandler(.cancel); return
            }
            if action.navigationType == .linkActivated && ["https", "mailto", "tel"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
            decisionHandler(.cancel)
        }
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if action.targetFrame == nil, let url = action.request.url {
                if model.review && PortalLinks.isPublicPrivacy(url) { UIApplication.shared.open(url); return nil }
                if model.review { model.message = "Prüfdemo: Externe Aufrufe sind gesperrt."; return nil }
                if let source = webView.url,
                   let date = PortalLinks.calendarDay(from: source, to: url, mainFrame: action.sourceFrame.isMainFrame, userInitiated: action.navigationType == .linkActivated) {
                    Task { await self.openCalendarDay(date) }; return nil
                }
                if PortalLinks.trusted(url) { model.open(url) }
                else if ["https", "mailto", "tel"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
            }; return nil
        }
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { model.message = "" }
        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { if (error as NSError).code != NSURLErrorCancelled { model.message = "Portal nicht erreichbar. Prüfe deine Internetverbindung und tippe auf „Erneut laden“." } }
        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { model.message = "Die Verbindung wurde unterbrochen. Bitte tippe auf „Erneut laden“." }
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { model.message = "Die Ansicht wurde beendet. Bitte tippe auf „Erneut laden“." }
        func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
            guard let url = frame.request.url, frame.isMainFrame, PortalLinks.trusted(url) else { completionHandler(); return }
            let alert = UIAlertController(title: "H₂O Portal", message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() }); present(alert, webView: webView, fallback: completionHandler)
        }
        func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            guard let url = frame.request.url, frame.isMainFrame, PortalLinks.trusted(url) else { completionHandler(false); return }
            let alert = UIAlertController(title: "H₂O Portal", message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Abbrechen", style: .cancel) { _ in completionHandler(false) })
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) }); present(alert, webView: webView) { completionHandler(false) }
        }
        private func present(_ alert: UIAlertController, webView: WKWebView, fallback: () -> Void) {
            guard var controller = webView.window?.rootViewController else { fallback(); return }
            while let presented = controller.presentedViewController { controller = presented }
            controller.present(alert, animated: true)
        }
    }
}
