// How one moment of the video looks: the picture, the zoom, the transition and the captions, put together on the graphics chip.
// The rules are those of the page (transitions.js, camera.js, drawStory in story.js); the letters come from it as painted pictures.
import CoreImage
import CoreImage.CIFilterBuiltins
import Foundation
import ImageIO
import Vision

struct Plan: Decodable {
    struct Enter: Decodable { let kind: String; let half: Double }
    struct Shot: Decodable { let start, end, from: Double; let path: String?; let still, gap: Bool?; let enter: Enter? }
    struct Sound: Decodable { let start, end, from, loud: Double; let rise, fall: Double?; let path: String }
    struct Move: Decodable { let start, from, to: Double }
    let length: Double, main: String, width, height: Int
    let shots: [Shot], sounds: [Sound], moves: [Move]
    var screens: [Screen]?
    var grade: Grade?
}

/** Colour adjustments (grade.js): tables of colours by name, and where each applies, in order. */
struct Grade: Decodable {
    struct Span: Decodable { let start, end: Double; let cube: String?; let sharpen, clarity, vignette, grain: Double? }
    let side: Int
    let cubes: [String: Data]
    let spans: [Span]
}

/** A caption: either words that move (`items`), or whole pictures one after the other (`flips`). */
struct Screen: Decodable {
    struct Picture: Decodable { let url: String; let x, y, w, h: Double }
    struct Item: Decodable { let at, way, px, cx, cy: Double; let move: Int?; let sharp: Picture; let glow: Picture? }
    struct Flip: Decodable { let from: Double; let picture: Picture }
    let start, end, x, y: Double
    let behind: Bool?
    let items: [Item]?, flips: [Flip]?
}

struct Look {
    var o = 1.0, x = 0.0, y = 0.0, s = 1.0, r = 0.0
    var inset: [Double]?, round: Double?, bands: Double?
}

private func ease(_ x: Double) -> Double { x < 0.5 ? 4 * x * x * x : 1 - pow(2 - 2 * x, 3) / 2 }
private func part(_ x: Double, _ a: Double, _ b: Double) -> Double { max(0, min(1, (x - a) / (b - a))) }

/// Both pictures of a transition at x, 0 to 1 with the cut at 0.5. One that is not seen is nil.
func looks(_ kind: String, _ x: Double) -> (a: Look?, b: Look?) {
    let e = ease(x)
    func push(_ dx: Double, _ dy: Double) -> (Look?, Look?) { (Look(x: -dx * e, y: -dy * e), Look(x: dx * (1 - e), y: dy * (1 - e))) }
    switch kind {
    case "black", "white": return x < 0.5 ? (Look(o: 1 - 2 * x), nil) : (nil, Look(o: 2 * x - 1))
    case "left": return push(1, 0)
    case "right": return push(-1, 0)
    case "up": return push(0, 1)
    case "down": return push(0, -1)
    case "cover": return (Look(x: -0.3 * e), Look(x: 1 - e))
    case "in": return (Look(s: 1 + 1.2 * e), Look(o: part(x, 0.3, 0.7), s: 0.5 + 0.5 * e))
    case "out": return (Look(o: 1 - part(x, 0.3, 0.7), s: 1 - 0.5 * e), Look(s: 1.6 - 0.6 * e))
    case "spin": return (Look(s: 1 + e, r: 30 * e), Look(o: part(x, 0.4, 0.6), s: 2 - e, r: 30 * e - 30))
    case "shake":
        let k = 1 - abs(2 * x - 1), l = Look(x: 0.06 * k * sin(x * 40), y: 0.05 * k * cos(x * 53), s: 1 + 0.2 * k)
        return x < 0.5 ? (l, nil) : (nil, l)
    case "wipe": return (Look(), Look(inset: [0, 0, 0, 1 - e]))
    case "split": return (Look(), Look(inset: [0, (1 - e) / 2, 0, (1 - e) / 2]))
    case "circle": return (Look(), Look(round: e))
    case "blinds": return (Look(), Look(bands: e))
    default: return (Look(), Look(o: x)) // dissolve
    }
}

