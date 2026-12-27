// The iPhone app: a full-screen window on the Cap Nhanh page. What the page can do is the page's own work, so a new version of it needs no
// new app; this only gives it what Safari would: its dialogs, links, and a way back when there is no network or the memory ran out.
import AVFoundation
import UIKit
import WebKit

let home = URL(string: "https://cap-nhanh.khangdayn3.workers.dev/")!

final class Page: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private var web: WKWebView!
    private let offline = UIStackView(), reason = UILabel()

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        let dark = UIColor(red: 14 / 255, green: 15 / 255, blue: 19 / 255, alpha: 1), setup = WKWebViewConfiguration()
        setup.allowsInlineMediaPlayback = true
        setup.applicationNameForUserAgent = "Version/\(UIDevice.current.systemVersion) Mobile/15E148 Safari/604.1" // libraries of the page look for Safari to work around its bugs
        web = WKWebView(frame: view.bounds, configuration: setup)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = dark
        view.backgroundColor = dark
        web.scrollView.contentInsetAdjustmentBehavior = .never // the page keeps clear of the notch itself
        view.addSubview(web)

        let again = UIButton(configuration: .filled(), primaryAction: UIAction(title: "Thử lại") { [weak self] _ in self?.open() })
        reason.textColor = .white
        reason.numberOfLines = 0
        reason.textAlignment = .center
        offline.axis = .vertical
        offline.spacing = 16
        offline.isHidden = true
        offline.translatesAutoresizingMaskIntoConstraints = false
        offline.addArrangedSubview(reason)
        offline.addArrangedSubview(again)
        view.addSubview(offline)
        NSLayoutConstraint.activate([offline.centerXAnchor.constraint(equalTo: view.centerXAnchor), offline.centerYAnchor.constraint(equalTo: view.centerYAnchor), offline.widthAnchor.constraint(lessThanOrEqualTo: view.widthAnchor, constant: -48)])
        open()
    }

    private func open() {
        offline.isHidden = true
        web.isHidden = false
        web.load(URLRequest(url: home))
    }

    // MARK: navigation

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }
        reason.text = "Không mở được app. Hãy kiểm tra mạng.\n\n\(error.localizedDescription)"
        web.isHidden = true
        offline.isHidden = false
        #if PROBE
        note("failed: \(error)")
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { self.open() }
        #endif
    }

    /// iOS ends the page when it takes too much memory. Its projects are stored, so it can start anew.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, action.targetFrame?.isMainFrame != false, url.scheme?.hasPrefix("http") == true, url.host != home.host else { return decisionHandler(.allow) }
        UIApplication.shared.open(url)
        decisionHandler(.cancel)
    }

    #if PROBE
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        note("loaded")
        Task {
            do { note("PROBE \(try await webView.callAsyncJavaScript(probe, contentWorld: .page) ?? "nothing")") } catch { note("PROBE failed \(error)") }
        }
    }
    #endif

    // MARK: dialogs of the page

    private func ask(_ message: String, _ actions: [UIAlertAction], field: String? = nil) -> UIAlertController {
        let sheet = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        if let field { sheet.addTextField { $0.text = field } }
        actions.forEach(sheet.addAction)
        present(sheet, animated: true)
        return sheet
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        _ = ask(message, [UIAlertAction(title: "OK", style: .default) { _ in completionHandler() }])
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        _ = ask(message, [UIAlertAction(title: "Hủy", style: .cancel) { _ in completionHandler(false) }, UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) }])
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        weak var sheet: UIAlertController?
        sheet = ask(prompt, [UIAlertAction(title: "Hủy", style: .cancel) { _ in completionHandler(nil) }, UIAlertAction(title: "OK", style: .default) { _ in completionHandler(sheet?.textFields?.first?.text ?? "") }], field: defaultText ?? "")
    }
}

final class App: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        try? AVAudioSession.sharedInstance().setCategory(.playback) // heard also when the silent switch is on
        return true
    }

    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let setup = UISceneConfiguration(name: nil, sessionRole: session.role)
        setup.delegateClass = Scene.self
        return setup
    }
}

final class Scene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        window = UIWindow(windowScene: scene)
        window?.rootViewController = Page()
        window?.makeKeyAndVisible()
    }
}

UIApplicationMain(CommandLine.argc, CommandLine.unsafeArgv, nil, NSStringFromClass(App.self))
