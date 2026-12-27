// Turns a plan of the page into something iOS plays and writes with its video chips: AVFoundation decodes the files, the painter puts every
// frame together on the graphics chip, and the same film is shown in the preview and written into the finished video.
import AVFoundation
import CoreImage

struct Trouble: LocalizedError {
    let errorDescription: String?
    init(_ text: String) { errorDescription = text }
}

func moment(_ secs: Double) -> CMTime { CMTime(seconds: secs, preferredTimescale: 240_000) }
let ink = CIContext(options: [.workingColorSpace: NSNull(), .cacheIntermediates: false]) // colours are mixed as they are stored, like on the page's canvas

/// A file, opened once and used by every film.
final class Source {
    let asset: AVURLAsset, video: AVAssetTrack?, audio: AVAssetTrack?
    let turn: CGAffineTransform, size: CGSize, rate: Double, seen: CMTimeRange, heard: CMTimeRange, duration: Double

    @MainActor private static var known: [URL: Source] = [:]
    @MainActor static func of(_ url: URL) async throws -> Source {
        if let s = known[url] { return s }
        let s = try await Source(url)
        known[url] = s
        return s
    }
    @MainActor static func forget() { known = [:] }

    private init(_ url: URL) async throws {
        asset = AVURLAsset(url: url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
        video = try await asset.loadTracks(withMediaType: .video).first
        audio = try await asset.loadTracks(withMediaType: .audio).first
        duration = try await asset.load(.duration).seconds
        if let video {
            let (natural, transform, fps, range) = try await video.load(.naturalSize, .preferredTransform, .nominalFrameRate, .timeRange)
            let box = CGRect(origin: .zero, size: natural).applying(transform)
            size = CGSize(width: abs(box.width).rounded(), height: abs(box.height).rounded()); turn = transform; rate = Double(fps); seen = range
        } else { size = .zero; turn = .identity; rate = 0; seen = .zero }
        heard = try await audio?.load(.timeRange) ?? .zero
    }

    /// Single pictures of the file, upright.
    func pictures(most: CGSize, exact: Bool) -> AVAssetImageGenerator {
        let g = AVAssetImageGenerator(asset: asset)
        g.appliesPreferredTrackTransform = true
        g.maximumSize = most
        if exact { g.requestedTimeToleranceBefore = .zero; g.requestedTimeToleranceAfter = .zero }
        return g
    }
}

/// The stretch of the film that one shot takes.
final class Stretch: NSObject, AVVideoCompositionInstructionProtocol {
    let timeRange: CMTimeRange, enablePostProcessing = false, containsTweening = true, passthroughTrackID = kCMPersistentTrackID_Invalid
    let requiredSourceTrackIDs: [NSValue]?
    let shot: Int, track: CMPersistentTrackID?, turn: CGAffineTransform, painter: Painter, live: Bool

    init(_ range: CMTimeRange, shot: Int, track: CMPersistentTrackID?, turn: CGAffineTransform, painter: Painter, live: Bool) {
        timeRange = range; self.shot = shot; self.track = track; self.turn = turn; self.painter = painter; self.live = live
        requiredSourceTrackIDs = track.map { [NSNumber(value: $0)] } ?? []
    }
}

final class Compositor: NSObject, AVVideoCompositing {
    private static let kind: [String: Any] = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferMetalCompatibilityKey as String: true]
    let sourcePixelBufferAttributes: [String: Any]? = kind, requiredPixelBufferAttributesForRenderContext: [String: Any] = kind
    private let queue = DispatchQueue(label: "film", qos: .userInteractive)
    private static let lock = NSLock()
    private static var last: CVPixelBuffer?
    /// The picture last made for the preview.
    static var shown: CVPixelBuffer? { get { lock.withLock { last } } set { lock.withLock { last = newValue } } }

    func renderContextChanged(_ context: AVVideoCompositionRenderContext) {}

