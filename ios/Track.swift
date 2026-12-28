// Follows a face, or whatever lies in the window, through the film.
import AVFoundation
import CoreImage
import Vision

enum Track {
    struct Path: Encodable { let start, step: Double; let points: [[Double]]; let face: Bool } // [x, y, size] of the window, in parts of the frame from the top left
    private struct Spot { var x, y, size: Double }
    private static let step = 1.0 / 15

    /// `film` is small and without colours. `box`: the window at t. Looks from t to `to` and back to `from`.
    static func follow(_ film: Film, at t: Double, from: Double, to: Double, box: CGRect, _ told: @escaping (Double) -> Void) async throws -> Path {
        film.looks.frameDuration = CMTime(value: 1, timescale: 15)
        let first = Int((from / step).rounded()), last = max(first, Int((to / step).rounded(.down))), here = min(last, max(first, Int((t / step).rounded())))
        guard let begin = try frames(film, here, here).first else { throw Trouble("Không đọc được hình ở chỗ này.") }
        let found = faces(begin.1).filter { box.insetBy(dx: -box.width * 0.1, dy: -box.height * 0.1).contains(CGPoint(x: $0.midX, y: $0.midY)) }.max { $0.width * $0.height < $1.width * $1.height }
        let start = found ?? box.intersection(CGRect(x: 0, y: 0, width: 1, height: 1))
        guard start.width > 0.01, start.height > 0.01 else { throw Trouble("Vùng đang nằm ngoài hình.") }
        var spots: [Int: Spot] = [here: spot(start)], done = 0
        func count() throws { try Task.checkCancellation(); done += 1; if done % 8 == 0 { told(Double(done) / Double(max(1, last - first))) } }
        func eye() -> (CVPixelBuffer) -> Spot? { found.map { faceEye($0) } ?? thingEye(start) }

        var look = eye(), k = here + 1
        while k <= last { // some seconds at a time: all frames would fill the memory
            for (n, picture) in try frames(film, k, min(last, k + 29)) { spots[n] = look(picture); try count() }
            k += 30
        }
        look = eye(); k = here - 1
        while k >= first {
            for (n, picture) in try frames(film, max(first, k - 29), k).reversed() { spots[n] = look(picture); try count() }
            k -= 30
        }
        let line = smooth((first...last).map { spots[$0] }), home = spot(start), mid = CGPoint(x: box.midX, y: box.midY)
        return Path(start: Double(first) * step, step: step, points: line.map { s in
            let k = s.size / home.size
            return [s.x + (mid.x - home.x) * k, s.y + (mid.y - home.y) * k, k].map { ($0 * 10000).rounded() / 10000 }
        }, face: found != nil)
    }

    private static func spot(_ r: CGRect) -> Spot { Spot(x: r.midX, y: r.midY, size: (r.width * r.height).squareRoot()) }
    private static func turned(_ r: CGRect) -> CGRect { CGRect(x: r.minX, y: 1 - r.maxY, width: r.width, height: r.height) } // Vision counts from the bottom
    private static func faces(_ picture: CVPixelBuffer) -> [CGRect] {
        let ask = VNDetectFaceRectanglesRequest()
        try? VNImageRequestHandler(cvPixelBuffer: picture).perform([ask])
        return (ask.results ?? []).map { turned($0.boundingBox) }
    }
    /// The face nearest to where it was; one that is far off is somebody else, unless they are the only one, as after a cut.
    private static func faceEye(_ start: CGRect) -> (CVPixelBuffer) -> Spot? {
        var was = spot(start)
        return { picture in
            let all = faces(picture).map(spot), far = { (s: Spot) in hypot(s.x - was.x, s.y - was.y) }
            guard let next = all.min(by: { far($0) < far($1) }), all.count == 1 || far(next) < was.size * 1.5 else { return nil }
            was = next
            return next
        }
    }
    private static func thingEye(_ start: CGRect) -> (CVPixelBuffer) -> Spot? {
        var was = VNDetectedObjectObservation(boundingBox: turned(start)), size = (start.width, start.height)
        let handler = VNSequenceRequestHandler()
        return { picture in
            let ask = VNTrackObjectRequest(detectedObjectObservation: was)
            ask.trackingLevel = .accurate
            guard (try? handler.perform([ask], on: picture)) != nil, let next = ask.results?.first as? VNDetectedObjectObservation, next.confidence > 0.3 else { return nil }
            was = next; size = (next.boundingBox.width, next.boundingBox.height)
            let box = turned(next.boundingBox)
            return Spot(x: box.midX, y: box.midY, size: (size.0 * size.1).squareRoot())
        }
    }
    /// Fills where it was out of sight and takes the shaking out, but not a jump, as at a cut.
    private static func smooth(_ list: [Spot?]) -> [Spot] {
        let seen = list.indices.filter { list[$0] != nil }
        let whole = list.indices.map { i -> Spot in
            if let s = list[i] { return s }
            guard let b = seen.first(where: { $0 > i }) else { return list[seen.last!]! }
            guard let a = seen.last(where: { $0 < i }) else { return list[b]! }
            let p = list[a]!, q = list[b]!, k = Double(i - a) / Double(b - a)
            return Spot(x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, size: p.size + (q.size - p.size) * k)
        }
        return whole.indices.map { i in
            var x = 0.0, y = 0.0, size = 0.0, all = 0.0
            for way in [-1, 1] { var j = way < 0 ? i : i + 1; while whole.indices.contains(j), abs(j - i) <= 4 {
                if j != i, hypot(whole[j].x - whole[j - way].x, whole[j].y - whole[j - way].y) > 0.15 { break }
                let w = exp(-Double((j - i) * (j - i)) / 6)
                x += whole[j].x * w; y += whole[j].y * w; size += whole[j].size * w; all += w; j += way
            } }
            return Spot(x: x / all, y: y / all, size: size / all)
        }
    }

    private static func frames(_ film: Film, _ a: Int, _ b: Int) throws -> [(Int, CVPixelBuffer)] {
        let reader = try AVAssetReader(asset: film.scene), out = AVAssetReaderVideoCompositionOutput(videoTracks: film.scene.tracks(withMediaType: .video), videoSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
        out.videoComposition = film.looks; out.alwaysCopiesSampleData = false
        reader.timeRange = CMTimeRange(start: CMTime(value: CMTimeValue(a), timescale: 15), duration: CMTime(value: CMTimeValue(b - a + 1), timescale: 15))
        reader.add(out)
        guard reader.startReading() else { throw reader.error ?? Trouble("Không đọc được hình.") }
        var list: [(Int, CVPixelBuffer)] = []
        while let sample = out.copyNextSampleBuffer() { if let image = sample.imageBuffer { let n = Int((sample.presentationTimeStamp.seconds * 15).rounded()); if n >= a, n <= b { list.append((n, image)) } } }
        return list
    }
}
