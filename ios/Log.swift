// Log and HDR recordings made into ordinary colours. They hold up to twelve times the light of a white sheet of paper; what iOS or an 8-bit
// table makes of them breaks into steps, so this is worked out from the light itself, in floating point, and bends softly towards white.
import CoreImage
import Foundation

enum Code { case plain, log, hlg, wide } // wide: log shown as it was filmed, only its BT.2020 colours made into those of a screen, as CapCut does

enum Log {
    /// The dials of the page, -1 to 1: they act on the light, before anything can burn out.
    struct Dials: Hashable { var ev = 0.0, warm = 0.0, green = 0.0, bite = 0.0 }
    private struct Key: Hashable { let code: Code; let dials: Dials }
    private static let lock = NSLock()
    private static var made: [(key: Key, table: Data)] = []
    static let side = 64

    static func developed(_ image: CIImage, _ code: Code, _ dials: Dials) -> CIImage {
        if code == .plain { return image }
        let key = Key(code: code, dials: dials)
        let table = lock.withLock { () -> Data in
            if let known = made.first(where: { $0.key == key }) { return known.table }
            let new = Log.table(code, dials)
            made = Array((made + [(key, new)]).suffix(6))
            return new
        }
        return image.applyingFilter("CIColorCube", parameters: ["inputCubeDimension": side, "inputCubeData": table])
    }

    /// The light behind a stored value, 0.18 for a grey card, about 1 for white paper.
    static func light(_ v: Double, _ code: Code) -> Double {
        switch code {
        case .plain: return v
        case .wide: return pow(max(0, v), 2.2)
        case .log: // Apple Log Profile White Paper
            let r0 = -0.05641088, rt = 0.01, c = 47.28711236, beta = 0.00964052, gamma = 0.08550479, delta = 0.69336945
            return v >= c * (rt - r0) * (rt - r0) ? pow(2, (v - delta) / gamma) - beta : (max(0, v) / c).squareRoot() + r0
        case .hlg: // ITU-R BT.2100; its white stands at 0.75
            return 3.4 * (v <= 0.5 ? v * v / 3 : (exp((v - 0.55991073) / 0.17883277) + 0.28466892) / 12)
        }
    }

    static func table(_ code: Code, _ d: Dials) -> Data {
        // the curve of a film: straight around the grey card, bending towards black and white, which only the brightest light reaches
        let n = 1.2 + 0.35 * d.bite, grey = 0.18, shown = 0.118, peak = pow(light(1, code), n), g = pow(grey, n), s = g * (1 - shown) / (shown - g / peak), a = (peak + s) / peak
        let steps = 4096, low = -16.0, high = 8.0
        let curve = (0...steps).map { i -> Float in
            let x = pow(pow(2, low + (high - low) * Double(i) / Double(steps)), n)
            return Float(pow(min(1, a * x / (x + s)), 1 / 2.4))
        }
        func tone(_ x: Double) -> Float {
            guard x > 0 else { return 0 }
            if code == .wide { return Float(pow(min(1, x), 1 / 2.2)) }
            let p = (log2(x) - low) / (high - low) * Double(steps)
            guard p > 0 else { return curve[0] * Float(max(0, 1 + p / 100)) }
            let i = min(steps - 1, Int(p)), k = Float(min(1, p - Double(i)))
            return curve[i] + (curve[i + 1] - curve[i]) * k
        }
        var gain = [pow(2, 0.5 * d.warm + 0.15 * d.green), pow(2, -0.3 * d.green), pow(2, -0.5 * d.warm + 0.15 * d.green)]
        let bright = pow(2, 3 * d.ev) / (0.2627 * gain[0] + 0.678 * gain[1] + 0.0593 * gain[2])
        gain = gain.map { $0 * bright }
        let lit = gain.map { k in (0..<side).map { light(Double($0) / Double(side - 1), code) * k } }
        /// A colour no screen of this kind can show is drawn in softly instead of being cut off.
        func held(_ c: Double, _ most: Double) -> Double { let far = (most - c) / most, t = 0.75; return far <= t ? c : most * (1 - t - (1 - t) * (1 - exp(-(far - t) / (1 - t)))) }
        var out = [Float](repeating: 1, count: side * side * side * 4), at = 0
        for z in 0..<side { for y in 0..<side { for x in 0..<side {
            let r = lit[0][x], g = lit[1][y], b = lit[2][z] // BT.2020 to BT.709
            let R = 1.6605 * r - 0.5876 * g - 0.0728 * b, G = -0.1246 * r + 1.1329 * g - 0.0083 * b, B = -0.0182 * r - 0.1006 * g + 1.1187 * b, most = max(R, G, B)
            if most > 0 { out[at] = tone(held(R, most)); out[at + 1] = tone(held(G, most)); out[at + 2] = tone(held(B, most)) } else { out[at] = 0; out[at + 1] = 0; out[at + 2] = 0 }
            at += 4
        } } }
        return out.withUnsafeBytes { Data($0) }
    }
}