/// Paints the frames of one plan. Used from one queue at a time.
final class Painter {
    let plan: Plan
    var stills: [Int: CIImage] = [:] // photos, by shot
    var firsts: [Int: CIImage] = [:], lasts: [Int: CIImage] = [:] // pictures that stand still in a transition, by shot
    private let W: Double, H: Double, full: CGRect
    private var kept: (shot: Int, picture: CIImage)?
    private var letters: (screen: Int, pictures: [String: CIImage]) = (-1, [:]) // only of the caption on show: all of them would fill the memory
    private let people = VNGeneratePersonSegmentationRequest(), follow = VNSequenceRequestHandler()

    private let lock = NSLock()
    private var colors: Grade?
    /// Set from the page while the film plays, read where the frames are made.
    var grade: Grade? { get { lock.withLock { colors } } set { lock.withLock { colors = newValue } } }

    init(_ plan: Plan) {
        self.plan = plan
        colors = plan.grade
        W = Double(plan.width); H = Double(plan.height)
        full = CGRect(x: 0, y: 0, width: plan.width, height: plan.height)
        people.qualityLevel = .balanced
        people.outputPixelFormat = kCVPixelFormatType_OneComponent8
    }

    /// The whole frame at t. `picture`: what the file of shot i shows then.
    func frame(_ t: Double, shot i: Int, picture: CIImage?) -> CIImage {
        if let picture { kept = (i, picture) }
        let now = stills[i] ?? picture ?? (kept?.shot == i ? kept?.picture : nil) // a file whose picture ends before its sound: the last one stays
        let zoom = zoom(t), black = CIImage(color: .black).cropped(to: full)
        var out = black
        if let now {
            if let (kind, x, late) = crossing(i, t), let mate = late ? lasts[i - 1] : firsts[i + 1] {
                let (a, b) = looks(kind, x), under = (late ? mate : now, a), over = (late ? now : mate, b)
                if kind == "white" { out = CIImage(color: .white).cropped(to: full) }
                for (image, look) in kind == "out" ? [over, under] : [under, over] { if let look { out = dressed(image, look, zoom).composited(over: out) } }
                out = out.cropped(to: full)
            } else { out = dressed(now, Look(), zoom).composited(over: black).cropped(to: full) }
        }
        return captions(t, over: graded(t, out)) // captions keep their own colours
    }

