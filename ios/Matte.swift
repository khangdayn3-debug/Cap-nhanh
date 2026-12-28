// Who is in the picture, to the single hair: Robust Video Matting (ResNet50), made into a model for the iPhone by matte.py. It remembers the frames before,
// so the edge does not flicker, and tells the person's own colours where the background shines through. Where it cannot run, Vision of iOS takes its place.
import CoreImage
import CoreML
import Vision

final class Matte {
    struct Cut { let mask: CIImage; let person: CIImage? } // white on black; the person without the light of the background, right only at the edge
    private static let lock = NSLock(), queue = DispatchQueue(label: "matte", qos: .userInitiated)
    private static var models: [String: MLModel] = [:], failed = Set<String>()
    /// Told when the model has just become ready: the picture on show can be made again.
    static var ready: () -> Void = {}

    private let W: Double, H: Double, live: Bool, name: String, size: CGSize
    private var pace = 0.0 // seconds a frame takes while playing, 0 until it is known
    private var states: [String: MLFeatureValue] = [:], last: (shot: Int, t: Double)?, kept: (shot: Int, t: Double, cut: Cut?)?
    private let search = VNGeneratePersonSegmentationRequest(), follow = VNSequenceRequestHandler()
    /// Whether the last frame was cut out by the quicker way, to keep up with playing.
    private(set) var rough = false

    init(width: Double, height: Double, live: Bool) {
        W = width; H = height; self.live = live
        name = width > height ? "lying" : "upright"; size = width > height ? CGSize(width: 1280, height: 720) : CGSize(width: 720, height: 1280)
        search.outputPixelFormat = kCVPixelFormatType_OneComponent8
    }

    private static func load(_ name: String) -> MLModel? {
        if let m = lock.withLock({ models[name] }) { return m }
        return queue.sync {
            if let m = lock.withLock({ models[name] }) { return m }
            guard !failed.contains(name), #available(iOS 18.0, macOS 15.0, *), let url = Bundle.main.url(forResource: "Matte", withExtension: "mlmodelc") else { return nil }
            let setup = MLModelConfiguration()
            setup.functionName = name; setup.computeUnits = .all
            do { let m = try MLModel(contentsOf: url, configuration: setup); lock.withLock { models[name] = m }; return m } catch {
                failed.insert(name)
                #if PROBE
                print("matte: \(error)")
                #endif
                return nil
            }
        }
    }
    /// The first use of a model takes the phone some seconds: the preview does not wait for it, the finished video does.
    private func model() -> MLModel? {
        if !live { return Matte.load(name) }
        if let m = Matte.lock.withLock({ Matte.models[name] }) { return m }
        let name = name
        DispatchQueue.global(qos: .userInitiated).async { if Matte.load(name) != nil { Matte.ready() } }
        return nil
    }

    /// Nil when the phone cannot tell. The same moment is looked at only once, however often its colours change.
    func cut(_ picture: CIImage, at t: Double, shot: Int) -> Cut? {
        if let kept, kept.shot == shot, kept.t == t, !rough { return kept.cut }
        let goes = last.map { $0.shot == shot && t > $0.t && t - $0.t < 0.15 } ?? false
        if !goes { pace = 0 }
        last = (shot, t)
        var out: Cut?
        rough = false
        if let model = model(), !(live && goes && pace > 0.045) { out = fine(picture, model, goes) } else { rough = live; states = [:] }
        if out == nil { out = plain(picture, goes && live) }
        kept = (shot, t, out)
        return out
    }

    private func fine(_ picture: CIImage, _ model: MLModel, _ goes: Bool) -> Cut? {
        var buffer: CVPixelBuffer?
        CVPixelBufferCreate(nil, Int(size.width), Int(size.height), kCVPixelFormatType_32BGRA, [kCVPixelBufferIOSurfacePropertiesKey: [:], kCVPixelBufferMetalCompatibilityKey: true] as CFDictionary, &buffer)
        guard let buffer else { return nil }
        let k = min(size.width / W, size.height / H), fit = CGAffineTransform(a: k, b: 0, c: 0, d: k, tx: (size.width - W * k) / 2, ty: (size.height - H * k) / 2), box = CGRect(origin: .zero, size: size)
        ink.render(picture.transformed(by: fit, highQualityDownsample: true).composited(over: CIImage(color: .black).cropped(to: box)), to: buffer, bounds: box, colorSpace: nil)
        if !goes || states.isEmpty {
            states = [:]
            for (i, (depth, part)) in [(16, 5), (32, 10), (64, 20), (128, 40)].enumerated() { // it looks at two fifths of the size, halved again and again
                guard let zero = try? MLMultiArray(shape: [1, depth, Int(size.height) / part, Int(size.width) / part].map { NSNumber(value: $0) }, dataType: .float16) else { return nil }
                zero.withUnsafeMutableBytes { b, _ in b.initializeMemory(as: UInt8.self, repeating: 0) }
                states["r\(i + 1)i"] = MLFeatureValue(multiArray: zero)
            }
        }
        var answer: MLFeatureProvider?
        for _ in 0..<(goes ? 1 : 3) { // it sees a new scene clearly after some looks
            let began = Date()
            guard let ask = try? MLDictionaryFeatureProvider(dictionary: states.merging(["src": MLFeatureValue(pixelBuffer: buffer)]) { a, _ in a }), let out = try? model.prediction(from: ask) else { states = [:]; return nil }
            for i in 1...4 { states["r\(i)i"] = out.featureValue(for: "r\(i)o") }
            answer = out
            let took = Date().timeIntervalSince(began)
            if goes { pace = pace == 0 ? took : pace * 0.9 + took * 0.1 }
        }
        guard let mask = answer?.featureValue(for: "pha")?.imageBufferValue, let person = answer?.featureValue(for: "fgr")?.imageBufferValue else { return nil }
        let back = fit.inverted(), full = CGRect(x: 0, y: 0, width: W, height: H)
        func whole(_ b: CVPixelBuffer) -> CIImage { CIImage(cvPixelBuffer: b, options: [.colorSpace: NSNull()]).clampedToExtent().transformed(by: back).cropped(to: full) }
        return Cut(mask: grey(whole(mask), 1.06, -0.03), person: whole(person)) // the faintest traces are nobody
    }
    private func plain(_ picture: CIImage, _ quick: Bool) -> Cut? {
        search.qualityLevel = quick ? .balanced : .accurate
        guard (try? follow.perform([search], on: picture)) != nil, let mask = search.results?.first?.pixelBuffer else { return nil }
        let image = CIImage(cvPixelBuffer: mask, options: [.colorSpace: NSNull()])
        return Cut(mask: grey(image.transformed(by: CGAffineTransform(scaleX: W / image.extent.width, y: H / image.extent.height)), 1, 0), person: nil)
    }
    /// A picture of one channel in all three.
    private func grey(_ image: CIImage, _ k: Double, _ add: Double) -> CIImage {
        let red = CIVector(x: k, y: 0, z: 0, w: 0)
        return image.applyingFilter("CIColorMatrix", parameters: ["inputRVector": red, "inputGVector": red, "inputBVector": red, "inputAVector": CIVector(x: 0, y: 0, z: 0, w: 0), "inputBiasVector": CIVector(x: add, y: add, z: add, w: 1)]).applyingFilter("CIColorClamp")
    }
}
