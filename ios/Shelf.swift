// The files of the app. The page names them by paths like "videos/ab12.mov" or "tmp/x.wav"; nothing outside these folders can be reached.
import CryptoKit
import Foundation
import UniformTypeIdentifiers

struct Held: Codable { var path: String; let name: String, type: String; let size: Int; var note: String? }

enum Shelf {
    private static let documents = URL.documentsDirectory, list = URL.documentsDirectory.appending(path: "videos/list.json")

    static func open() {
        for folder in ["videos", "projects"] { try? FileManager.default.createDirectory(at: documents.appending(path: folder), withIntermediateDirectories: true) }
        var videos = documents.appending(path: "videos"), rule = URLResourceValues()
        rule.isExcludedFromBackup = true
        try? videos.setResourceValues(rule)
        for old in (try? FileManager.default.contentsOfDirectory(at: .temporaryDirectory, includingPropertiesForKeys: nil)) ?? [] { try? FileManager.default.removeItem(at: old) } // left by the last time
    }

    static func place(_ path: String) throws -> URL {
        let parts = path.split(separator: "/", omittingEmptySubsequences: false)
        guard parts.count == 2, ["tmp", "videos"].contains(parts[0]), !parts[1].isEmpty, !parts[1].hasPrefix(".") else { throw Trouble("Sai đường dẫn file.") }
        return parts[0] == "tmp" ? .temporaryDirectory.appending(path: String(parts[1])) : documents.appending(path: path)
    }
    static func fresh(_ ending: String) -> String { "tmp/\(UUID().uuidString)" + (ending.isEmpty ? "" : ".\(ending)") }
    static func held(_ path: String, name: String, type: String) throws -> Held {
        Held(path: path, name: name, type: type, size: try place(path).resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0)
    }
    /// iOS tells by it how to read a file: from the type where the name has none.
    static func ending(_ name: String, type: String = "") -> String {
        let e = (name as NSString).pathExtension.lowercased()
        if !e.isEmpty, UTType(filenameExtension: e)?.isDynamic == false { return e }
        return UTType(mimeType: type)?.preferredFilenameExtension ?? ""
    }
    private static func code(_ key: String) -> String { SHA256.hash(data: Data(key.utf8)).map { String(format: "%02x", $0) }.joined() }

    // MARK: videos, pictures and sounds of the projects, under the names the page gives them

    static func all() throws -> [String: Held] { // a list that cannot be read must not be taken for an empty one: the next save would drop everything
        FileManager.default.fileExists(atPath: list.path) ? try JSONDecoder().decode([String: Held].self, from: Data(contentsOf: list)) : [:]
    }
    static func keep(_ key: String, _ path: String, name: String, type: String) throws -> Held {
        let ending = ending(path), new = "videos/" + code(key) + (ending.isEmpty ? "" : ".\(ending)"), from = try place(path), to = try place(new)
        var known = try all()
        if from != to {
            let half = to.appendingPathExtension("new")
            try? FileManager.default.removeItem(at: half)
            try FileManager.default.copyItem(at: from, to: half) // takes no room: the phone stores it once
            if FileManager.default.fileExists(atPath: to.path) { _ = try FileManager.default.replaceItemAt(to, withItemAt: half) } else { try FileManager.default.moveItem(at: half, to: to) }
        }
        if let old = known[key], old.path != new { try? FileManager.default.removeItem(at: place(old.path)) }
        known[key] = try held(new, name: name, type: type)
        try JSONEncoder().encode(known).write(to: list, options: .atomic)
        return known[key]!
    }
    static func drop(_ key: String) throws {
        var known = try all()
        guard let old = known.removeValue(forKey: key) else { return }
        try JSONEncoder().encode(known).write(to: list, options: .atomic)
        try? FileManager.default.removeItem(at: place(old.path))
    }

    // MARK: projects, each a text

    private static func project(_ id: String) -> URL { documents.appending(path: "projects/\(code(id)).json") }
    static func write(_ id: String, _ text: String) throws { try Data(text.utf8).write(to: project(id), options: .atomic) }
    static func read(_ id: String) throws -> String? { FileManager.default.fileExists(atPath: project(id).path) ? try String(contentsOf: project(id), encoding: .utf8) : nil }
    static func erase(_ id: String) throws { if FileManager.default.fileExists(atPath: project(id).path) { try FileManager.default.removeItem(at: project(id)) } }
    static func projects() throws -> [String] {
        try FileManager.default.contentsOfDirectory(at: documents.appending(path: "projects"), includingPropertiesForKeys: nil).filter { $0.pathExtension == "json" }.compactMap { try? String(contentsOf: $0, encoding: .utf8) }
    }
}
