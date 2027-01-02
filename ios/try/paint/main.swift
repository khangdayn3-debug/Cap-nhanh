// What the painter makes, tried on the Mac itself, where people are found too and films can be made with known colours: paint <plans.json> <photo> <folder for pictures>
import AVFoundation
import CoreImage
import Foundation
import VideoToolbox

struct Job: Decodable { let name: String, plan: Plan, kind: String?, dots: [[[Double]]]? }
setvbuf(stdout, nil, _IONBF, 0)
let args = CommandLine.arguments, everything = try JSONDecoder().decode([Job].self, from: Data(contentsOf: URL(fileURLWithPath: args[1]))), jobs = everything.filter { $0.dots == nil }
let photo = CIImage(contentsOf: URL(fileURLWithPath: args[2]), options: [.colorSpace: NSNull()])!, folder = URL(fileURLWithPath: args[3])
let sRGB = CGColorSpace(name: CGColorSpace.sRGB)!
func keep(_ image: CIImage, _ name: String) throws { // the values as they are
    let r = image.extent.integral, line = Int(r.width) * 4
    var dots = [UInt8](repeating: 0, count: line * Int(r.height)); ink.render(image, toBitmap: &dots, rowBytes: line, bounds: r, format: .RGBA8, colorSpace: nil)
    let made = CIImage(bitmapData: Data(dots), bytesPerRow: line, size: r.size, format: .RGBA8, colorSpace: sRGB)
    try CIContext().writePNGRepresentation(of: made, to: folder.appendingPathComponent(name), format: .RGBA8, colorSpace: sRGB)
}
func sheet(_ w: Int, _ h: Int) -> CIImage { CIImage(color: .black).cropped(to: CGRect(x: 0, y: 0, width: w, height: h)) }

// every effect on a photo
let rows = (jobs.count + 3) / 4
var all = sheet(1440, rows * 640), faces = sheet(2100, 900), edges = faces
for (n, job) in jobs.enumerated() {
    let painter = Painter(job.plan)
    painter.stills[0] = photo
    var made: CGImage?, began = Date()
    for k in 0..<4 { if k == 1 { began = Date() }; made = ink.createCGImage(painter.frame(1 + Double(k) / 30, shot: 0, picture: nil), from: CGRect(x: 0, y: 0, width: 1080, height: 1920)) }
    print(n, job.name, String(format: "%.0f ms a frame", Date().timeIntervalSince(began) / 3 * 1000))
    let image = CIImage(cgImage: made!, options: [.colorSpace: NSNull()]), face = image.cropped(to: CGRect(x: 150, y: 1020, width: 700, height: 900))
    all = image.transformed(by: CGAffineTransform(a: 1 / 3, b: 0, c: 0, d: 1 / 3, tx: Double(n % 4) * 360, ty: Double(rows - 1 - n / 4) * 640)).composited(over: all)
    if let i = ["goc", "da", "nen nhoe"].firstIndex(of: job.name) { faces = face.transformed(by: CGAffineTransform(translationX: Double(i) * 700 - 150, y: -1020)).composited(over: faces) }
    if let i = ["xoa nen xanh", "xoa nen trang", "nen"].firstIndex(of: job.name) { edges = face.transformed(by: CGAffineTransform(translationX: Double(i) * 700 - 150, y: -1020)).composited(over: edges) }
}
try keep(all, "paint.png"); try keep(faces, "face.png"); try keep(edges, "edge.png")

// known colours through whole plans, against what the page works out (wholeLook() in grade.js)
for job in everything {
    guard let dots = job.dots else { continue }
    var worst = 0.0, sum = 0.0
    for d in dots {
        let painter = Painter(job.plan), flat = CIImage(color: CIColor(red: d[0][0], green: d[0][1], blue: d[0][2])).cropped(to: CGRect(x: 0, y: 0, width: 1080, height: 1920))
        painter.logged = job.kind == "log"
        var got = [Float](repeating: 0, count: 4)
        ink.render(painter.frame(1, shot: 0, picture: flat, code: job.kind == "log" ? .log : job.kind == "hlg" ? .hlg : .plain), toBitmap: &got, rowBytes: 16, bounds: CGRect(x: 540, y: 960, width: 1, height: 1), format: .RGBAf, colorSpace: nil)
        for k in 0..<3 { let far = abs(Double(got[k]) - d[1][k]) * 255; worst = max(worst, far); sum += far }
    }
    print("known", job.name.prefix(90), String(format: "off by %.2f on average, %.2f at most of 255", sum / Double(dots.count * 3), worst))
}
print("filters:", ["CIEdgePreserveUpsampleFilter", "CINoiseReduction", "CILuminosityBlendMode"].map { "\($0) \(CIFilter(name: $0) == nil ? "MISSING" : "there")" }.joined(separator: ", "))

