// How one moment of the video looks: the picture, the zoom, the transition and the captions, put together on the graphics chip.
// The rules are those of the page (transitions.js, camera.js, drawStory in story.js); the letters come from it as painted pictures.
import CoreImage
import CoreImage.CIFilterBuiltins
import Foundation
import ImageIO

struct Plan: Decodable {
    struct Enter: Decodable { let kind: String; let half: Double }
    struct Shot: Decodable { let start, end, from: Double; let path: String?; let still, gap: Bool?; let enter: Enter? }
    struct Sound: Decodable { let start, end, from, loud: Double; let rise, fall: Double?; let path: String }
    struct Move: Decodable { let start, from, to: Double }
    let length: Double, main: String
    var width, height: Int
    let shots: [Shot], sounds: [Sound], moves: [Move]
    var screens: [Screen]?
    var grade: Grade?
    var keys: [[Double]]? // keyframes of the zoom, [seconds, zoom], on top of the moves
}

/** Colour adjustments (grade.js): tables of colours by name, and where each applies, in order. */
struct Grade: Decodable {
    struct Span: Decodable {
        let start, end: Double
        let cube: String?; let sharpen, clarity, vignette, grain, grainSize, glow, glowSize, glowFrom, halation, mist, skin, blur, fringe: Double?; let glowTint: [Double]?
        let part: String?, window: Window?, key: String?, show: Bool? // where it applies
        let ground: [Double]?, log: Develop? // the colour in place of the background; how log is developed, for the whole picture
        let raw: Bool? // has a table of the user's own: those for log want the colours as they are in the file
        let cover: Double? // how much of it is laid on where it applies
        // of `lights`, by kind of file ("plain", "log", "hlg"): see gradePlan() of grade.js
        let pro: [String: String]?, near: [String: [String]]?, amount: Double?, quiet: [Double]?, shown: [String: String]?
    }
    struct Window: Decodable { let shape: String; let x, y, w, h, turn, soft: Double; let out: Bool?; let path: Path?; let points: [[Double]]?; let also: [Window]?, op: String? } // `also`: those it is put together with; `op`: how one joins what stands before it
    struct Path: Decodable { let start, step: Double; let at: [Double]; let points: [[Double]] } // [x, y, size] of the window over time; `at`: where it was when this was found
    struct Develop: Decodable { let mode: String?; let ev, warm, green, bite: Double? }
    let side: Int
    let cubes: [String: Data] // of colours; those of `key` and "skin" are white where the colour is meant
    let spans: [Span]
    let lights: [Span]? // done to the light of the file, before all others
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

/// How the picture stands in a transition at x, 0 to 1 with the cut at 0.5. The numbers of this and all below are explained in transitions.js.
struct Pose: Equatable { var dx = 0.0, s = 1.0, r = 0.0, split = 0.0, gain = 1.0, x = 0.5, y = 0.5 }

private let tip = (x: 0.72, y: 0.27), press = 0.33, pace = 30.0

func pose(_ kind: String, _ x: Double) -> Pose {
    let late = x >= 0.5, p = max(0, min(1, late ? 2 - 2 * x : 2 * x))
    switch kind {
    case "glitch": return Pose(split: 0.042 * p)
    case "slide": return Pose(dx: late ? 0.95 * pow(p, 4) : -1.1 * pow(p, 5.2))
    case "flash":
        var m = Pose(dx: late ? 0.06 * pow(p, 6) : -0.04 * p * p, s: 1 + 0.12 * pow(p, 3), r: 12 * pow(p, 3))
        if late { m.split = 0.035 * pow(p, 5); m.gain = 1 + 0.9 * pow(p, 1.2) }
        return m
    case "click": return Pose(s: late ? 1 - 0.55 * pow(p, 6) : 1 + 1.5 * pow(p, 7), r: late ? 3 * pow(p, 4) : 0, x: tip.x, y: tip.y)
    default: return Pose()
    }
}
private func chance(_ a: Double, _ b: Double) -> Double { let v = sin(a * 127.1 + b * 311.7) * 43758.5453; return v - floor(v) }
/// Shift of every row, in parts of the width.
private func brush(_ x: Double, _ secs: Double, _ rows: Int) -> [Double] {
    var out = [Double](repeating: 0, count: rows)
    let n = floor(x * secs * pace), power = min(1, (1 - abs(2 * x - 1)) * 2.2), all = Double(rows)
    if power < 0.25 { return out }
    for b in 0..<4 where chance(n, Double(b)) >= 0.3 {
        let middle = chance(n, Double(b + 10)), half = 0.03 + 0.1 * chance(n, Double(b + 20))
        let from = max(0, Int(floor((middle - half) * all))), to = min(rows, Int(ceil((middle + half) * all)))
        for i in from..<max(from, to) { out[i] += (chance(Double(i), n + Double(b)) - 0.5) * 0.36 * power * (1 - pow((Double(i) / all - middle) / half, 2)) }
    }
    return out
}
private let handParts: [[Double]] = [[-0.21, 0, 0.42, 3, 0], [0.27, 1.75, 0.4, 1.2, 0], [0.72, 1.85, 0.4, 1.2, 0], [1.15, 2.05, 0.38, 1, 0], [-0.21, 2.3, 1.74, 1.7, 0], [-0.62, 1.75, 0.46, 1.75, -45]]

/// Paints the frames of one plan. Used from one queue at a time.
final class Painter {
    let plan: Plan
    var stills: [Int: CIImage] = [:] // photos, by shot
    var logged = false // whether there is a log recording among the files
    private let W: Double, H: Double, full: CGRect
    private var kept: (shot: Int, picture: CIImage, code: Code)?
    private var letters: (screen: Int, pictures: [String: CIImage]) = (-1, [:]) // only of the caption on show: all of them would fill the memory
    private var plain: CIImage?, people: Matte.Cut??, moment = (t: 0.0, shot: 0) // the picture on show before any adjustment; who is in it, once somebody asked
    private let matte: Matte
    /// Whether the person was cut out in a hurry.
    var rough: Bool { matte.rough }

