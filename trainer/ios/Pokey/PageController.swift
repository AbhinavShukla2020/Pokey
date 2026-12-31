import AuthenticationServices
import SwiftUI
import UIKit
import WebKit

/// The one screen: the trainer's page, edge to edge, with the phone's own manners around it.
final class PageController: UIViewController, WKNavigationDelegate, WKUIDelegate, ASWebAuthenticationPresentationContextProviding {
    private var page: Page!
    private var web: WKWebView!
    private var watching: NSKeyValueObservation?
    private var ends: [Date] = []
    private var afterLoad: String?
    private var signingIn: ASWebAuthenticationSession?
    private var dark = true
    private let tap = UIImpactFeedbackGenerator(style: .light)
    private let verdict = UINotificationFeedbackGenerator()
    private let step = UISelectionFeedbackGenerator()

    override var preferredStatusBarStyle: UIStatusBarStyle { dark ? .lightContent : .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        // The ground of last time, black before there was one, so that the app does not open with a white flash.
        if let was = UserDefaults.standard.array(forKey: "ground") as? [Double], was.count == 3 {
            ground(UIColor(red: was[0], green: was[1], blue: was[2], alpha: 1))
        } else { ground(.black) }
        do {
            let folder = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("Pokey")
            guard let files = Bundle.main.url(forResource: "web", withExtension: nil) else { throw History.Failure(words: "The trainer's files are not in the app. Build it again.") }
            page = try Page(files: files, data: folder, keys: Keychain(), notes: .standard)
        } catch { return say("Pokey could not open its history", error.localizedDescription) }
        page.onOpen = { [weak self] in self?.settings() }
        page.onTap = { [weak self] in self?.tap.impactOccurred() }
        page.onFeel = { [weak self] how in
            switch how {
            case "right": self?.verdict.notificationOccurred(.success)
            case "near": self?.verdict.notificationOccurred(.warning)
            case "wrong": self?.verdict.notificationOccurred(.error)
            case "step": self?.step.selectionChanged()
            default: break
            }
        }
        page.onProblem = { [weak self] in self?.warn("Something could not be saved", $0) }
        page.api.browse = { [weak self] in self?.browse($0, $1, $2) }
        NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
            // A moment later the page's last writes of today's session have arrived.
            guard let page = self?.page else { return }
            Reminder.plan(page.history)
        }
        openPage()
    }

    /// The sheet that Google and Apple both want for signing in: Safari's own, with its address bar, out of the app's reach.
    private func browse(_ url: URL, _ scheme: String, _ back: @escaping (URL?) -> Void) {
        let s = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { [weak self] url, _ in
            DispatchQueue.main.async {
                self?.signingIn = nil
                back(url)
            }
        }
        s.presentationContextProvider = self
        signingIn = s
        if !s.start() {
            signingIn = nil
            back(nil)
        }
    }
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { view.window ?? ASPresentationAnchor() }

    private func openPage() {
        web = WKWebView(frame: .zero, configuration: page.configuration())
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsLinkPreview = false
        web.allowsBackForwardNavigationGestures = true // a swipe from the edge goes back, as everywhere on the phone
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.backgroundColor = .clear
        web.scrollView.bounces = false
        web.scrollView.showsHorizontalScrollIndicator = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        web.isInspectable = true // Safari on the Mac can look inside a build made for testing
        #endif
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        // The page itself leaves room for the bar at the bottom of the screen; the notch and the sides are kept free here.
        // With the keyboard up the page gets shorter, so what is typed stays in view.
        view.keyboardLayoutGuide.usesBottomSafeArea = false
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor),
        ])
        // The page names its ground in <meta name="theme-color"> and changes it with the theme.
        watching = web.observe(\.themeColor, options: [.new]) { [weak self] web, _ in
            guard let self, let c = web.themeColor else { return }
            ground(c)
            var (r, g, b): (CGFloat, CGFloat, CGFloat) = (0, 0, 0)
            if c.getRed(&r, green: &g, blue: &b, alpha: nil) { UserDefaults.standard.set([r, g, b].map(Double.init), forKey: "ground") }
        }
        web.load(URLRequest(url: Site.home))
    }
    private func ground(_ c: UIColor) {
        view.backgroundColor = c
        var white: CGFloat = 1
        c.getWhite(&white, alpha: nil)
        dark = white < 0.5
        view.window?.overrideUserInterfaceStyle = dark ? .dark : .light // the app's own sheets go with the page
        setNeedsStatusBarAppearanceUpdate()
    }

    // MARK: settings

    private func settings() {
        guard presentedViewController == nil else { return }
        var view = SettingsView(page: page)
        view.done = { [weak self] change in
            self?.dismiss(animated: true)
            guard let self, let change else { return }
            afterLoad = change == .key ? "const s = await import('pokey://app/js/store.js'); if (s.get('meta', 'settings')?.coach === undefined) (await import('pokey://app/js/settings.js')).setSetting('coach', 'ask')" : nil
            web.reload()
        }
        let host = UIHostingController(rootView: view)
        host.isModalInPresentation = true // so that leaving always goes through Done
        present(host, animated: true)
    }

    // MARK: words over the page

    private func warn(_ title: String, _ words: String) {
        guard presentedViewController == nil else { return }
        let a = UIAlertController(title: title, message: words, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default))
        present(a, animated: true)
    }
    /// Instead of the page, when it cannot be shown.
    private func say(_ title: String, _ words: String, again: (() -> Void)? = nil) {
        var c = UIContentUnavailableConfiguration.empty()
        c.text = title
        c.secondaryText = words
        if let again {
            c.button = .borderedProminent()
            c.button.title = "Open again"
            c.buttonProperties.primaryAction = UIAction { [weak self] _ in
                self?.contentUnavailableConfiguration = nil
                again()
            }
        }
        contentUnavailableConfiguration = c
    }

    // MARK: where the page may go

    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = a.request.url else { return decisionHandler(.cancel) }
        if url.scheme == Site.scheme { return decisionHandler(url.host == "app" ? .allow : .cancel) }
        decisionHandler(.cancel)
        if a.navigationType == .linkActivated { outside(url) }
    }
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        a.request.url.map(outside)
        return nil
    }
    private func outside(_ url: URL) {
        if ["https", "http", "mailto"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
    }

    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        guard let js = afterLoad else { return }
        afterLoad = nil
        // The page counts as loaded a little before its own scripts have run.
        w.callAsyncJavaScript("while (!document.querySelector('#rail nav a')) await new Promise((r) => setTimeout(r, 50)); " + js, in: nil, in: .page) { _ in }
    }

    /// iOS ends the page's process when it needs more memory than an app may have, or while the app was in the background.
    /// The history is safe by then, so the page is opened again where it was; after several times in a row it waits to be asked.
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) {
        let now = Date()
        ends = ends.filter { now.timeIntervalSince($0) < 60 } + [now]
        let used = UIApplication.shared.applicationState == .active
        if ends.count > 2 {
            w.isHidden = true
            return say("The solver ran out of memory", "Your history is safe. Close other apps, or choose a spot with a turn or river card, which needs less.") { [weak self] in
                self?.ends = []
                w.isHidden = false
                w.load(URLRequest(url: Site.home))
            }
        }
        if used { afterLoad = "(await import('pokey://app/js/util.js')).toast('The phone ran out of memory, so the page was opened again. Your history is safe.')" }
        w.reload()
    }

    // MARK: the page's own questions

    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping () -> Void) {
        ask(m, [("OK", { completionHandler() })], otherwise: completionHandler)
    }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        ask(m, [("Cancel", { completionHandler(false) }), ("OK", { completionHandler(true) })]) { completionHandler(false) }
    }
    private func ask(_ m: String, _ choices: [(String, () -> Void)], otherwise: () -> Void) {
        guard presentedViewController == nil else { return otherwise() }
        let a = UIAlertController(title: nil, message: m, preferredStyle: .alert)
        choices.forEach { c in a.addAction(UIAlertAction(title: c.0, style: .default) { _ in c.1() }) }
        present(a, animated: true)
    }
}
