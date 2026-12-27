// Cap Nhanh for the iPhone. The buttons, lists and captions are a page that lies in the app itself; everything that touches video or sound
// is done by the phone: see Core.swift for what the page can ask, Film.swift and Look.swift for how a video is put together.
import AVFoundation
import UIKit
import WebKit

final class Page: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private(set) var web: WKWebView!
    private var core: Core!

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        let setup = WKWebViewConfiguration()
        core = Core(self)
        setup.setURLSchemeHandler(Post(), forURLScheme: Post.scheme)
        setup.userContentController.addScriptMessageHandler(core, contentWorld: .page, name: "core")
        #if PROBE
        setup.userContentController.addUserScript(WKUserScript(source: try! String(contentsOf: Bundle.main.url(forResource: "probe", withExtension: "js")!, encoding: .utf8), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        #endif
        setup.allowsInlineMediaPlayback = true
        setup.mediaTypesRequiringUserActionForPlayback = []
        setup.applicationNameForUserAgent = "Version/\(UIDevice.current.systemVersion) Mobile/15E148 Safari/604.1" // libraries of the page look for Safari to work around its bugs
        web = WKWebView(frame: view.bounds, configuration: setup)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = .clear // any other colour is painted right behind the page, over the preview
        web.scrollView.backgroundColor = .clear
        view.backgroundColor = UIColor(red: 14 / 255, green: 15 / 255, blue: 19 / 255, alpha: 1)
        web.scrollView.contentInsetAdjustmentBehavior = .never // the page keeps clear of the notch itself
        view.addSubview(web)
        web.scrollView.insertSubview(core.stage, at: 0) // below the page and moving along with it
        web.load(URLRequest(url: URL(string: Post.scheme + "://localhost/")!))
    }

    /// iOS ends the page when it takes too much memory. Its projects are stored, so it can start anew.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        #if PROBE
        note("the page was ended")
        #endif
        core.stage.clear()
        core.stage.frame = .zero
        webView.reload()
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, url.scheme?.hasPrefix("http") == true else { return decisionHandler(.allow) }
        UIApplication.shared.open(url)
        decisionHandler(.cancel)
    }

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

#if PROBE
/// Only in the build that GitHub tries out: a line for the log.
func note(_ line: String) {
    let file = URL.documentsDirectory.appending(path: "probe.log"), before = (try? String(contentsOf: file, encoding: .utf8)) ?? ""
    try? (before + line + "\n").write(to: file, atomically: true, encoding: .utf8)
}
#endif

final class App: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        try? AVAudioSession.sharedInstance().setCategory(.playback) // heard also when the silent switch is on
        Shelf.open()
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