    private let lock = NSLock()
    private var colors: Grade?
    /// Set from the page while the film plays, read where the frames are made.
    var grade: Grade? { get { lock.withLock { colors } } set { lock.withLock { colors = newValue } } }
    private var pinned: [[Double]]
    var keys: [[Double]] { get { lock.withLock { pinned } } set { lock.withLock { pinned = newValue } } }

    init(_ plan: Plan, live: Bool = false) {
        self.plan = plan
        colors = plan.grade
        pinned = plan.keys ?? []
        W = Double(plan.width); H = Double(plan.height)
        full = CGRect(x: 0, y: 0, width: plan.width, height: plan.height)
        matte = Matte(width: W, height: H, live: live)
    }

    /// The picture on show before any adjustment, log already developed where that is wanted.
    var untouched: CIImage? { lock.withLock { plain } }

    /// The whole frame at t. `picture`: what the file of shot i shows then.
    func frame(_ t: Double, shot i: Int, picture: CIImage?, code: Code = .plain) -> CIImage {
        if let picture { kept = (i, picture, code) }
        let now = stills[i] ?? picture ?? (kept?.shot == i ? kept?.picture : nil) // a file whose picture ends before its sound: the last one stays
        let zoom = zoom(t), black = CIImage(color: .black).cropped(to: full)
        var out = black
        if let now {
            // log stays as it was filmed until it is asked for; then the other files are left alone, unless no file says that it is log
            let wanted = developing(t), own = stills[i] != nil ? Code.plain : kept?.code ?? .plain, code = own == .hlg || stills[i] != nil ? own : wanted != nil ? (logged ? own : .log) : own == .log && !raw(t) ? .wide : .plain
            let file = filled(now, zoom), kind = code == .hlg ? "hlg" : stills[i] == nil && (own == .log || wanted != nil && !logged) ? "log" : "plain"
            func seen(_ image: CIImage) -> CIImage { // on the way to the screen
                let made = table(lights(t).first { $0.shown != nil }?.shown?[kind]).map { looked(image, $0, grade!.side) } ?? Log.developed(image, code, wanted ?? Log.Dials())
                let all = made.composited(over: black)
                return crossing(i, t).map { crossed(all, $0.0, $0.1, $0.2) } ?? all
            }
            out = seen(file)
            lock.withLock { plain = out }; people = nil; moment = (t, i)
            if lights(t).contains(where: { $0.shown == nil }) { out = seen(lit(file, t, kind, out)) }
        } else { lock.withLock { plain = out }; people = nil; moment = (t, i) }
        return captions(t, over: graded(t, out)) // captions keep their own colours
    }

    // shortcut: a table in a mask keeps the whole picture raw, not only the mask; convert per place if anybody grades log that way
    private func raw(_ t: Double) -> Bool { grade?.spans.contains { $0.raw == true && t >= $0.start && t < $0.end } ?? false }
    private func developing(_ t: Double) -> Log.Dials? {
        var on = false, d = Log.Dials()
        for s in grade?.spans ?? [] where t >= s.start && t < s.end { if let l = s.log, l.mode == "on" { on = true; d.ev += l.ev ?? 0; d.warm += l.warm ?? 0; d.green += l.green ?? 0; d.bite += l.bite ?? 0 } }
        d.bite = max(-1, min(1, d.bite))
        return on ? d : nil
    }