    func startRequest(_ request: AVAsynchronousVideoCompositionRequest) {
        queue.async { autoreleasepool {
            guard let s = request.videoCompositionInstruction as? Stretch, let out = request.renderContext.newPixelBuffer() else { return request.finish(with: Trouble("Không dựng được khung hình.")) }
            let picture = s.track.flatMap { request.sourceFrame(byTrackID: $0) }.map { upright(CIImage(cvPixelBuffer: $0, options: [.colorSpace: NSNull()]), s.turn) }
            let image = s.painter.frame(request.compositionTime.seconds, shot: s.shot, picture: picture)
            ink.render(image, to: out, bounds: CGRect(x: 0, y: 0, width: CVPixelBufferGetWidth(out), height: CVPixelBufferGetHeight(out)), colorSpace: nil)
            if s.live { Compositor.shown = out }
            request.finish(withComposedVideoFrame: out)
        } }
    }
}

/// Turns a stored picture the way the phone was held. The track tells it with heights from the top, Core Image counts from the bottom.
func upright(_ image: CIImage, _ t: CGAffineTransform) -> CIImage {
    if t.isIdentity { return image }
    let out = image.transformed(by: CGAffineTransform(a: t.a, b: -t.b, c: -t.c, d: t.d, tx: 0, ty: 0))
    return out.transformed(by: CGAffineTransform(translationX: -out.extent.minX, y: -out.extent.minY))
}

struct Film {
    let scene = AVMutableComposition(), looks = AVMutableVideoComposition(), mix = AVMutableAudioMix()
    let painter: Painter

    /// `live`: for the preview. Files are found by `place`.
    @MainActor init(_ plan: Plan, live: Bool, place: (String) throws -> URL) async throws {
        self.painter = Painter(plan)
        let painter = self.painter, end = moment(plan.length)
        guard plan.length > 0, !plan.shots.isEmpty else { throw Trouble("Timeline đang trống.") }

        // Photos and gaps have no track, and a film is only as long as its tracks: a black second, stretched, holds it open.
        guard let blank = Bundle.main.url(forResource: "blank", withExtension: "mov"), let bottom = scene.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid),
              let black = try await Source.of(blank).video else { throw Trouble("Thiếu file của app.") }
        let second = CMTimeRange(start: .zero, duration: moment(1))
        try bottom.insertTimeRange(second, of: black, at: .zero)
        bottom.scaleTimeRange(second, toDuration: end)

