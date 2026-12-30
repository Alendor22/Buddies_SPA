import SwiftUI
import StoreKit
import WebKit
import VisionKit
import AVFoundation

@main
struct BuddiesApp: App {
    var body: some Scene { WindowGroup { Root() } }
}

struct Root: View {
    @StateObject private var session = Session()
    @Environment(\.scenePhase) private var phase
    var body: some View {
        VStack(spacing: 0) {
            Browser(session: session)
            if session.busy { ProgressView("Checking purchases…").padding() }
            if let notice = session.notice {
                HStack {
                    Text(notice).font(.footnote)
                    Button("Dismiss") { session.notice = nil }
                }.padding()
            }
            HStack {
                Button("Back") { session.web.goBack() }
                Spacer()
                Button("Reload") { session.web.reload() }
                Spacer()
                Button("Scan tag") { session.load("/scanner") }
            }.padding()
        }
        .sheet(isPresented: $session.showPlans) {
            NavigationStack {
                List {
                    Section("Buddies Plus") {
                        Text("Private PDFs, temporary caregiver notes, calendar reminders and pet passport exports.")
                        ForEach(session.products, id: \.id) { product in
                            Button(product.displayName + " · " + product.displayPrice +
                                   (product.id == session.monthly ? " / month" : " / year")) {
                                session.showPlans = false
                                Task { await session.buy(product) }
                            }
                        }
                        Text("Subscriptions renew automatically until cancelled in your Apple account.")
                    }
                    Button("Restore purchases") {
                        session.showPlans = false
                        Task { await session.restore() }
                    }
                    Link("Privacy policy", destination: session.origin.appendingPathComponent("privacy-policy"))
                    Link("Terms of use", destination: URL(string: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/")!)
                }.toolbar { Button("Close") { session.showPlans = false } }
            }
        }
        .sheet(isPresented: $session.scanning) {
            NavigationStack {
                CodeReader { code in
                    session.scanning = false
                    Task { _ = try? await session.web.callAsyncJavaScript(
                        "window.dispatchEvent(new CustomEvent('buddies:native-scan', {detail: code}))",
                        arguments: ["code": code], in: nil, contentWorld: .page) }
                }
                .toolbar { Button("Cancel") { session.scanning = false } }
            }
        }
        .task {
            for await update in StoreKit.Transaction.updates {
                if case .verified(let transaction) = update { await session.sync(transaction) }
            }
        }
        .onChange(of: phase) { state in
            if state == .active && session.web.url?.path == "/dashboard/account" { session.web.reload() }
        }
    }
}

struct Browser: UIViewRepresentable {
    @ObservedObject var session: Session
    func makeUIView(context: Context) -> WKWebView {
        session.web.navigationDelegate = session
        session.web.allowsBackForwardNavigationGestures = true
        session.web.configuration.userContentController.add(session, name: "store")
        if DataScannerViewController.isSupported {
            let script = WKUserScript(source: """
                window.BuddiesNativeScanner = {
                  start: () => window.webkit.messageHandlers.store.postMessage('scan'),
                  stop: () => window.webkit.messageHandlers.store.postMessage('stop')
                };
                """, injectionTime: .atDocumentStart, forMainFrameOnly: true)
            session.web.configuration.userContentController.addUserScript(script)
        }
        session.load("/")
        return session.web
    }
    func updateUIView(_ view: WKWebView, context: Context) {}
    static func dismantleUIView(_ view: WKWebView, coordinator: ()) {
        view.configuration.userContentController.removeScriptMessageHandler(forName: "store")
    }
}

@MainActor
final class Session: NSObject, ObservableObject, WKNavigationDelegate, WKScriptMessageHandler, WKDownloadDelegate {
    let web = WKWebView()
    let origin = URL(string: "https://" + (Bundle.main.object(forInfoDictionaryKey: "BuddiesHost") as? String ?? "invalid.invalid"))!
    @Published var scanning = false
    @Published var showPlans = false
    @Published var busy = false
    @Published var notice: String?
    var products = [Product]()
    var monthly = ""
    var token: UUID?
    var downloads = [ObjectIdentifier: URL]()

    func load(_ path: String) {
        if let url = URL(string: path, relativeTo: origin) { web.load(URLRequest(url: url)) }
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        let source = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, source.protocol == "https", source.host == origin.host,
              source.port == 0 || source.port == 443, !busy,
              let action = message.body as? String else { return }
        Task {
            if action == "stop" { scanning = false; return }
            if action == "scan", web.url?.path == "/scanner" {
                if await AVCaptureDevice.requestAccess(for: .video), DataScannerViewController.isAvailable {
                    scanning = true
                } else { notice = "Camera unavailable. Enter the tag manually." }
                return
            }
            guard web.url?.path == "/dashboard/plus" else { return }
            if action == "plans" { await plans() }
            if action == "restore" { await restore() }
        }
    }

    func billing(_ arguments: [String: String]) async throws -> [String: Any] {
        guard web.url?.host == origin.host, web.url?.scheme == "https" else { throw URLError(.badURL) }
        let result = try await web.callAsyncJavaScript("""
            if (location.origin !== allowed) throw Error('Origin');
            const response = await fetch('/api/billing', {method:'POST', redirect:'error',
              headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)});
            if (!response.ok) throw Error('Billing');
            return await response.json();
            """, arguments: ["payload": arguments, "allowed": origin.absoluteString], in: nil, contentWorld: .defaultClient)
        guard let data = result as? [String: Any] else { throw URLError(.badServerResponse) }
        return data
    }

    func plans() async {
        busy = true
        defer { busy = false }
        do {
            let data = try await billing(["action":"prepare"])
            guard let month = data["monthly"] as? String, let year = data["annual"] as? String,
                  let id = data["appAccountToken"] as? String, let uuid = UUID(uuidString: id)
            else { throw URLError(.cannotParseResponse) }
            monthly = month
            token = uuid
            products = try await Product.products(for: [month, year]).filter { $0.type == .autoRenewable }
            guard !products.isEmpty else { throw URLError(.resourceUnavailable) }
            showPlans = true
        } catch { notice = "Plans unavailable. Check your connection and sign in again." }
    }

    func buy(_ product: Product) async {
        guard let token, !busy else { return }
        busy = true
        defer { busy = false }
        do {
            switch try await product.purchase(options: [.appAccountToken(token)]) {
            case .success(.verified(let transaction)): await sync(transaction)
            case .userCancelled: break
            case .pending: notice = "Waiting for purchase approval."
            default: notice = "Purchase could not be verified."
            }
        } catch { notice = "Purchase unavailable. Please retry." }
    }

    @discardableResult
    func sync(_ transaction: StoreKit.Transaction) async -> Bool {
        if transaction.revocationDate != nil || (transaction.expirationDate ?? .distantFuture) <= Date() {
            await transaction.finish()
            web.reload()
            return false
        }
        do {
            let result = try await billing(["action":"restore", "originalTransactionId":String(transaction.originalID)])
            guard result["plan"] as? String == "plus" else { return false }
            await transaction.finish()
            notice = "Buddies Plus is active."
            web.reload()
            return true
        } catch { notice = "Sign in with the purchasing Buddies account and restore purchases."; return false }
    }

    func restore() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            try await AppStore.sync()
            for await entry in StoreKit.Transaction.currentEntitlements {
                if case .verified(let transaction) = entry, await sync(transaction) { return }
            }
            notice = "No matching active subscription found."
        } catch { notice = "Restore unavailable. Please retry." }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if action.targetFrame?.isMainFrame == false { decisionHandler(.allow); return }
        if url.scheme == "https", url.host == origin.host, url.port == nil || url.port == 443 {
            if action.targetFrame == nil { web.load(action.request); decisionHandler(.cancel) }
            else { decisionHandler(.allow) }
            return
        }
        decisionHandler(.cancel)
        if ["https","mailto","tel"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let file = response.response as? HTTPURLResponse
        decisionHandler(file?.url?.path == "/api/plus" && file?.statusCode == 200 ? .download : .allow)
    }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + "-" + (suggestedFilename as NSString).lastPathComponent)
        downloads[ObjectIdentifier(download)] = file
        completionHandler(file)
    }
    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.completionWithItemsHandler = { _,_,_,_ in try? FileManager.default.removeItem(at: file) }
        web.window?.rootViewController?.present(sheet, animated: true)
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { notice = "Could not connect. Tap Reload to retry." }
    }
}

struct CodeReader: UIViewControllerRepresentable {
    let receive: (String) -> Void
    func makeCoordinator() -> Coordinator { Coordinator(receive) }
    func makeUIViewController(context: Context) -> DataScannerViewController {
        let view = DataScannerViewController(recognizedDataTypes: [.barcode(symbologies: [.qr])],
            recognizesMultipleItems: false, isHighlightingEnabled: true)
        view.delegate = context.coordinator
        DispatchQueue.main.async { try? view.startScanning() }
        return view
    }
    func updateUIViewController(_ controller: DataScannerViewController, context: Context) {}
    static func dismantleUIViewController(_ controller: DataScannerViewController, coordinator: Coordinator) {
        controller.stopScanning()
    }
    final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        var receive: ((String) -> Void)?
        init(_ receive: @escaping (String) -> Void) { self.receive = receive }
        func dataScanner(_ dataScanner: DataScannerViewController, didAdd addedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            for item in addedItems {
                if case .barcode(let barcode) = item, let code = barcode.payloadStringValue {
                    receive?(code)
                    receive = nil
                    return
                }
            }
        }
    }
}
