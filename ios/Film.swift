// Turns a plan of the page into something iOS plays and writes with its video chips: AVFoundation decodes the files, the painter puts every
// frame together on the graphics chip, and the same film is shown in the preview and written into the finished video.
import AVFoundation
import CoreImage
import VideoToolbox

struct Trouble: LocalizedError {
    let errorDescription: String?
    init(_ text: String) { errorDescription = text }
}

func moment(_ secs: Double) -> CMTime { CMTime(seconds: secs, preferredTimescale: 240_000) }
let ink = CIContext(options: [.workingColorSpace: NSNull(), .workingFormat: CIFormat.RGBAh, .cacheIntermediates: false]) // colours are mixed as they are stored, like on the page's canvas

/// A file, opened once and used by every film.
final class Source {
    let asset: AVURLAsset, video: AVAssetTrack?, audio: AVAssetTrack?
    let turn: CGAffineTransform, size: CGSize, rate: Double, bits: Double, seen: CMTimeRange, heard: CMTimeRange, duration: Double
    let code: Code, deep: Bool // how its colours are stored, and whether in more than 8 bits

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
            let (natural, transform, fps, range, dense) = try await video.load(.naturalSize, .preferredTransform, .nominalFrameRate, .timeRange, .estimatedDataRate)
            let box = CGRect(origin: .zero, size: natural).applying(transform)
            size = CGSize(width: abs(box.width).rounded(), height: abs(box.height).rounded()); turn = transform; rate = Double(fps); bits = Double(dense); seen = range
            let format = try await video.load(.formatDescriptions).first, about = format.flatMap { CMFormatDescriptionGetExtensions($0) as? [String: Any] } ?? [:]
            let transfer = about[kCVImageBufferTransferFunctionKey as String] as? String, wide = about[kCVImageBufferColorPrimariesKey as String] as? String == kCVImageBufferColorPrimaries_ITU_R_2020 as String
            let hdr = transfer == kCVImageBufferTransferFunction_ITU_R_2100_HLG as String || transfer == kCVImageBufferTransferFunction_SMPTE_ST_2084_PQ as String
            // shortcut: Apple Log 2 of the iPhone 17 Pro is taken for Apple Log, whose curve it shares; its wider colours come out a little pale
            code = about["LogTransferFunction"] != nil || wide && transfer == nil ? .log : hdr ? .hlg : .plain
            deep = code != .plain || (about[kCMFormatDescriptionExtension_BitsPerComponent as String] as? Int ?? 8) > 8
        } else { code = .plain; deep = false;  size = .zero; turn = .identity; rate = 0; bits = 0; seen = .zero }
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
    let shot: Int, track: CMPersistentTrackID?, turn: CGAffineTransform, painter: Painter, live: Bool, code: Code

    init(_ range: CMTimeRange, shot: Int, track: CMPersistentTrackID?, turn: CGAffineTransform, painter: Painter, live: Bool, code: Code) {
        self.code = code
        timeRange = range; self.shot = shot; self.track = track; self.turn = turn; self.painter = painter; self.live = live
        requiredSourceTrackIDs = track.map { [NSNumber(value: $0)] } ?? []
    }
}

class Compositor: NSObject, AVVideoCompositing {
    class var takes: [OSType] { [kCVPixelFormatType_32BGRA] }
    class var gives: OSType { kCVPixelFormatType_32BGRA }
    var sourcePixelBufferAttributes: [String: Any]? { [kCVPixelBufferPixelFormatTypeKey as String: Self.takes, kCVPixelBufferMetalCompatibilityKey as String: true] }
    var requiredPixelBufferAttributesForRenderContext: [String: Any] { [kCVPixelBufferPixelFormatTypeKey as String: Self.gives, kCVPixelBufferMetalCompatibilityKey as String: true] }
    private let queue = DispatchQueue(label: "film", qos: .userInteractive)
    private static let lock = NSLock()
    private static var last: CVPixelBuffer?, time = 0.0
    /// The picture last made for the preview.
    static var shown: CVPixelBuffer? { get { lock.withLock { last } } set { lock.withLock { last = newValue } } }
    /// The moment of the film it belongs to.
    static var moment: Double { get { lock.withLock { time } } set { lock.withLock { time = newValue } } }