    private func lights(_ t: Double) -> [Grade.Span] { grade?.lights?.filter { t >= $0.start && t < $0.end } ?? [] }
    private func table(_ name: String?) -> Data? { name.flatMap { grade?.cubes[$0] } }

    /// The layers of engine.js, on the values of the file. `seen`: the picture as it is shown without them, where people and picked colours are looked for.
    private func lit(_ file: CIImage, _ t: Double, _ kind: String, _ seen: CIImage) -> CIImage {
        guard let side = grade?.side else { return file }
        var out = file
        for s in lights(t) where s.shown == nil {
            let before = out, (found, place) = region(s, t, seen)
            if !found { continue }
            if let q = s.quiet, q.count == 2 { out = quieted(out, q[0], q[1]) }
            if let data = table(s.pro?[kind]) { out = looked(out, data, side) }
            if let names = s.near?[kind], names.count == 3, let far = table(names[0]), let into = table(names[1]), let back = table(names[2]) {
                // light and shadow go by the neighbourhood, whose edges are kept: inside it every difference stays as it was
                let push = looked(mixed(out, even(out, W / 36), s.amount ?? 1), far, side), k = 8.0 / 18 // the stops of gradedNear()
                func scaled(_ image: CIImage, _ k: Double, _ plus: Double) -> CIImage {
                    image.applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: k, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: 0, y: k, z: 0, w: 0), "inputBVector": CIVector(x: 0, y: 0, z: k, w: 0), "inputBiasVector": CIVector(x: plus, y: plus, z: plus, w: 0)])
                }
                let sum = scaled(mixed(looked(out, into, side), scaled(push, k, 0), 0.5), 2, -k / 2) // the sum as twice the mean, which keeps the picture opaque
                out = looked(sum, back, side).cropped(to: full)
            }
            if let place { out = out.applyingFilter("CIBlendWithMask", parameters: [kCIInputBackgroundImageKey: before, kCIInputMaskImageKey: place]).cropped(to: full) }
        }
        return out
    }
    /// Blurred within edges only.
    private func even(_ image: CIImage, _ radius: Double) -> CIImage {
        let k = min(1, 4 / radius), small = image.transformed(by: CGAffineTransform(scaleX: k, y: k), highQualityDownsample: true)
        guard let f = CIFilter(name: "CIEdgePreserveUpsampleFilter") else { return soft(image, radius) }
        f.setValue(image, forKey: kCIInputImageKey); f.setValue(small.cropped(to: small.extent.insetBy(dx: 1, dy: 1).integral).clampedToExtent().applyingGaussianBlur(sigma: 2).cropped(to: small.extent), forKey: "inputSmallImage")
        f.setValue(3, forKey: "inputSpatialSigma"); f.setValue(0.12, forKey: "inputLumaSigma")
        return f.outputImage?.cropped(to: full) ?? soft(image, radius)
    }
    /// Less noise: of light with a filter that spares edges, of colour by taking it from the neighbourhood.
    private func quieted(_ image: CIImage, _ light: Double, _ colour: Double) -> CIImage {
        var out = image
        if light > 0 { out = out.clampedToExtent().applyingFilter("CINoiseReduction", parameters: ["inputNoiseLevel": 0.06 * light, "inputSharpness": 0.4]).cropped(to: full) }
        if colour > 0 { out = mixed(out, out.applyingFilter("CILuminosityBlendMode", parameters: [kCIInputBackgroundImageKey: even(out, W / 90)]).cropped(to: full), colour) }
        return out
    }
    /// Where a layer applies, white on black, nil for everywhere. Not found: the phone cannot tell the person, and nothing is better than the wrong half.
    private func region(_ s: Grade.Span, _ t: Double, _ picture: CIImage) -> (found: Bool, place: CIImage?) {
        var place: CIImage?
        func within(_ m: CIImage) { place = place.map { m.applyingFilter("CIMultiplyCompositing", parameters: [kCIInputBackgroundImageKey: $0]) } ?? m }
        if let part = s.part {
            guard let person = someone() else { return (false, nil) }
            within(part == "back" ? turned(person) : person)
        }
        if let w = s.window { within(together(w, t)) }
        if let data = table(s.key), let side = grade?.side { within(soft(looked(picture, data, side), W / 400)) }
        if let k = s.cover, let whole = place { place = mixed(CIImage(color: .black).cropped(to: full), whole, k) }
        return (true, place)
    }
    /// A window put together with others, one after the other.
    private func together(_ w: Grade.Window, _ t: Double) -> CIImage {
        func joined(_ a: CIImage, _ op: String, _ b: CIImage) -> CIImage {
            let (name, with) = op == "sub" ? ("CIMultiplyCompositing", turned(b)) : op == "and" ? ("CIMultiplyCompositing", b) : op == "xor" ? ("CIDifferenceBlendMode", b) : ("CIMaximumCompositing", b)
            return with.applyingFilter(name, parameters: [kCIInputBackgroundImageKey: a]).cropped(to: full)
        }
        let all = (w.also ?? []) + [w]
        return all.dropFirst().reduce(shape(all[0], t)) { joined($0, $1.op ?? "add", shape($1, t)) }
    }

    private func graded(_ t: Double, _ picture: CIImage) -> CIImage {
        guard let grade else { return picture }
        var out = picture
        for s in grade.spans where t >= s.start && t < s.end {
            if let c = s.ground, c.count == 3, let cut = cutout() {
                var person = out
                if let own = cut.person { // half-covered points have taken on the light of the background: there the model knows the person's own colour
                    let sure = cut.mask.applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: 20, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: 20, y: 0, z: 0, w: 0), "inputBVector": CIVector(x: 20, y: 0, z: 0, w: 0), "inputBiasVector": CIVector(x: -19, y: -19, z: -19, w: 0)]).applyingFilter("CIColorClamp")
                    person = out.applyingFilter("CIBlendWithMask", parameters: [kCIInputBackgroundImageKey: own, kCIInputMaskImageKey: sure])
                }
                out = person.applyingFilter("CIBlendWithMask", parameters: [kCIInputBackgroundImageKey: CIImage(color: CIColor(red: c[0], green: c[1], blue: c[2])).cropped(to: full), kCIInputMaskImageKey: cut.mask]).cropped(to: full)
            }
            let before = out
            let (found, place) = region(s, t, before)
            if !found { continue }

            if let k = s.skin, let table = grade.cubes["skin"] { out = smoothed(out, k, looked(before, table, grade.side)) }
            if let name = s.cube, let table = grade.cubes[name] {
                out = out.applyingFilter("CIColorCube", parameters: ["inputCubeDimension": grade.side, "inputCubeData": table])
            }
            if let k = s.blur { out = s.part == "back" ? alone(out, W * 0.04 * k) : soft(out, W * 0.04 * k) }
            if let k = s.clarity { out = out.clampedToExtent().applyingFilter("CIUnsharpMask", parameters: ["inputRadius": W / 40, "inputIntensity": k * 0.8]).cropped(to: full) }
            if let k = s.sharpen { out = out.clampedToExtent().applyingFilter("CISharpenLuminance", parameters: ["inputSharpness": k * 1.5, "inputRadius": W / 600]).cropped(to: full) }
            if let k = s.mist { out = screened(mixed(out, soft(out, W / 30), 0.4 * k), soft(bright(out, 0.45), W / 14), 0.45 * k) }
            if let k = s.halation { // light that went through the film and came back red
                let red = bright(out, 0.6).applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: 0.4, y: 0.5, z: 0.1, w: 0), "inputGVector": CIVector(x: 0.1, y: 0.14, z: 0.02, w: 0), "inputBVector": CIVector(x: 0.02, y: 0.03, z: 0.01, w: 0)])
                out = screened(out, soft(red, W / 45), 1.5 * k)
            }
            if let k = s.glow {
                let far = W * (0.008 + 0.09 * (s.glowSize ?? 0.4)), light = bright(out, s.glowFrom ?? 0.55)
                var halo = mixed(soft(light, far), soft(light, far * 0.3), 0.4)
                if let c = s.glowTint, c.count == 3 {
                    func from(_ v: Double) -> CIVector { CIVector(x: 0.35 * v, y: 0.5 * v, z: 0.15 * v, w: 0) }
                    halo = halo.applyingFilter("CIColorMatrix", parameters: ["inputRVector": from(c[0]), "inputGVector": from(c[1]), "inputBVector": from(c[2])])
                }
                out = screened(out, halo, 1.6 * k)
            }
            if let k = s.fringe { // the lens draws every colour a little larger
                func only(_ r: Double, _ g: Double, _ b: Double, _ size: Double) -> CIImage {
                    out.applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: r, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: 0, y: g, z: 0, w: 0), "inputBVector": CIVector(x: 0, y: 0, z: b, w: 0)])
                        .transformed(by: CGAffineTransform(translationX: W / 2, y: H / 2).scaledBy(x: size, y: size).translatedBy(x: -W / 2, y: -H / 2)).cropped(to: full)
                }
                out = [only(0, 1, 0, 1 + 0.007 * k), only(0, 0, 1, 1)].reduce(only(1, 0, 0, 1 + 0.014 * k)) { $1.applyingFilter("CIMaximumCompositing", parameters: [kCIInputBackgroundImageKey: $0]) }
            }
            if let k = s.vignette {
                let edge = CIFilter.radialGradient(), far = Float(hypot(W, H) / 2)
                edge.center = CGPoint(x: W / 2, y: H / 2); edge.radius0 = far * 0.45; edge.radius1 = far
                edge.color0 = CIColor(red: 0, green: 0, blue: 0, alpha: 0); edge.color1 = CIColor(red: 0, green: 0, blue: 0, alpha: CGFloat(k))
                out = edge.outputImage!.cropped(to: full).composited(over: out)
            }
            if let k = s.grain { // grey noise, new in every frame, laid softly over the picture
                let shift = (t * 30).rounded()
                let noise = CIFilter.randomGenerator().outputImage!.transformed(by: CGAffineTransform(scaleX: 1 + 3 * (s.grainSize ?? 0), y: 1 + 3 * (s.grainSize ?? 0)).translatedBy(x: (shift * 127).truncatingRemainder(dividingBy: 997), y: (shift * 71).truncatingRemainder(dividingBy: 991)))
                let grey = noise.applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: k * 0.5, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: k * 0.5, y: 0, z: 0, w: 0), "inputBVector": CIVector(x: k * 0.5, y: 0, z: 0, w: 0),
                    "inputAVector": CIVector(x: 0, y: 0, z: 0, w: 0), "inputBiasVector": CIVector(x: 0.5 - k * 0.25, y: 0.5 - k * 0.25, z: 0.5 - k * 0.25, w: 1)])
                out = grey.cropped(to: full).applyingFilter("CISoftLightBlendMode", parameters: [kCIInputBackgroundImageKey: out]).cropped(to: full)
            }
            if s.show == true { out = before }
            guard let place else { continue }
            let rest = s.show == true ? before.applyingFilter("CIColorControls", parameters: ["inputSaturation": 0, "inputBrightness": -0.35]) : before
            out = out.applyingFilter("CIBlendWithMask", parameters: [kCIInputBackgroundImageKey: rest, kCIInputMaskImageKey: place]).cropped(to: full)
        }
        return out
    }

    // MARK: what the colour effects are made of

    private func looked(_ image: CIImage, _ table: Data, _ side: Int) -> CIImage {
        image.applyingFilter("CIColorCube", parameters: ["inputCubeDimension": side, "inputCubeData": table])
    }
    /// Blurred. A wide blur is made of a small picture: it looks the same and takes a fraction of the time.
    private func soft(_ image: CIImage, _ radius: Double) -> CIImage {
        guard radius > 0.3 else { return image }
        let k = min(1, max(0.125, 6 / radius))
        let small = k == 1 ? image : image.transformed(by: CGAffineTransform(scaleX: k, y: k), highQualityDownsample: true)
        let edge = small.extent.insetBy(dx: k == 1 ? 0 : 1, dy: k == 1 ? 0 : 1).integral // the outermost points of a small picture are half see-through
        let out = small.cropped(to: edge).clampedToExtent().applyingGaussianBlur(sigma: radius * k)
        return (k == 1 ? out : out.transformed(by: CGAffineTransform(scaleX: 1 / k, y: 1 / k))).cropped(to: full)
    }
    /// Only the light above `from`, 0 to 1, black below.
    private func bright(_ image: CIImage, _ from: Double) -> CIImage {
        let k = 1 / max(0.05, 1 - from), low = CGFloat(-from * k)
        return image.applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: k, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: 0, y: k, z: 0, w: 0), "inputBVector": CIVector(x: 0, y: 0, z: k, w: 0), "inputBiasVector": CIVector(x: low, y: low, z: low, w: 0)]).applyingFilter("CIColorClamp")
    }
    private func mixed(_ a: CIImage, _ b: CIImage, _ k: Double) -> CIImage { faded(b, min(1, k)).composited(over: a) }
    private func screened(_ image: CIImage, _ light: CIImage, _ k: Double) -> CIImage {
        let lit = light.applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: k, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: 0, y: k, z: 0, w: 0), "inputBVector": CIVector(x: 0, y: 0, z: k, w: 0)]).applyingFilter("CIColorClamp")
        return lit.applyingFilter("CIScreenBlendMode", parameters: [kCIInputBackgroundImageKey: image]).cropped(to: full)
    }
    private func turned(_ mask: CIImage) -> CIImage { mask.applyingFilter("CIColorInvert").cropped(to: full) }
    /// The background blurred without the person, whose colours would run out into it.
    private func alone(_ image: CIImage, _ radius: Double) -> CIImage {
        guard let person = someone() else { return image }
        let hole = image.applyingFilter("CIBlendWithMask", parameters: [kCIInputBackgroundImageKey: CIImage(color: .clear).cropped(to: full), kCIInputMaskImageKey: turned(person)])
        let whole = soft(hole, radius).applyingFilter("CIColorMatrix", parameters: ["inputAVector": CIVector(x: 0, y: 0, z: 0, w: 0), "inputBiasVector": CIVector(x: 0, y: 0, z: 0, w: 1)]) // what is left there as an opaque picture
        return whole.cropped(to: full)
    }
    /// Skin without its small unevenness: only where it differs little from its surroundings, so that eyes, brows and hair stay.
    private func smoothed(_ image: CIImage, _ k: Double, _ skin: CIImage) -> CIImage {
        let even = soft(image, W / 110), gap = image.applyingFilter("CIDifferenceBlendMode", parameters: [kCIInputBackgroundImageKey: even])
        let calm = soft(gap.applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: -3, y: -6, z: -1, w: 0), "inputGVector": CIVector(x: -3, y: -6, z: -1, w: 0), "inputBVector": CIVector(x: -3, y: -6, z: -1, w: 0), "inputBiasVector": CIVector(x: 1.4, y: 1.4, z: 1.4, w: 0)]).applyingFilter("CIColorClamp"), W / 400)
        var place = calm.applyingFilter("CIMultiplyCompositing", parameters: [kCIInputBackgroundImageKey: soft(skin, W / 200)])
        if let person = someone() { place = place.applyingFilter("CIMultiplyCompositing", parameters: [kCIInputBackgroundImageKey: person]) }
        return mixed(image, even, 0.85 * k).applyingFilter("CIBlendWithMask", parameters: [kCIInputBackgroundImageKey: image, kCIInputMaskImageKey: place]).cropped(to: full)
    }
    /// The outline of a window drawn with the finger (lineArea() of color.js), white inside. Filled small and scaled up: its edge is soft anyway.
    private func drawn(_ points: [[Double]], at: (x: Double, y: Double, size: Double), soft: Double) -> CIImage {
        let black = CIImage(color: .black).cropped(to: full), small = 4.0, wide = Int(W / small), high = Int(H / small)
        guard points.count > 2, let sheet = CGContext(data: nil, width: wide, height: high, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return black }
        sheet.setFillColor(gray: 1, alpha: 1)
        sheet.addLines(between: points.map { CGPoint(x: (at.x + $0[0] * at.size) * Double(wide), y: (1 - at.y - $0[1] * at.size) * Double(high)) })
        sheet.closePath()
        sheet.fillPath(using: .evenOdd)
        guard let image = sheet.makeImage() else { return black }
        return CIImage(cgImage: image, options: [.colorSpace: NSNull()]).clampedToExtent().applyingGaussianBlur(sigma: max(0.7, soft * 0.12 * H / small))
            .transformed(by: CGAffineTransform(scaleX: W / Double(wide), y: H / Double(high))).cropped(to: full)
    }
    /// The window as a mask, where it is at t.
    private func shape(_ w: Grade.Window, _ t: Double) -> CIImage {
        var at = (x: w.x, y: w.y, size: 1.0)
        if let p = w.path, !p.points.isEmpty { // windowAt() of color.js
            let k = max(0, min(Double(p.points.count - 1), (t - p.start) / p.step)), i = Int(k), a = p.points[i], b = p.points[min(i + 1, p.points.count - 1)], far = k - Double(i)
            func between(_ n: Int) -> Double { a[n] + (b[n] - a[n]) * far }
            at = (between(0) + w.x - p.at[0], between(1) + w.y - p.at[1], between(2))
        }
        let out: CIImage, turn = w.turn * .pi / 180, x = at.x * W, y = H - at.y * H
        if w.shape == "line" {
            out = drawn(w.points ?? [], at: at, soft: w.soft)
        } else if w.shape == "round" {
            let f = CIFilter.radialGradient()
            f.center = .zero; f.radius0 = Float(1000 * (1 - w.soft * 0.98)); f.radius1 = 1010
            f.color0 = .white; f.color1 = .black
            out = f.outputImage!.transformed(by: CGAffineTransform(translationX: x, y: y).rotated(by: -turn).scaledBy(x: max(0.01, w.w * at.size) * W / 2000, y: max(0.01, w.h * at.size) * H / 2000))
        } else {
            let f = CIFilter.linearGradient(), far = max(0.005, w.soft) * H
            f.point0 = CGPoint(x: x, y: y); f.point1 = CGPoint(x: x - sin(turn) * far, y: y - cos(turn) * far)
            f.color0 = .white; f.color1 = .black
            out = f.outputImage!
        }
        return w.out == true ? turned(out.cropped(to: full)) : out.cropped(to: full)
    }

    private func zoom(_ t: Double) -> Double {
        var z = 1.0
        if let m = plan.moves.last(where: { t >= $0.start }) { z = m.from + (m.to - m.from) * (1 - pow(1 - pow(min(1, (t - m.start) / 0.7), 1.5), 4)) }
        return z * pinnedZoom(t)
    }
    /// ramp() of timeline.js.
    private func pinnedZoom(_ t: Double) -> Double {
        let points = keys
        guard let i = points.firstIndex(where: { $0[0] > t }) else { return points.last?[1] ?? 1 }
        if i == 0 { return points[0][1] }
        let a = points[i - 1], b = points[i]
        return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0])
    }

    private func crossing(_ i: Int, _ t: Double) -> (String, Double, Double)? {
        let s = plan.shots[i]
        if let e = s.enter, t < s.start + e.half { return (e.kind, 0.5 + (t - s.start) / e.half / 2, e.half * 2) }
        if i + 1 < plan.shots.count, let e = plan.shots[i + 1].enter, t > plan.shots[i + 1].start - e.half { return (e.kind, 0.5 - (plan.shots[i + 1].start - t) / e.half / 2, e.half * 2) }
        return nil
    }

    /// A picture that fills the frame.
    private func filled(_ image: CIImage, _ zoom: Double) -> CIImage {
        let w = image.extent.width, h = image.extent.height, k = max(W / w, H / h)
        let out = image.transformed(by: CGAffineTransform(a: k, b: 0, c: 0, d: k, tx: (W - w * k) / 2 - image.extent.minX * k, ty: (H - h * k) / 2 - image.extent.minY * k), highQualityDownsample: k < 0.75)
            .clampedToExtent().cropped(to: full)
        return zoom == 1 ? out : out.transformed(by: CGAffineTransform(translationX: W / 2, y: H / 2).scaledBy(x: zoom, y: zoom).translatedBy(x: -W / 2, y: -H / 2)).cropped(to: full)
    }

    /// The whole frame in a transition: drawPicture() of transitions.js. Heights count from the top there, and from the bottom in Core Image.
    private func crossed(_ base: CIImage, _ kind: String, _ x: Double, _ secs: Double) -> CIImage {
        let now = pose(kind, x), late = x >= 0.5, black = CIImage(color: .black).cropped(to: full)
        var out = base
        if kind != "glitch" {
            let wide = base.composited(over: base.transformed(by: CGAffineTransform(a: -1, b: 0, c: 0, d: 1, tx: 2 * W, ty: 0)))
            let beyond = kind == "slide" ? base.clampedToExtent() : tiled(wide.composited(over: wide.transformed(by: CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: 0, ty: 2 * H))))
            let N = 24, open = (kind == "click" ? 0.5 : 1) / pace / secs
            let poses = (0..<N).map { n in let u = x + (Double(n) / Double(N - 1) - 0.5) * open; return pose(kind, late ? max(0.5, u) : min(0.49999, u)) }
            for (n, m) in poses.enumerated() {
                let ox = m.x * W, oy = H - m.y * H
                let one = beyond.transformed(by: CGAffineTransform(translationX: ox + m.dx * W, y: oy).rotated(by: -m.r * .pi / 180).scaledBy(x: m.s, y: m.s).translatedBy(x: -ox, y: -oy)).cropped(to: full)
                out = n == 0 ? one : faded(one, 1 / Double(n + 1)).composited(over: out)
            }
        } else {
            let rows = min(Int(H), 320), shifts = brush(x, secs, rows)
            if shifts.contains(where: { $0 != 0 }) { // row by row in memory: a filter for it does not exist
                let wide = Int(W), high = Int(H), line = wide * 8
                var dots = [UInt8](repeating: 0, count: line * high)
                ink.render(base, toBitmap: &dots, rowBytes: line, bounds: full, format: .RGBAh, colorSpace: nil)
                dots.withUnsafeMutableBytes { all in
                    var row = [UInt8](repeating: 0, count: line)
                    for y in 0..<high {
                        let by = ((Int((shifts[y * rows / high] * W).rounded()) % wide) + wide) % wide * 8
                        if by == 0 { continue }
                        let here = UnsafeMutableRawBufferPointer(rebasing: all[(y * line)..<((y + 1) * line)])
                        row.withUnsafeMutableBytes { $0.copyMemory(from: UnsafeRawBufferPointer(here)) }
                        row.withUnsafeBytes { old in // what leaves on one side comes in on the other
                            UnsafeMutableRawBufferPointer(rebasing: here[by...]).copyMemory(from: UnsafeRawBufferPointer(rebasing: old[..<(line - by)]))
                            here.copyMemory(from: UnsafeRawBufferPointer(rebasing: old[(line - by)...]))
                        }
                    }
                }
                out = CIImage(bitmapData: Data(dots), bytesPerRow: line, size: CGSize(width: wide, height: high), format: .RGBAh, colorSpace: nil)
            }
        }
        if now.split > 0.0005 {
            let whole = out
            func only(_ r: Double, _ g: Double, _ b: Double, _ side: Double) -> CIImage {
                whole.applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: r, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: 0, y: g, z: 0, w: 0), "inputBVector": CIVector(x: 0, y: 0, z: b, w: 0)])
                    .transformed(by: CGAffineTransform(translationX: side * now.split * W, y: 0)).composited(over: black).cropped(to: full)
            }
            out = [only(0, 1, 0, 0), only(0, 0, 1, 1)].reduce(only(1, 0, 0, -1)) { $1.applyingFilter("CIMaximumCompositing", parameters: [kCIInputBackgroundImageKey: $0]) }
        }
        if now.gain > 1 {
            let g = now.gain
            out = out.applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: g, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: 0, y: g, z: 0, w: 0), "inputBVector": CIVector(x: 0, y: 0, z: g, w: 0)]).applyingFilter("CIColorClamp")
        }
        if kind == "click", let hand = hand(x) { out = hand.composited(over: out) }
        return out.cropped(to: full)
    }

    /// Repeats a picture without end.
    private func tiled(_ image: CIImage) -> CIImage {
        let f = CIFilter.affineTile()
        f.inputImage = image; f.transform = .identity
        return f.outputImage!
    }

    /// The hand that clicks, and the rays of the click.
    private func hand(_ x: Double) -> CIImage? {
        guard x >= 0.12, x <= 0.84, let g = CGContext(data: nil, width: Int(W), height: Int(H), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        let o = min(1, (x - 0.12) / 0.07, (0.84 - x) / 0.1), y = 0.06 * pow(max(0, 1 - (x - 0.12) / 0.16), 2), s = 1 - 0.14 * max(0, 1 - abs(x - press) / 0.07), rays = (x - press) / 0.12
        g.translateBy(x: 0, y: H); g.scaleBy(x: 1, y: -1) // from the top, as on the page
        g.translateBy(x: tip.x * W, y: (tip.y + y) * H); g.scaleBy(x: W / 10, y: W / 10)
        if rays > 0, rays < 1 {
            g.setStrokeColor(red: 1, green: 1, blue: 1, alpha: 1); g.setLineWidth(0.12); g.setLineCap(.round)
            for i in 0..<7 {
                let a = Double.pi * (0.75 + Double(i) / 5), from = 0.45 + 0.75 * rays, to = from + 0.6 * sin(.pi * rays)
                g.move(to: CGPoint(x: cos(a) * from, y: sin(a) * from)); g.addLine(to: CGPoint(x: cos(a) * to, y: sin(a) * to)); g.strokePath()
            }
        }
        g.rotate(by: -.pi / 10); g.scaleBy(x: s, y: s)
        for (grey, more) in [(0.07, 0.04), (1.0, 0.0)] {
            g.setFillColor(red: grey, green: grey, blue: grey, alpha: 1)
            for p in handParts {
                let w = p[2] + 2 * more, h = p[3] + 2 * more, round = 0.19 + more
                g.saveGState()
                g.translateBy(x: p[0] + p[2] / 2, y: p[1] + p[3] / 2); g.rotate(by: p[4] * .pi / 180)
                g.addPath(CGPath(roundedRect: CGRect(x: -w / 2, y: -h / 2, width: w, height: h), cornerWidth: min(round, w / 2), cornerHeight: min(round, w / 2), transform: nil)); g.fillPath()
                g.restoreGState()
            }
        }
        return g.makeImage().map { faded(CIImage(cgImage: $0, options: [.colorSpace: NSNull()]), o) }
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
        if s.behind == true, let person = someone() {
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

    /// The colour of the picture at a place, in parts of the frame, before any adjustment.
    func taste(_ x: Double, _ y: Double) -> [Double]? {
        guard let image = lock.withLock({ plain }) else { return nil }
        let r = W / 100, spot = CGRect(x: x * W - r, y: H - y * H - r, width: 2 * r, height: 2 * r).intersection(full)
        guard !spot.isEmpty else { return nil }
        let one = image.applyingFilter("CIAreaAverage", parameters: [kCIInputExtentKey: CIVector(cgRect: spot)])
        var dot = [UInt8](repeating: 0, count: 4)
        ink.render(one, toBitmap: &dot, rowBytes: 4, bounds: CGRect(x: 0, y: 0, width: 1, height: 1), format: .RGBA8, colorSpace: nil)
        return dot.prefix(3).map { Double($0) / 255 }
    }

    /// Where the speaker is. Nil when the phone cannot tell. Looked for once a frame, before the colours are changed.
    private func cutout() -> Matte.Cut? {
        if let people { return people }
        let found = lock.withLock { plain }.flatMap { matte.cut($0, at: moment.t, shot: moment.shot) }
        people = .some(found)
        return found
    }
    private func someone() -> CIImage? { cutout()?.mask }
}
