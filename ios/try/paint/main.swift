// Paints a photo with every plan of plans.mjs on the Mac itself, where people are found too (a simulated iPhone finds none): paint <plans.json> <photo> <sheet.png> <face.png>
import CoreImage
import Foundation

struct Job: Decodable { let name: String, plan: Plan }
let args = CommandLine.arguments, jobs = try JSONDecoder().decode([Job].self, from: Data(contentsOf: URL(fileURLWithPath: args[1])))
let photo = CIImage(contentsOf: URL(fileURLWithPath: args[2]), options: [.colorSpace: NSNull()])!
var sheet = CIImage(color: .black).cropped(to: CGRect(x: 0, y: 0, width: 1440, height: 2560)), faces = CIImage(color: .black).cropped(to: CGRect(x: 0, y: 0, width: 1400, height: 800))
func keep(_ image: CIImage, _ path: String) throws { try CIContext().writePNGRepresentation(of: image, to: URL(fileURLWithPath: path), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!) }
for (n, job) in jobs.enumerated() {
    let painter = Painter(job.plan)
    painter.stills[0] = photo
    var made: CGImage?, began = Date()
    for k in 0..<4 { if k == 1 { began = Date() }; made = ink.createCGImage(painter.frame(1 + Double(k) / 30, shot: 0, picture: nil), from: CGRect(x: 0, y: 0, width: 1080, height: 1920)) }
    print(n, job.name, String(format: "%.0f ms a frame", Date().timeIntervalSince(began) / 3 * 1000), "taste", painter.taste(0.5, 0.65) ?? [])
    let image = CIImage(cgImage: made!, options: [.colorSpace: NSNull()])
    sheet = image.transformed(by: CGAffineTransform(a: 1 / 3, b: 0, c: 0, d: 1 / 3, tx: Double(n % 4) * 360, ty: Double(3 - n / 4) * 640)).composited(over: sheet)
    if job.name == "goc" || job.name == "da" { faces = image.cropped(to: CGRect(x: 200, y: 1120, width: 700, height: 800)).transformed(by: CGAffineTransform(translationX: job.name == "da" ? 500 : -200, y: -1120)).composited(over: faces) }
}
try keep(sheet, args[3]); try keep(faces, args[4])