// a recording with known values, tagged like those of the iPhone
func four(_ v: OSType) -> String { String(bytes: [24, 16, 8, 0].map { UInt8(v >> $0 & 255) }, encoding: .ascii) ?? "?" }
func record(_ url: URL, _ codec: AVVideoCodecType, _ tag: String, width w: Int = 1080, height h: Int = 1920, _ draw: (Int, UnsafeMutablePointer<UInt16>, Int, UnsafeMutablePointer<UInt16>, Int) -> Void) async throws {
    try? FileManager.default.removeItem(at: url)
    let writer = try AVAssetWriter(outputURL: url, fileType: .mov)
    var set: [String: Any] = [AVVideoCodecKey: codec, AVVideoWidthKey: w, AVVideoHeightKey: h]
    if codec == .hevc { set[AVVideoCompressionPropertiesKey] = [AVVideoProfileLevelKey: kVTProfileLevel_HEVC_Main10_AutoLevel as String] }
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: set), port = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: nil)
    writer.add(input)
    guard writer.startWriting() else { throw writer.error! }
    writer.startSession(atSourceTime: .zero)
    for n in 0..<45 {
        var made: CVPixelBuffer?
        CVPixelBufferCreate(nil, w, h, kCVPixelFormatType_422YpCbCr10BiPlanarVideoRange, [kCVPixelBufferIOSurfacePropertiesKey: [:]] as CFDictionary, &made)
        let b = made!
        CVPixelBufferLockBaseAddress(b, [])
        draw(n, CVPixelBufferGetBaseAddressOfPlane(b, 0)!.assumingMemoryBound(to: UInt16.self), CVPixelBufferGetBytesPerRowOfPlane(b, 0) / 2, CVPixelBufferGetBaseAddressOfPlane(b, 1)!.assumingMemoryBound(to: UInt16.self), CVPixelBufferGetBytesPerRowOfPlane(b, 1) / 2)
        CVPixelBufferUnlockBaseAddress(b, [])
        CVBufferSetAttachment(b, kCVImageBufferColorPrimariesKey, kCVImageBufferColorPrimaries_ITU_R_2020, .shouldPropagate)
        CVBufferSetAttachment(b, kCVImageBufferYCbCrMatrixKey, kCVImageBufferYCbCrMatrix_ITU_R_2020, .shouldPropagate)
        if tag == "log" { CVBufferSetAttachment(b, kCVImageBufferLogTransferFunctionKey, kCVImageBufferLogTransferFunction_AppleLog, .shouldPropagate) } else { CVBufferSetAttachment(b, kCVImageBufferTransferFunctionKey, kCVImageBufferTransferFunction_ITU_R_2100_HLG, .shouldPropagate) }
        while !input.isReadyForMoreMediaData { try await Task.sleep(for: .milliseconds(5)) }
        if !port.append(b, withPresentationTime: CMTime(value: CMTimeValue(n), timescale: 30)) { throw writer.error! }
    }
    input.markAsFinished(); await writer.finishWriting()
    if writer.status != .completed { throw writer.error! }
}
/// Above: grey steps; below: a slow ramp from 0.45 to 0.55, as in a sky.
func greys(_ n: Int, _ y: UnsafeMutablePointer<UInt16>, _ ry: Int, _ c: UnsafeMutablePointer<UInt16>, _ rc: Int) {
    for j in 0..<1920 { for i in 0..<1080 { let v = j < 960 ? Double(i / 108) / 9 : 0.45 + 0.1 * Double(i) / 1079; y[j * ry + i] = UInt16(64 + 876 * v) << 6; c[j * rc + i] = 512 << 6 } }
}
func plan(_ w: Int = 1080, _ h: Int = 1920, grade: String = "null") throws -> Plan {
    try JSONDecoder().decode(Plan.self, from: Data(#"{"length":1.4,"main":"a","width":\#(w),"height":\#(h),"shots":[{"start":0,"end":1.4,"from":0,"path":"a"}],"sounds":[],"moves":[],"grade":\#(grade)}"#.utf8))
}
/// The values of a row of a finished file, and how many different ones the slow ramp has.
func rowOf(_ url: URL) async throws -> (steps: [Double], shades: Int) {
    let asset = AVURLAsset(url: url), track = try await asset.loadTracks(withMediaType: .video)[0], reader = try AVAssetReader(asset: asset), out = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr10BiPlanarVideoRange])
    reader.add(out); reader.startReading()
    for _ in 0..<5 { _ = out.copyNextSampleBuffer() }
    guard let b = out.copyNextSampleBuffer()?.imageBuffer else { throw reader.error ?? Trouble("no picture") }
    CVPixelBufferLockBaseAddress(b, .readOnly); defer { CVPixelBufferUnlockBaseAddress(b, .readOnly) }
    let y = CVPixelBufferGetBaseAddressOfPlane(b, 0)!.assumingMemoryBound(to: UInt16.self), r = CVPixelBufferGetBytesPerRowOfPlane(b, 0) / 2
    return ((0..<10).map { (Double(y[480 * r + $0 * 108 + 54] >> 6) - 64) / 876 }, Set((0..<1080).map { y[1440 * r + $0] >> 6 }).count)
}
func about(_ url: URL) async throws -> String {
    let f = try await AVURLAsset(url: url).loadTracks(withMediaType: .video)[0].load(.formatDescriptions)[0], e = CMFormatDescriptionGetExtensions(f) as? [String: Any] ?? [:]
    return four(CMFormatDescriptionGetMediaSubType(f)) + " " + ["CVImageBufferColorPrimaries", "CVImageBufferTransferFunction", "LogTransferFunction", "CVImageBufferYCbCrMatrix", "BitsPerComponent"].map { "\($0.replacingOccurrences(of: "CVImageBuffer", with: ""))=\(e[$0] ?? "-")" }.joined(separator: " ")
}
let tmp = FileManager.default.temporaryDirectory
print("ink key", kCVImageBufferLogTransferFunctionKey, "=", kCVImageBufferLogTransferFunction_AppleLog)
for (codec, tag) in [(AVVideoCodecType.proRes422, "log"), (.hevc, "log"), (.hevc, "hlg")] {
    do {
        let url = tmp.appendingPathComponent("\(codec.rawValue)-\(tag).mov"), done = tmp.appendingPathComponent("done.mp4")
        try await record(url, codec, tag, greys)
        let source = try await Source.of(url)
        print("\n\(url.lastPathComponent):", try await about(url), "| taken as", source.code, source.deep ? "deep" : "")
        for (name, grade) in [("as it comes", "null"), ("delog", #"{"side":2,"cubes":{},"spans":[{"start":0,"end":9,"log":{"mode":"on"}}]}"#), ("2 stops up", #"{"side":2,"cubes":{},"spans":[{"start":0,"end":9,"log":{"mode":"on","ev":0.6667}}]}"#)] {
            let film = try await Film(plan(grade: grade), live: false) { $0 == "a" ? url : Bundle.main.bundleURL.appendingPathComponent($0) }, began = Date()
            try await film.export(to: done) { _ in }
            let (steps, shades) = try await rowOf(done)
            print("  \(name):", steps.map { String(format: "%.3f", $0) }.joined(separator: " "), "| shades of the ramp", shades, "|", try await about(done), String(format: "%.1f s", Date().timeIntervalSince(began)))
        }
        if tag == "log" { print("  wanted of delog:", (0..<10).map { i in let t = Log.table(.log, Log.Dials()), n = Log.side, p = Double(i) / 9 * Double(n - 1), k = Int(p.rounded()); return t.withUnsafeBytes { String(format: "%.3f", $0.bindMemory(to: Float.self)[(k * (1 + n + n * n)) * 4]) } }.joined(separator: " "), "(nearest points of the table)") }
    } catch { print("  failed:", error) }
}
print("light of grey card", Log.light(0.4883, .log), "table made in", { let b = Date(); _ = Log.table(.log, Log.Dials(ev: 0.1)); return String(format: "%.0f ms", Date().timeIntervalSince(b) * 1000) }())

// a face that wanders: the photo moved about, filmed, then followed
do {
    let url = tmp.appendingPathComponent("walk.mov"), small = photo.transformed(by: CGAffineTransform(scaleX: 0.5, y: 0.5))
    func way(_ n: Int) -> (Double, Double) { (Double(n) * 4, sin(Double(n) / 8) * 60) } // to the right, up and down
    try? FileManager.default.removeItem(at: url)
    let writer = try AVAssetWriter(outputURL: url, fileType: .mov), input = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: 1080, AVVideoHeightKey: 1920]), port = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: 1080, kCVPixelBufferHeightKey as String: 1920])
    writer.add(input); writer.startWriting(); writer.startSession(atSourceTime: .zero)
    for n in 0..<45 {
        var b: CVPixelBuffer?; CVPixelBufferPoolCreatePixelBuffer(nil, port.pixelBufferPool!, &b)
        let (x, y) = way(n)
        ink.render(small.transformed(by: CGAffineTransform(translationX: 100 + x, y: 600 + y)).composited(over: CIImage(color: CIColor(red: 0.4, green: 0.45, blue: 0.4)).cropped(to: CGRect(x: 0, y: 0, width: 1080, height: 1920))), to: b!, bounds: CGRect(x: 0, y: 0, width: 1080, height: 1920), colorSpace: nil)
        while !input.isReadyForMoreMediaData { try await Task.sleep(for: .milliseconds(5)) }
        port.append(b!, withPresentationTime: CMTime(value: CMTimeValue(n), timescale: 30))
    }
    input.markAsFinished(); await writer.finishWriting()
    // at n = 20: the face, and the patch on the chest
    for (name, box) in [("face", CGRect(x: 0.25, y: 0.13, width: 0.32, height: 0.22)), ("patch", CGRect(x: 0.22, y: 0.40, width: 0.14, height: 0.08))] {
        let film = try await Film(plan(360, 640), live: false) { $0 == "a" ? url : Bundle.main.bundleURL.appendingPathComponent($0) }, (x0, y0) = way(20)
        let began = Date(), path = try await Track.follow(film, at: 20.0 / 30, from: 0, to: 1.35, box: box) { _ in }
        let off = path.points.enumerated().map { i, p in let (x, y) = way(i * 2); return hypot((p[0] - box.midX) * 1080 - (x - x0), (p[1] - box.midY) * 1920 + (y - y0)) }
        print("follow \(name): a face \(path.face), \(path.points.count) points in", String(format: "%.1f s, off by %.0f points of 1080 on average, %.0f at worst, size", Date().timeIntervalSince(began), off.reduce(0, +) / Double(off.count), off.max()!), path.points.map { $0[2] }.min()!, "to", path.points.map { $0[2] }.max()!)
    }
} catch { print("follow failed:", error) }