    func renderContextChanged(_ context: AVVideoCompositionRenderContext) {}

    func startRequest(_ request: AVAsynchronousVideoCompositionRequest) {
        queue.async { autoreleasepool {
            guard let s = request.videoCompositionInstruction as? Stretch, let out = request.renderContext.newPixelBuffer() else { return request.finish(with: Trouble("Không dựng được khung hình.")) }
            let picture = s.track.flatMap { request.sourceFrame(byTrackID: $0) }.map { upright(CIImage(cvPixelBuffer: $0, options: [.colorSpace: NSNull()]), s.turn) }
            let image = s.painter.frame(request.compositionTime.seconds, shot: s.shot, picture: picture, code: s.code)
            for (key, value) in [(kCVImageBufferColorPrimariesKey, kCVImageBufferColorPrimaries_ITU_R_709_2), (kCVImageBufferTransferFunctionKey, kCVImageBufferTransferFunction_ITU_R_709_2), (kCVImageBufferYCbCrMatrixKey, kCVImageBufferYCbCrMatrix_ITU_R_709_2)] { CVBufferSetAttachment(out, key, value, .shouldPropagate) }
            ink.render(image, to: out, bounds: CGRect(x: 0, y: 0, width: CVPixelBufferGetWidth(out), height: CVPixelBufferGetHeight(out)), colorSpace: nil)
            if s.live { Compositor.shown = out; Compositor.moment = request.compositionTime.seconds }
            request.finish(withComposedVideoFrame: out)
        } }
    }
}

/// For recordings of 10 bits and for every finished video: from the file to the end nothing is rounded to 8 bits, or skies, walls and blurred backgrounds break into bands. HDR comes as iOS turns it into ordinary colours.
class Deep: Compositor {
    override class var takes: [OSType] { [kCVPixelFormatType_422YpCbCr10BiPlanarVideoRange, kCVPixelFormatType_420YpCbCr10BiPlanarVideoRange, kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange, kCVPixelFormatType_420YpCbCr8BiPlanarFullRange] }
    override class var gives: OSType { kCVPixelFormatType_420YpCbCr10BiPlanarVideoRange }
}
/// Where there is log, which iOS does not know how to turn: every picture comes as it is stored, see Log.
final class Raw: Deep {
    @objc var supportsWideColorSourceFrames: Bool { true }
    @objc var supportsHDRSourceFrames: Bool { true }
}

/// Turns a stored picture the way the phone was held. The track tells it with heights from the top, Core Image counts from the bottom.
func upright(_ image: CIImage, _ t: CGAffineTransform) -> CIImage {
    if t.isIdentity { return image }
    let out = image.transformed(by: CGAffineTransform(a: t.a, b: -t.b, c: -t.c, d: t.d, tx: 0, ty: 0))
    return out.transformed(by: CGAffineTransform(translationX: -out.extent.minX, y: -out.extent.minY))
}

struct Film {
    let scene = AVMutableComposition(), looks = AVMutableVideoComposition(), mix = AVMutableAudioMix()
    let painter: Painter, length: CMTime, rate: Double, bits: Double // `bits`: a second, of the densest file