        // Two tracks take turns, so the next file is ready when its shot begins.
        var tracks: [AVMutableCompositionTrack?] = [nil, nil], stretches: [Stretch] = []
        for (i, s) in plan.shots.enumerated() {
            let from = i == 0 ? .zero : moment(s.start), to = i + 1 < plan.shots.count ? moment(plan.shots[i + 1].start) : end
            guard to > from else { continue }
            var id: CMPersistentTrackID?, turn = CGAffineTransform.identity
            if s.still == true, let path = s.path {
                guard let image = CIImage(contentsOf: try place(path), options: [.applyOrientationProperty: true, .colorSpace: NSNull()]) else { throw Trouble("Không đọc được một ảnh trong timeline.") }
                painter.stills[i] = image; painter.firsts[i] = image; painter.lasts[i] = image
            } else if s.gap != true, let path = s.path {
                let source = try await Source.of(place(path))
                guard let video = source.video else { throw Trouble("Một đoạn trong timeline không có hình.") }
                let wanted = CMTimeRange(start: moment(s.from), duration: to - from).intersection(source.seen)
                if !wanted.isEmpty {
                    if tracks[i % 2] == nil { tracks[i % 2] = scene.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) }
                    try tracks[i % 2]!.insertTimeRange(wanted, of: video, at: from + (wanted.start - moment(s.from)))
                    id = tracks[i % 2]!.trackID; turn = source.turn
                }
                let most = CGSize(width: Double(plan.width) * 1.4, height: Double(plan.height) * 1.4), wide = CGSize(width: max(most.width, most.height * source.size.width / max(1, source.size.height)), height: 0)
                func single(_ t: Double) async -> CIImage? {
                    let latest = max(source.seen.start.seconds, min(t, source.seen.end.seconds - 0.02))
                    return try? await CIImage(cgImage: source.pictures(most: wide, exact: true).image(at: moment(latest)).image, options: [.colorSpace: NSNull()])
                }
                if s.enter != nil { painter.firsts[i] = await single(s.from) }
                if i + 1 < plan.shots.count, plan.shots[i + 1].enter != nil { painter.lasts[i] = await single(s.from + s.end - s.start - 0.02) }
            }
            stretches.append(Stretch(CMTimeRange(start: from, end: to), shot: i, track: id, turn: turn, painter: painter, live: live))
        }

        let rate = max(24, min(60, (try await Source.of(place(plan.main)).rate).rounded()))
        looks.customVideoCompositorClass = Compositor.self
        looks.instructions = stretches
        looks.renderSize = CGSize(width: plan.width, height: plan.height)
        looks.frameDuration = CMTime(value: 1, timescale: CMTimeScale(rate))
        looks.colorPrimaries = AVVideoColorPrimaries_ITU_R_709_2 // iOS turns HDR recordings into these before the painter sees them
        looks.colorTransferFunction = AVVideoTransferFunction_ITU_R_709_2
        looks.colorYCbCrMatrix = AVVideoYCbCrMatrix_ITU_R_709_2

        var voices: [(track: AVMutableCompositionTrack, dials: AVMutableAudioMixInputParameters, busy: Double)] = []
        for s in plan.sounds.sorted(by: { $0.start < $1.start }) {
            let source = try await Source.of(place(s.path))
            guard let audio = source.audio else { continue }
            let wanted = CMTimeRange(start: moment(s.from), duration: moment(s.end - s.start)).intersection(source.heard)
            if wanted.isEmpty { continue }
            var k = voices.firstIndex { $0.busy <= s.start + 1e-4 }
            if k == nil, let track = scene.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
                voices.append((track, AVMutableAudioMixInputParameters(track: track), 0)); k = voices.count - 1
            }
            guard let k else { throw Trouble("Quá nhiều âm thanh cùng lúc.") }
            try voices[k].track.insertTimeRange(wanted, of: audio, at: moment(s.start) + (wanted.start - moment(s.from)))
            voices[k].busy = s.end
            Film.shape(s, voices[k].dials)
        }
        mix.inputParameters = voices.map(\.dials)
    }

    /// The loudness of a sound over its time: as told, swelling and dying away, with a very short fade at both ends against clicks.
    private static func shape(_ s: Plan.Sound, _ dials: AVMutableAudioMixInputParameters) {
        let edge = min(0.005, (s.end - s.start) / 4), rise = s.rise ?? 0, fall = s.fall ?? 0
        func loud(_ t: Double) -> Float {
            func swell(_ x: Double) -> Double { x >= 1 ? 1 : sin(max(0, x) * .pi / 2) }
            return Float(s.loud * max(0, min(1, (t - s.start) / edge, (s.end - t) / edge)) * (rise > 0 ? swell((t - s.start) / rise) : 1) * (fall > 0 ? swell((s.end - t) / fall) : 1))
        }
        var times = [s.start, s.start + edge, s.end - edge, s.end]
        for k in 1...8 { // a curve in eight straight pieces
            if rise > 0 { times.append(s.start + rise * Double(k) / 8) }
            if fall > 0 { times.append(s.end - fall * Double(k) / 8) }
        }
        times = times.filter { $0 >= s.start && $0 <= s.end }.sorted()
        for (a, b) in zip(times, times.dropFirst()) where b - a > 1e-4 {
            dials.setVolumeRamp(fromStartVolume: loud(a), toEndVolume: loud(b), timeRange: CMTimeRange(start: moment(a), end: moment(b)))
        }
    }

    /// Writes the film into a file.
    @MainActor func export(to url: URL, begun: (AVAssetExportSession) -> Void) async throws {
        guard let job = AVAssetExportSession(asset: scene, presetName: AVAssetExportPresetHighestQuality) else { throw Trouble("iPhone không xuất được video này.") }
        try? FileManager.default.removeItem(at: url)
        job.outputURL = url; job.outputFileType = .mp4; job.shouldOptimizeForNetworkUse = true
        job.videoComposition = looks; job.audioMix = mix
        begun(job)
        await job.export()
        if job.status == .cancelled { throw CancellationError() }
        if job.status != .completed { throw job.error ?? Trouble("iPhone dừng xuất giữa chừng.") }
    }
}