    private func graded(_ t: Double, _ picture: CIImage) -> CIImage {
        guard let grade else { return picture }
        var out = picture
        for s in grade.spans where t >= s.start && t < s.end {
            if let name = s.cube, let table = grade.cubes[name] {
                out = out.applyingFilter("CIColorCube", parameters: ["inputCubeDimension": grade.side, "inputCubeData": table])
            }
            if let k = s.clarity { out = out.clampedToExtent().applyingFilter("CIUnsharpMask", parameters: ["inputRadius": W / 40, "inputIntensity": k * 0.8]).cropped(to: full) }
            if let k = s.sharpen { out = out.clampedToExtent().applyingFilter("CISharpenLuminance", parameters: ["inputSharpness": k * 1.5, "inputRadius": W / 600]).cropped(to: full) }
            if let k = s.vignette {
                let edge = CIFilter.radialGradient(), far = Float(hypot(W, H) / 2)
                edge.center = CGPoint(x: W / 2, y: H / 2); edge.radius0 = far * 0.45; edge.radius1 = far
                edge.color0 = CIColor(red: 0, green: 0, blue: 0, alpha: 0); edge.color1 = CIColor(red: 0, green: 0, blue: 0, alpha: CGFloat(k))
                out = edge.outputImage!.cropped(to: full).composited(over: out)
            }
            if let k = s.grain { // grey noise, new in every frame, laid softly over the picture
                let shift = (t * 30).rounded()
                let noise = CIFilter.randomGenerator().outputImage!.transformed(by: CGAffineTransform(translationX: (shift * 127).truncatingRemainder(dividingBy: 997), y: (shift * 71).truncatingRemainder(dividingBy: 991)))
                let grey = noise.applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: k * 0.5, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: k * 0.5, y: 0, z: 0, w: 0), "inputBVector": CIVector(x: k * 0.5, y: 0, z: 0, w: 0),
                    "inputAVector": CIVector(x: 0, y: 0, z: 0, w: 0), "inputBiasVector": CIVector(x: 0.5 - k * 0.25, y: 0.5 - k * 0.25, z: 0.5 - k * 0.25, w: 1)])
                out = grey.cropped(to: full).applyingFilter("CISoftLightBlendMode", parameters: [kCIInputBackgroundImageKey: out]).cropped(to: full)
            }
        }
        return out
    }

    private func zoom(_ t: Double) -> Double {
        guard let m = plan.moves.last(where: { t >= $0.start }) else { return 1 }
        return m.from + (m.to - m.from) * (1 - pow(1 - pow(min(1, (t - m.start) / 0.7), 1.5), 4))
    }

    private func crossing(_ i: Int, _ t: Double) -> (String, Double, Bool)? {
        let s = plan.shots[i]
        if let e = s.enter, t < s.start + e.half { return (e.kind, 0.5 + (t - s.start) / e.half / 2, true) }
        if i + 1 < plan.shots.count, let e = plan.shots[i + 1].enter, t > plan.shots[i + 1].start - e.half { return (e.kind, 0.5 - (plan.shots[i + 1].start - t) / e.half / 2, false) }
        return nil
    }

    /// A picture that fills the frame, changed that way. Heights count from the top here, and from the bottom in Core Image.
    private func dressed(_ image: CIImage, _ l: Look, _ zoom: Double) -> CIImage {
        let w = image.extent.width, h = image.extent.height, k = max(W / w, H / h)
        var out = image.transformed(by: CGAffineTransform(a: k, b: 0, c: 0, d: k, tx: (W - w * k) / 2 - image.extent.minX * k, ty: (H - h * k) / 2 - image.extent.minY * k), highQualityDownsample: k < 0.75)
            .clampedToExtent().cropped(to: full)
        if let i = l.inset { out = out.cropped(to: CGRect(x: i[3] * W, y: i[2] * H, width: max(0, 1 - i[1] - i[3]) * W, height: max(0, 1 - i[0] - i[2]) * H)) }
        if let bands = l.bands {
            let whole = out
            out = (0..<8).reduce(CIImage.empty()) { $1 == 0 && bands == 0 ? $0 : whole.cropped(to: CGRect(x: 0, y: H - (Double($1) + bands) / 8 * H, width: W, height: bands / 8 * H)).composited(over: $0) }
        }
        if let round = l.round {
            let hole = CIFilter.radialGradient(), radius = Float(round * hypot(W, H) / 2)
            hole.center = CGPoint(x: W / 2, y: H / 2); hole.radius0 = max(0, radius - 1); hole.radius1 = radius
            hole.color0 = .white; hole.color1 = .clear
            out = masked(out, hole.outputImage!)
        }
        let s = l.s * zoom
        if s != 1 || l.x != 0 || l.y != 0 || l.r != 0 {
            out = out.transformed(by: CGAffineTransform(translationX: W / 2 + l.x * W, y: H / 2 - l.y * H).rotated(by: -l.r * .pi / 180).scaledBy(x: s, y: s).translatedBy(x: -W / 2, y: -H / 2))
        }
        return faded(out, l.o)
    }

    private func faded(_ image: CIImage, _ o: Double) -> CIImage {
        o >= 1 ? image : image.applyingFilter("CIColorMatrix", parameters: ["inputAVector": CIVector(x: 0, y: 0, z: 0, w: max(0, o))])
    }

    private func masked(_ image: CIImage, _ mask: CIImage) -> CIImage {
        let f = CIFilter.blendWithAlphaMask()
        f.inputImage = image; f.maskImage = mask; f.backgroundImage = CIImage.empty()
        return f.outputImage!.cropped(to: image.extent)
    }

    // MARK: captions

    private func captions(_ t: Double, over base: CIImage) -> CIImage {
        guard let screens = plan.screens, let n = screens.firstIndex(where: { t >= $0.start && t < $0.end }) else { return base }
        if letters.screen != n { letters = (n, [:]) }
        let s = screens[n]
        var sheet = CIImage.empty()
        if let flips = s.flips {
            guard let k = flips.lastIndex(where: { t >= $0.from }), let image = letter("f\(k)", flips[k].picture) else { return base }
            sheet = laid(image, flips[k].picture, s.x, s.y)
        } else if let items = s.items {
            for glow in [true, false] { for (k, i) in items.enumerated() {
                guard let picture = glow ? i.glow : i.sharp, let shown = word(t, s, i, picture, glow, "\(glow)\(k)") else { continue }
                sheet = shown.composited(over: sheet)
            } }
        }
        if s.behind == true, let person = person(base) {
            let f = CIFilter.blendWithMask()
            f.inputImage = CIImage.empty(); f.backgroundImage = sheet; f.maskImage = person
            if let cut = f.outputImage { sheet = cut.cropped(to: full) }
        }
        return sheet.composited(over: base).cropped(to: full)
    }

    /// One word on its way in or out; the numbers are those of story.js.
    private func word(_ t: Double, _ s: Screen, _ i: Screen.Item, _ picture: Screen.Picture, _ glow: Bool, _ name: String) -> CIImage? {
        func settle(_ p: Double) -> Double { 1 - pow(1 - p, 4) }
        func swing(_ p: Double) -> Double { p * p * (3 - 2 * p) }
        func gone(_ from: Double, _ secs: Double) -> Double { max(0, min(1, (t - from) / secs)) }
        let out = 0.1, alpha = (i.move != nil ? swing(gone(i.at, 0.18)) : gone(i.at, 0.1)) * (1 - gone(s.end - out, out))
        guard alpha > 0, var image = letter(name, picture) else { return nil }
        var size = 1.0, rise = 0.0
        let p = gone(i.at, 0.4)
        switch i.move {
        case 0: size = 0.86 + 0.14 * settle(p)
        case 1:
            let written = swing(p)
            if !glow, written < 1 { // whole up to the pen, then fading out
                let strip = (i.px * 0.05).rounded(.up), pen = (written * (picture.w + 14 * strip)).rounded(), k = image.extent.width / picture.w
                let f = CIFilter.linearGradient()
                f.point0 = CGPoint(x: (pen - 14.5 * strip) * k, y: 0); f.point1 = CGPoint(x: (pen + 0.5 * strip) * k, y: 0)
                f.color0 = .white; f.color1 = .clear
                image = masked(image, f.outputImage!)
            }
        case 2: size = 1.12 - 0.12 * settle(p)
        default: rise = 1 - settle(gone(i.at, 0.24))
        }
        var shown = laid(image, picture, s.x, s.y + i.way * rise)
        if size != 1 {
            let x = s.x + i.cx, y = H - (s.y + i.cy)
            shown = shown.transformed(by: CGAffineTransform(translationX: x, y: y).scaledBy(x: size, y: size).translatedBy(x: -x, y: -y))
        }
        return faded(shown, alpha)
    }

    private func laid(_ image: CIImage, _ p: Screen.Picture, _ x: Double, _ y: Double) -> CIImage {
        image.transformed(by: CGAffineTransform(a: p.w / image.extent.width, b: 0, c: 0, d: p.h / image.extent.height, tx: x + p.x, ty: H - (y + p.y + p.h)))
    }

    private func letter(_ name: String, _ p: Screen.Picture) -> CIImage? {
        if let known = letters.pictures[name] { return known }
        guard let comma = p.url.firstIndex(of: ","), let data = Data(base64Encoded: String(p.url[p.url.index(after: comma)...])), let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary) else { return nil }
        let out = CIImage(cgImage: image, options: [.colorSpace: NSNull()])
        letters.pictures[name] = out
        return out
    }

    /// Where the speaker is: white on black, as large as the frame. Nil when the phone cannot tell.
    private func person(_ base: CIImage) -> CIImage? {
        guard (try? follow.perform([people], on: base)) != nil, let mask = people.results?.first?.pixelBuffer else { return nil }
        let image = CIImage(cvPixelBuffer: mask, options: [.colorSpace: NSNull()])
        return image.transformed(by: CGAffineTransform(scaleX: W / image.extent.width, y: H / image.extent.height))
    }
}
