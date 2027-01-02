// The preview: a player that lies under the page and shows through where the page leaves the frame open.
import AVFoundation
import Combine
import UIKit

final class Stage: UIView {
    static let gray = UIColor(red: 34 / 255, green: 35 / 255, blue: 38 / 255, alpha: 1) // --bg of the page
    private final class Glass: UIView { override class var layerClass: AnyClass { AVPlayerLayer.self } }
    private let glass = Glass(), last = UIImageView(), player = AVPlayer()
    private var turn = 0, loading = false, going = false, aim: Double?, aiming = false, watch: Set<AnyCancellable> = []
    /// Tells the page: ("tick", seconds) while playing, ("stopped", seconds) when it ended or iOS stopped it.
    var tell: (String, Double) -> Void = { _, _ in }

    init() {
        super.init(frame: .zero)
        Matte.ready = { [weak self] in DispatchQueue.main.async { self?.redraw() } }
        backgroundColor = Stage.gray
        isUserInteractionEnabled = false
        last.contentMode = .scaleAspectFit
        for v in [last, glass] { v.frame = bounds; v.autoresizingMask = [.flexibleWidth, .flexibleHeight]; addSubview(v) }
        let layer = glass.layer as! AVPlayerLayer
        layer.player = player; layer.videoGravity = .resizeAspect
        player.automaticallyWaitsToMinimizeStalling = false
        player.actionAtItemEnd = .pause
        _ = player.addPeriodicTimeObserver(forInterval: moment(0.25), queue: .main) { [weak self] _ in self?.tick() }
        player.publisher(for: \.timeControlStatus).receive(on: DispatchQueue.main).sink { [weak self] status in
            guard let self, going else { return }
            if status == .playing { tick() } else if status == .paused, player.timeControlStatus == .paused { going = false; tell("stopped", now) }
        }.store(in: &watch)
        NotificationCenter.default.publisher(for: UIApplication.didEnterBackgroundNotification).sink { [weak self] _ in self?.player.pause() }.store(in: &watch)
        NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification).sink { [weak self] _ in self?.redraw() }.store(in: &watch)
    }
    required init?(coder: NSCoder) { nil }

    private var now: Double { let t = player.currentTime().seconds; return t.isFinite ? t : 0 }
    private func tick() { if going, player.rate > 0 { tell("tick", now) } }

    private var painter: Painter?, colors: Grade?, keys: [[Double]]?
    /// New keyframes of the zoom: like the colours, only the picture is made again.
    func zooms(_ next: [[Double]]) {
        keys = next
        painter?.keys = next
        redraw()
    }
    /// New colours for the film on show: only its picture is made again, not the film.
    func grade(_ next: Grade) {
        colors = next
        painter?.grade = next
        redraw()
    }

    func taste(_ x: Double, _ y: Double) -> [Double]? { painter?.taste(x, y) }

    /// Takes over an edit and shows it at t. Returns false when a later one took its place meanwhile.
    func load(_ plan: Plan, at t: Double, play: Bool) async throws -> Bool {
        turn += 1; loading = true
        let mine = turn
        defer { if mine == turn { loading = false } }
        func step(_ name: String) {
            #if PROBE
            note("load \(mine) at \(t) play \(play): \(name)")
            #endif
        }
        step("begins")
        let film = try await Film(plan, live: true, place: Shelf.place)
        guard mine == turn else { return false }
        painter = film.painter
        if let colors { painter?.grade = colors } // they may have changed while the film was built
        if let keys { painter?.keys = keys }
        if let shown = Compositor.shown { // stays in sight until the new film has its first picture
            let image = CIImage(cvPixelBuffer: shown, options: [.colorSpace: NSNull()])
            last.image = ink.createCGImage(image, from: image.extent).map { UIImage(cgImage: $0) }
        }
        let item = AVPlayerItem(asset: film.scene)
        item.videoComposition = film.looks; item.audioMix = film.mix
        item.seekingWaitsForVideoCompositionRendering = true
        going = false
        player.pause()
        player.replaceCurrentItem(with: item)
        step("waits")
        while item.status == .unknown, mine == turn { try await Task.sleep(for: .milliseconds(15)) } // asked, not listened to: a change told while nobody listens is lost
        guard mine == turn else { return false }
        if item.status == .failed { throw item.error ?? Trouble("Không phát được video này.") }
        step("ready")
        await player.seek(to: moment(t), toleranceBefore: .zero, toleranceAfter: .zero)
        step("shown")
        guard mine == turn else { return false }
        if play { start() }
        return true
    }
    /// iOS lets no app use the graphics chip in the background, and what was drawn there is black: the picture on show is made once more.
    private func redraw() {
        guard !going, let item = player.currentItem, let looks = item.videoComposition?.mutableCopy() as? AVMutableVideoComposition else { return }
        item.videoComposition = looks
        seek(to: now)
    }
    private func start() { going = true; player.play() }

    func play(from t: Double) async {
        aim = nil
        if abs(now - t) > 0.05 { await player.seek(to: moment(t), toleranceBefore: .zero, toleranceAfter: .zero) }
        start()
    }
    func pause() -> Double {
        going = false; player.pause()
        if painter?.rough == true { redraw() } // now there is time to cut the person out well
        return now
    }

    /// A finger on the timeline asks faster than a phone can seek: only its latest wish counts.
    func seek(to t: Double) {
        going = false; player.pause()
        aim = t
        if aiming { return }
        aiming = true
        Task {
            while let t = aim { aim = nil; await player.seek(to: moment(t), toleranceBefore: .zero, toleranceAfter: .zero) }
            aiming = false
        }
    }
    func clear() { turn += 1; loading = false; painter = nil; colors = nil; keys = nil; going = false; player.pause(); player.replaceCurrentItem(with: nil); last.image = nil; Compositor.shown = nil; Source.forget() }

    /// Whether the picture of t, in its latest colours, is the one on show.
    func settled(at t: Double) -> Bool { !loading && !aiming && abs(Compositor.moment - t) < 0.1 }
    /// The picture on show, without the page's captions.
    /// `plain`: before the adjustments and without captions.
    func grab(width: CGFloat, plain: Bool = false, exact: Bool = false) -> String? {
        guard let image = plain ? painter?.untouched : Compositor.shown.map({ CIImage(cvPixelBuffer: $0, options: [.colorSpace: NSNull()]) }) else { return nil }
        let k = width / image.extent.width
        let small = image.transformed(by: CGAffineTransform(scaleX: k, y: k), highQualityDownsample: true)
        guard let made = ink.createCGImage(small, from: small.extent.integral) else { return nil }
        if exact { return UIImage(cgImage: made).pngData().map { "data:image/png;base64," + $0.base64EncodedString() } }
        return UIImage(cgImage: made).jpegData(compressionQuality: 0.85).map { "data:image/jpeg;base64," + $0.base64EncodedString() }
    }
}
