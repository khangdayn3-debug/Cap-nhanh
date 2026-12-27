// The preview: a player that lies under the page and shows through where the page leaves the frame open.
import AVFoundation
import Combine
import UIKit

final class Stage: UIView {
    private final class Glass: UIView { override class var layerClass: AnyClass { AVPlayerLayer.self } }
    private let glass = Glass(), last = UIImageView(), player = AVPlayer()
    private var turn = 0, going = false, aim: Double?, aiming = false, watch: Set<AnyCancellable> = []
    /// Tells the page: ("tick", seconds) while playing, ("stopped", seconds) when it ended or iOS stopped it.
    var tell: (String, Double) -> Void = { _, _ in }

    init() {
        super.init(frame: .zero)
        backgroundColor = .black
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
            if status == .playing { tick() } else if status == .paused { going = false; tell("stopped", now) }
        }.store(in: &watch)
        NotificationCenter.default.publisher(for: UIApplication.didEnterBackgroundNotification).sink { [weak self] _ in self?.player.pause() }.store(in: &watch)
    }
    required init?(coder: NSCoder) { nil }

    private var now: Double { let t = player.currentTime().seconds; return t.isFinite ? t : 0 }
    private func tick() { if going, player.rate > 0 { tell("tick", now) } }

    /// Takes over an edit and shows it at t. Returns false when a later one took its place meanwhile.
    func load(_ plan: Plan, at t: Double, play: Bool) async throws -> Bool {
        turn += 1
        let mine = turn, film = try await Film(plan, live: true, place: Shelf.place)
        guard mine == turn else { return false }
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
        for await status in item.publisher(for: \.status).values {
            if status == .failed { throw item.error ?? Trouble("Không phát được video này.") }
            if status == .readyToPlay || mine != turn { break }
        }
        guard mine == turn else { return false }
        await player.seek(to: moment(t), toleranceBefore: .zero, toleranceAfter: .zero)
        guard mine == turn else { return false }
        if play { start() }
        return true
    }
    private func start() { going = true; player.play() }

    func play(from t: Double) async {
        aim = nil
        if abs(now - t) > 0.05 { await player.seek(to: moment(t), toleranceBefore: .zero, toleranceAfter: .zero) }
        start()
    }
    func pause() -> Double { going = false; player.pause(); return now }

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
    func clear() { turn += 1; going = false; player.pause(); player.replaceCurrentItem(with: nil); last.image = nil; Compositor.shown = nil; Source.forget() }

    /// The picture on show, without the page's captions.
    func grab(width: CGFloat) -> String? {
        guard let shown = Compositor.shown else { return nil }
        let image = CIImage(cvPixelBuffer: shown, options: [.colorSpace: NSNull()]), k = width / image.extent.width
        let small = image.transformed(by: CGAffineTransform(scaleX: k, y: k), highQualityDownsample: true)
        return ink.createCGImage(small, from: small.extent.integral).flatMap { UIImage(cgImage: $0).jpegData(compressionQuality: 0.85) }.map { "data:image/jpeg;base64," + $0.base64EncodedString() }
    }
}