    /// `live`: for the preview. Files are found by `place`.
    @MainActor init(_ plan: Plan, live: Bool, place: (String) throws -> URL) async throws {
        self.painter = Painter(plan, live: live)
        var sources: [Source] = []
        for s in plan.shots where s.still != true && s.gap != true { if let path = s.path { sources.append(try await Source.of(place(path))) } }
        let deep = !live || sources.contains { $0.deep }
        bits = sources.map(\.bits).max() ?? 0
        let raw = sources.contains { $0.code == .log }
        let painter = self.painter, end = moment(plan.length)
        painter.logged = raw; length = end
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
            var id: CMPersistentTrackID?, turn = CGAffineTransform.identity, code = Code.plain
            if s.still == true, let path = s.path {
                guard let image = CIImage(contentsOf: try place(path), options: [.applyOrientationProperty: true, .colorSpace: NSNull()]) else { throw Trouble("Không đọc được một ảnh trong timeline.") }
                painter.stills[i] = image
            } else if s.gap != true, let path = s.path {
                let source = try await Source.of(place(path))
                guard let video = source.video else { throw Trouble("Một đoạn trong timeline không có hình.") }
                let wanted = CMTimeRange(start: moment(s.from), duration: to - from).intersection(source.seen)
                if !wanted.isEmpty {
                    if tracks[i % 2] == nil { tracks[i % 2] = scene.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) }
                    try tracks[i % 2]!.insertTimeRange(wanted, of: video, at: from + (wanted.start - moment(s.from)))
                    id = tracks[i % 2]!.trackID; turn = source.turn; if raw { code = source.code }
                }
            }
            stretches.append(Stretch(CMTimeRange(start: from, end: to), shot: i, track: id, turn: turn, painter: painter, live: live, code: code))
        }

        let fps = try await Source.of(place(plan.main)).rate, even = max(24, min(60, fps.rounded())), slow = abs(fps - even / 1.001) < 0.005 // 29.97 and the like: at 30 a frame would be shown twice now and then
        rate = slow ? even / 1.001 : even
        looks.customVideoCompositorClass = raw ? Raw.self : deep ? Deep.self : Compositor.self
        looks.instructions = stretches
        looks.renderSize = CGSize(width: plan.width, height: plan.height)
        looks.frameDuration = CMTime(value: slow ? 1001 : 1000, timescale: CMTimeScale(even * 1000))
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

    /// Writes the film into a file; `told` hears how far it is.
    @MainActor func export(to url: URL, told: @escaping @Sendable (Double) -> Void) async throws {
        do { try await write(to: url, told) } catch {
            if Task.isCancelled { throw CancellationError() }
            print("own writer:", error)
            try await simply(to: url, told) // a phone that refuses our settings still gets its video
        }
    }

    /// Bits a second: the ready-made ways of iOS take too few for a file that TikTok compresses once more. More than the file had, as every compression loses something.
    var dense: Double {
        let enough = 25e6 * pow(looks.renderSize.width * looks.renderSize.height / 2_073_600, 0.75) * pow(rate / 30, 0.6)
        return min(120e6, enough * 2.2, max(enough, bits * 1.5))
    }

    private func write(to url: URL, _ told: @escaping @Sendable (Double) -> Void) async throws {
        try? FileManager.default.removeItem(at: url)
        let reader = try AVAssetReader(asset: scene), writer = try AVAssetWriter(outputURL: url, fileType: .mp4), size = looks.renderSize
        reader.timeRange = CMTimeRange(start: .zero, duration: length)
        writer.shouldOptimizeForNetworkUse = true
        let seen = AVAssetReaderVideoCompositionOutput(videoTracks: scene.tracks(withMediaType: .video), videoSettings: [kCVPixelBufferPixelFormatTypeKey as String: Deep.gives])
        seen.videoComposition = looks; seen.alwaysCopiesSampleData = false
        let picture = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.hevc, AVVideoWidthKey: Int(size.width), AVVideoHeightKey: Int(size.height),
            AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
            AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: Int(dense), AVVideoProfileLevelKey: kVTProfileLevel_HEVC_Main10_AutoLevel as String, AVVideoExpectedSourceFrameRateKey: Int(rate.rounded()), AVVideoMaxKeyFrameIntervalDurationKey: 2] as [String: Any]])
        picture.mediaTimeScale = looks.frameDuration.timescale
        var ways: [(AVAssetReaderOutput, AVAssetWriterInput)] = [(seen, picture)]
        let voices = scene.tracks(withMediaType: .audio)
        if !voices.isEmpty {
            let heard = AVAssetReaderAudioMixOutput(audioTracks: voices, audioSettings: [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false])
            heard.audioMix = mix; heard.alwaysCopiesSampleData = false
            ways.append((heard, AVAssetWriterInput(mediaType: .audio, outputSettings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 320_000])))
        }
        for (out, into) in ways {
            guard reader.canAdd(out), writer.canAdd(into) else { throw Trouble("iPhone không xuất được video này.") }
            reader.add(out); writer.add(into)
        }
        guard writer.startWriting(), reader.startReading() else { throw writer.error ?? reader.error ?? Trouble("iPhone không xuất được video này.") }
        writer.startSession(atSourceTime: .zero)
        let whole = length.seconds
        do {
            try await withThrowingTaskGroup(of: Void.self) { all in
                for (out, into) in ways { all.addTask(priority: .userInitiated) {
                    var last = -1, more = true
                    while more {
                        try Task.checkCancellation()
                        guard writer.status == .writing else { throw writer.error ?? Trouble("iPhone dừng xuất giữa chừng.") }
                        guard into.isReadyForMoreMediaData else { try await Task.sleep(for: .milliseconds(2)); continue }
                        autoreleasepool {
                            guard let one = out.copyNextSampleBuffer(), into.append(one) else { more = false; return }
                            let k = Int(CMSampleBufferGetPresentationTimeStamp(one).seconds / whole * 200)
                            if into.mediaType == .video, k != last { last = k; told(Double(k) / 200) }
                        }
                    }
                    into.markAsFinished()
                } }
                try await all.waitForAll()
            }
            guard reader.status == .completed else { throw reader.error ?? writer.error ?? Trouble("iPhone dừng xuất giữa chừng.") }
            writer.endSession(atSourceTime: length)
            await writer.finishWriting()
            guard writer.status == .completed else { throw writer.error ?? Trouble("iPhone dừng xuất giữa chừng.") }
        } catch { reader.cancelReading(); if writer.status == .writing { writer.cancelWriting() }; throw error }
    }

    /// The ready-made way of iOS, which decides on the density by itself.
    @MainActor func simply(to url: URL, _ told: @escaping @Sendable (Double) -> Void) async throws {
        guard let job = AVAssetExportSession(asset: scene, presetName: AVAssetExportPresetHEVCHighestQuality) ?? AVAssetExportSession(asset: scene, presetName: AVAssetExportPresetHighestQuality) else { throw Trouble("iPhone không xuất được video này.") }
        try? FileManager.default.removeItem(at: url)
        job.outputURL = url; job.outputFileType = .mp4; job.shouldOptimizeForNetworkUse = true
        job.videoComposition = looks; job.audioMix = mix
        let watch = Task { while !Task.isCancelled { told(Double(job.progress)); try? await Task.sleep(for: .milliseconds(200)) } }
        defer { watch.cancel() }
        await withTaskCancellationHandler { await job.export() } onCancel: { job.cancelExport() }
        if job.status == .cancelled { throw CancellationError() }
        if job.status != .completed { throw job.error ?? Trouble("iPhone dừng xuất giữa chừng.") }
    }

    /// What a finished file is like, for the person who made it.
    static func facts(_ url: URL) async throws -> String {
        guard let video = try await AVURLAsset(url: url).loadTracks(withMediaType: .video).first else { return "" }
        let (size, fps, bits, formats) = try await video.load(.naturalSize, .nominalFrameRate, .estimatedDataRate, .formatDescriptions)
        let deep = formats.first.flatMap { (CMFormatDescriptionGetExtensions($0) as? [String: Any])?[kCMFormatDescriptionExtension_BitsPerComponent as String] as? Int } == 10
        return "\(Int(size.width))×\(Int(size.height)), \(String(format: "%.4g", fps)) hình/giây, \(Int((bits / 1e6).rounded())) Mbps\(deep ? ", 10-bit" : "")"
    }
}
