// What the page wants to know about a file: how long and large it is, its sound for the recognizer, small pictures, where the head is.
import AVFoundation
import CoreImage
import UIKit
import Vision

enum Study {
    struct About: Encodable { let width, height: Int; let duration: Double; let audioOnly: Bool; var log = false, kind = "plain" }
    struct Thumb: Encodable { let t: Double; let url: String }

    @MainActor static func probe(_ url: URL) async throws -> About {
        let s = try await Source.of(url)
        if s.video == nil, s.audio == nil { throw Trouble("File không có hình hoặc tiếng.") }
        return s.video == nil ? About(width: 1080, height: 1920, duration: s.duration, audioOnly: true) : About(width: Int(s.size.width), height: Int(s.size.height), duration: s.duration, audioOnly: false, log: s.code == .log, kind: s.code == .log ? "log" : s.code == .hlg ? "hlg" : "plain")
    }

    /// Writes the sound as 32-bit samples, 16 000 a second, one channel, from the very beginning of the file to its end.
    static func listen(_ source: Source, to url: URL, _ told: @escaping (Double) -> Void) async throws {
        guard let track = source.audio else { throw Trouble("Video không có âm thanh.") }
        let reader = try AVAssetReader(asset: source.asset), rate = 16000.0
        let output = AVAssetReaderTrackOutput(track: track, outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: rate, AVNumberOfChannelsKey: 1, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false])
        output.alwaysCopiesSampleData = false
        reader.add(output)
        guard reader.startReading() else { throw reader.error ?? Trouble("Không đọc được âm thanh.") }
        FileManager.default.createFile(atPath: url.path, contents: nil)
        let file = try FileHandle(forWritingTo: url), total = Int(source.duration * rate)
        defer { try? file.close() }
        func quiet(_ n: Int) throws { var left = n; while left > 0 { let k = min(left, 1 << 18); try file.write(contentsOf: Data(count: k * 4)); left -= k } }
        var written = 0, last = 0.0
        while let sample = output.copyNextSampleBuffer() {
            if written == 0 { let lead = max(0, Int(sample.presentationTimeStamp.seconds * rate)); try quiet(lead); written = lead }
            guard let block = sample.dataBuffer else { continue }
            let data = try block.dataBytes()
            try file.write(contentsOf: data)
            written += data.count / 4
            let done = min(1, Double(written) / Double(max(1, total)))
            if done - last > 0.02 { last = done; told(done) }
        }
        if reader.status == .failed { throw reader.error ?? Trouble("Không đọc được âm thanh.") }
        try quiet(max(0, total - written))
    }

    static func thumbs(_ source: Source, most: Int) async -> [Thumb] {
        let g = source.pictures(most: CGSize(width: 160, height: 160), exact: false), size = CGSize(width: 66, height: 88)
        g.requestedTimeToleranceBefore = .positiveInfinity; g.requestedTimeToleranceAfter = .positiveInfinity // the nearest picture stored whole: quick
        let one = UIGraphicsImageRendererFormat(); one.scale = 1
        var out: [Thumb] = []
        for await r in g.images(for: (0..<most).map { moment(source.duration * Double($0) / Double(most)) }) {
            guard let image = try? r.image, let t = try? r.actualTime.seconds, out.last.map({ t > $0.t }) ?? true else { continue }
            let k = max(size.width / CGFloat(image.width), size.height / CGFloat(image.height)), w = CGFloat(image.width) * k, h = CGFloat(image.height) * k
            let data = UIGraphicsImageRenderer(size: size, format: one).jpegData(withCompressionQuality: 0.7) { _ in UIImage(cgImage: image).draw(in: CGRect(x: (size.width - w) / 2, y: (size.height - h) / 2, width: w, height: h)) }
            out.append(Thumb(t: t, url: "data:image/jpeg;base64," + data.base64EncodedString()))
        }
        return out
    }

    /// Where the head starts, 0 (top) to 1, every `step` seconds, in a frame of the shape `box`; 1 when nobody is there.
    static func heads(_ source: Source, step: Double, count: Int, box: CGSize?, _ told: @escaping (Double) -> Void) async throws -> [Double] {
        let g = source.pictures(most: CGSize(width: 640, height: 640), exact: false), ask = VNGeneratePersonSegmentationRequest()
        g.requestedTimeToleranceBefore = moment(0.1); g.requestedTimeToleranceAfter = moment(0.1)
        ask.qualityLevel = .balanced; ask.outputPixelFormat = kCVPixelFormatType_OneComponent8
        var out: [Double] = []
        for await r in g.images(for: (0..<count).map { moment(min(Double($0) * step, max(0, source.seen.end.seconds - 0.05))) }) {
            try Task.checkCancellation()
            guard let image = try? r.image else { out.append(out.last ?? 1); continue }
            var part = CIImage(cgImage: image)
            if let box {
                let k = min(part.extent.width / box.width, part.extent.height / box.height), w = box.width * k, h = box.height * k
                part = part.cropped(to: CGRect(x: (part.extent.width - w) / 2, y: (part.extent.height - h) / 2, width: w, height: h))
            }
            try VNImageRequestHandler(ciImage: part).perform([ask])
            out.append(ask.results?.first.map { top($0.pixelBuffer) } ?? 1)
            told(Double(out.count) / Double(count))
        }
        return out
    }
    private static func top(_ mask: CVPixelBuffer) -> Double {
        CVPixelBufferLockBaseAddress(mask, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(mask, .readOnly) }
        let w = CVPixelBufferGetWidth(mask), h = CVPixelBufferGetHeight(mask), row = CVPixelBufferGetBytesPerRow(mask)
        guard let bytes = CVPixelBufferGetBaseAddress(mask)?.assumingMemoryBound(to: UInt8.self) else { return 1 }
        for y in 0..<h where (0..<w).reduce(0, { $0 + (bytes[y * row + $1] > 127 ? 1 : 0) }) * 20 > w { return Double(y) / Double(h) }
        return 1
    }

    /// A photo upright and no larger than a video needs.
    static func photo(_ from: URL, to: URL) throws {
        guard let image = UIImage(contentsOfFile: from.path) else { throw Trouble("Không đọc được ảnh này.") }
        let k = min(1, 2400 / max(image.size.width * image.scale, image.size.height * image.scale)), size = CGSize(width: (image.size.width * image.scale * k).rounded(), height: (image.size.height * image.scale * k).rounded())
        let one = UIGraphicsImageRendererFormat(); one.scale = 1; one.opaque = true; one.preferredRange = .standard
        try UIGraphicsImageRenderer(size: size, format: one).jpegData(withCompressionQuality: 0.92) { _ in image.draw(in: CGRect(origin: .zero, size: size)) }.write(to: to)
    }
}