// how much of an ordinary video is left at the end: a file as CapCut gives it, through the app and compared point by point
func lights(_ url: URL, _ wanted: Set<Int>) async throws -> (pictures: [Int: [UInt16]], count: Int) {
    let asset = AVURLAsset(url: url), track = try await asset.loadTracks(withMediaType: .video)[0], reader = try AVAssetReader(asset: asset), out = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr10BiPlanarVideoRange])
    reader.add(out); reader.startReading()
    var found: [Int: [UInt16]] = [:], n = 0
    while let s = out.copyNextSampleBuffer() {
        guard let b = s.imageBuffer else { continue }
        if wanted.contains(n) {
            CVPixelBufferLockBaseAddress(b, .readOnly)
            let y = CVPixelBufferGetBaseAddressOfPlane(b, 0)!.assumingMemoryBound(to: UInt16.self), r = CVPixelBufferGetBytesPerRowOfPlane(b, 0) / 2, w = CVPixelBufferGetWidth(b), h = CVPixelBufferGetHeight(b)
            var all = [UInt16](); all.reserveCapacity(w * h)
            for j in 0..<h { for i in 0..<w { all.append(y[j * r + i] >> 6) } }
            found[n] = all
            CVPixelBufferUnlockBaseAddress(b, .readOnly)
        }
        n += 1
    }
    return (found, n)
}
/// In decibels: above 40 no eye sees a difference, above 45 no second look either.
func likeness(_ a: [UInt16], _ b: [UInt16]) -> Double {
    guard a.count == b.count, !a.isEmpty else { return 0 }
    var sum = 0.0
    for i in 0..<a.count { let d = Double(a[i]) - Double(b[i]); sum += d * d }
    return 10 * log10(876 * 876 / max(1e-9, sum / Double(a.count)))
}
for (w, h, step, per, bits) in [(1080, 1920, 1001, 30000, 25), (1080, 1920, 1, 30, 100), (2160, 3840, 1, 30, 60)] {
    do {
        let url = tmp.appendingPathComponent("capcut.mp4"), box = CGRect(x: 0, y: 0, width: w, height: h), size = Double(w) / 1080, frames = 44
        try? FileManager.default.removeItem(at: url)
        let writer = try AVAssetWriter(outputURL: url, fileType: .mp4), input = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: w, AVVideoHeightKey: h, AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: bits * 1_000_000],
            AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2]]), port = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
        input.mediaTimeScale = CMTimeScale(per); writer.add(input); writer.startWriting(); writer.startSession(atSourceTime: .zero)
        let fill = photo.transformed(by: CGAffineTransform(scaleX: 1.2 * Double(h) / photo.extent.height, y: 1.2 * Double(h) / photo.extent.height)), noise = CIFilter(name: "CIRandomGenerator")!.outputImage!.premultiplyingAlpha().applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: 0.03, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: 0.03, y: 0, z: 0, w: 0), "inputBVector": CIVector(x: 0.03, y: 0, z: 0, w: 0), "inputAVector": CIVector(x: 0, y: 0, z: 0, w: 0), "inputBiasVector": CIVector(x: 0, y: 0, z: 0, w: 1)])
        for n in 0..<frames {
            var b: CVPixelBuffer?; CVPixelBufferPoolCreatePixelBuffer(nil, port.pixelBufferPool!, &b)
            let moved = fill.transformed(by: CGAffineTransform(translationX: -fill.extent.minX - Double(n) * 3 * size, y: -fill.extent.minY - Double(n) * 2 * size)) // with the grain of a camera
            ink.render(noise.transformed(by: CGAffineTransform(translationX: Double(n * 37 % 101), y: Double(n * 53 % 97))).applyingFilter("CIAdditionCompositing", parameters: [kCIInputBackgroundImageKey: moved]).cropped(to: box), to: b!, bounds: box, colorSpace: nil)
            while !input.isReadyForMoreMediaData { try await Task.sleep(for: .milliseconds(5)) }
            port.append(b!, withPresentationTime: CMTime(value: CMTimeValue(n * step), timescale: CMTimeScale(per)))
        }
        input.markAsFinished(); await writer.finishWriting()
        Source.forget() // the file of the round before had the same name
        let secs = Double(frames * step) / Double(per), looks = [5, 20, 38]
        print("\nfrom CapCut:", try await Film.facts(url))
        let old = try await lights(url, Set(looks))
        func tell(_ name: String, _ done: URL, _ began: Date) async throws {
            let took = Date().timeIntervalSince(began), new = try await lights(done, Set(looks))
            print("  \(name):", try await Film.facts(done), "|", old.count, "frames, then", new.count, "|", looks.map { String(format: "%.1f", likeness(old.pictures[$0] ?? [], new.pictures[$0] ?? [])) }.joined(separator: " "), "dB, lighter by", looks.map { n in let a = old.pictures[n] ?? [], b = new.pictures[n] ?? []; return String(format: "%.2f", Double(b.reduce(0) { $0 + Int($1) } - a.reduce(0) { $0 + Int($1) }) / Double(max(1, a.count)) / 4) }.joined(separator: " "), "of 255 |", String(format: "%.1f s", took))
        }
        let text = #"{"length":\#(secs),"main":"a","width":\#(w),"height":\#(h),"shots":[{"start":0,"end":\#(secs),"from":0,"path":"a"}],"sounds":[],"moves":[],"grade":null}"#
        func film() async throws -> Film { try await Film(JSONDecoder().decode(Plan.self, from: Data(text.utf8)), live: false) { $0 == "a" ? url : Bundle.main.bundleURL.appendingPathComponent($0) } }
        let done = tmp.appendingPathComponent("left.mp4")
        for (name, simple) in [("ours", false), ("ready-made", true)] {
            let f = try await film(), began = Date()
            if simple { try await f.simply(to: done) { _ in } } else { try await f.export(to: done) { _ in } }
            try await tell(name, done, began)
        }
    } catch { print("  failed:", error) }
}
