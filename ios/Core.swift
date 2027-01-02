// What the page can ask of the phone, by name. Questions and answers are JSON.
import AVFoundation
import Photos
import PhotosUI
import UIKit
import UniformTypeIdentifiers
import WebKit

@MainActor final class Core: NSObject, WKScriptMessageHandlerWithReply, PHPickerViewControllerDelegate, UIDocumentPickerDelegate {
    struct Ask: Decodable { let path, key, name, type, text, data, kind: String?; let t, x, y, w, h, step, from, to: Double?; let most, count: Int?; let play: Bool?; let plan: Plan?; let screen: Screen?; let grade: Grade?; let keys: [[Double]]?; let paths: [String]? }
    struct Box: Encodable { let path: String }
    struct Spot: Encodable { let t: Double }
    struct Wits: Encodable { let ear: Bool; let mind: String? }
    struct Words: Encodable { let words: [Ear.Word] }

    let stage = Stage()
    unowned let page: Page
    private var picked: CheckedContinuation<PHPickerResult?, Never>?
    private var opened: CheckedContinuation<[URL], Never>?
    private var screens: [Screen] = [], job: Task<Void, Error>?, search: Task<[Double], Error>?, chase: Task<Track.Path, Error>?, fetch: Fetch?

    init(_ page: Page) {
        self.page = page
        super.init()
        stage.tell = { [weak self] name, t in self?.tell(name, t) }
    }
    func tell(_ name: String, _ value: Double) { page.web.evaluateJavaScript("fromCore('\(name)', \(value))") }

    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any], let what = body["what"] as? String, let json = body["json"] as? String else { return replyHandler(nil, "Sai lời gọi.") }
        Task {
            do { replyHandler(try await answer(what, JSONDecoder().decode(Ask.self, from: Data(json.utf8))), nil) } catch {
                #if PROBE
                note("\(what) failed: \(error)")
                #endif
                replyHandler(nil, error.localizedDescription)
            }
        }
    }
    private func json(_ value: some Encodable) throws -> String { String(decoding: try JSONEncoder().encode(value), as: UTF8.self) }
    private func need<T>(_ value: T?) throws -> T { guard let value else { throw Trouble("Lời gọi thiếu dữ liệu.") }; return value }

    private func answer(_ what: String, _ a: Ask) async throws -> String {
        func file() throws -> URL { try Shelf.place(need(a.path)) }
        switch what {
        // files
        case "pick": return try await a.kind == "sound" ? sounds() : a.kind == "file" ? browse() : pick(video: a.kind == "video")
        case "append": // a file of the page, piece by piece
            let path = a.path ?? Shelf.fresh(Shelf.ending(a.name ?? "", type: a.type ?? "")), url = try Shelf.place(path)
            guard path.hasPrefix("tmp/"), let data = Data(base64Encoded: try need(a.data)) else { throw Trouble("Không nhận được file.") }
            if a.path == nil { FileManager.default.createFile(atPath: url.path, contents: nil) }
            let handle = try FileHandle(forWritingTo: url)
            defer { try? handle.close() }
            try handle.seekToEnd(); try handle.write(contentsOf: data)
            return try json(Box(path: path))
        case "keep": return try json(Shelf.keep(need(a.key), need(a.path), name: a.name ?? "", type: a.type ?? ""))
        case "files": return try json(Shelf.all())
        case "drop": try Shelf.drop(need(a.key))
        case "write": try Shelf.write(need(a.key), need(a.text))
        case "read": return try json(Shelf.read(need(a.key)))
        case "erase": try Shelf.erase(need(a.key))
        case "projects": return try json(Shelf.projects())
        // about a file
        case "probe": return try json(await Study.probe(file()))
        case "listen":
            let path = Shelf.fresh("f32"), source = try await Source.of(file()), to = try Shelf.place(path)
            try await Task.detached { [weak self] in try await Study.listen(source, to: to) { p in Task { @MainActor in self?.tell("listening", p) } } }.value
            return try json(Box(path: path))
        case "thumbs":
            let source = try await Source.of(file()), most = a.most ?? 40
            return try json(await Task.detached { await Study.thumbs(source, most: most) }.value)
        case "heads":
            let source = try await Source.of(file()), step = try need(a.step), count = try need(a.count), box = a.w.flatMap { w in a.h.map { CGSize(width: w, height: $0) } }
            search?.cancel()
            let task = Task.detached { [weak self] in try await Study.heads(source, step: step, count: count, box: box) { p in Task { @MainActor in self?.tell("looking", p) } } }
            search = task
            return try json(await task.value)
        // hearing and thinking in the phone
        case "wits": return try json(Wits(ear: Ear.here, mind: Mind.trouble))
        case "fetch":
            UIApplication.shared.isIdleTimerDisabled = true
            defer { UIApplication.shared.isIdleTimerDisabled = false; fetch = nil }
            let f = Fetch { [weak self] p in self?.tell("fetching", p) }
            fetch = f
            try await f.run()
        case "unfetch": fetch?.stop()
        case "words":
            guard let data = Data(base64Encoded: try need(a.data)) else { throw Trouble("Không nhận được âm thanh.") }
            UIApplication.shared.isIdleTimerDisabled = true // iOS takes the graphics chip away when the screen goes dark
            defer { UIApplication.shared.isIdleTimerDisabled = false }
            let samples = data.withUnsafeBytes { raw in (0..<raw.count / 4).map { raw.loadUnaligned(fromByteOffset: $0 * 4, as: Float.self) } }
            return try json(Words(words: await Ear.shared.words(samples, lang: a.kind ?? "auto")))
        case "rest": await Ear.shared.rest()
        case "think": return try json(await Mind.answer(need(a.data), need(a.text)))
        // preview
        case "place": stage.frame = CGRect(x: a.x ?? 0, y: a.y ?? 0, width: a.w ?? 0, height: a.h ?? 0)
        case "load": return try json(await stage.load(need(a.plan), at: a.t ?? 0, play: a.play ?? false))
        case "grade": stage.grade(try need(a.grade))
        case "zooms": stage.zooms(a.keys ?? [])
        case "haptic":
            switch a.kind {
            case "select": UISelectionFeedbackGenerator().selectionChanged()
            case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "error": UINotificationFeedbackGenerator().notificationOccurred(.error)
            default: UIImpactFeedbackGenerator(style: a.kind == "heavy" ? .medium : .light).impactOccurred()
            }
        case "play": await stage.play(from: a.t ?? 0)
        case "pause": return try json(Spot(t: stage.pause()))
        case "seek": stage.seek(to: a.t ?? 0)
        case "clear": stage.clear()
        case "taste": return try json(stage.taste(a.x ?? 0, a.y ?? 0))
        case "follow":
            var plan = try need(a.plan)
            let k = 640 / Double(max(plan.width, plan.height)), w = a.w ?? 0.5, h = a.h ?? 0.5
            plan.width = Int(Double(plan.width) * k / 2) * 2; plan.height = Int(Double(plan.height) * k / 2) * 2; plan.grade = nil; plan.screens = nil
            let film = try await Film(plan, live: false, place: Shelf.place), t = a.t ?? 0, from = a.from ?? 0, to = min(a.to ?? plan.length, plan.length - 0.05), box = CGRect(x: (a.x ?? 0.5) - w / 2, y: (a.y ?? 0.5) - h / 2, width: w, height: h)
            chase?.cancel()
            let task = Task.detached { [weak self] in try await Track.follow(film, at: t, from: from, to: to, box: box) { p in Task { @MainActor in self?.tell("following", p) } } }
            chase = task
            return try json(await task.value)
        case "grab":
            if let t = a.t, !stage.settled(at: t) { return "null" } // asked for one moment, and that is not to be seen yet
            return try json(stage.grab(width: a.w ?? 264, plain: a.kind == "plain", exact: a.step == 1))
        // the finished video
        case "begin": screens = []
        case "screen": screens.append(try need(a.screen))
        case "export": return try await export(need(a.plan), name: a.name ?? "video")
        case "stop": job?.cancel(); search?.cancel(); chase?.cancel()
        case "save": try await save(file())
        case "copy":
            if let text = a.text { UIPasteboard.general.string = text } else {
                let pictures = try need(a.paths).map { [UTType.jpeg.identifier: try Data(contentsOf: Shelf.place($0))] }
                guard !pictures.isEmpty else { throw Trouble("Chưa có ảnh để chép.") }
                UIPasteboard.general.setItems(pictures)
            }
            #if PROBE
            note("clipboard: \(UIPasteboard.general.string?.count ?? 0) letters, \(UIPasteboard.general.images?.count ?? 0) pictures")
            #endif
        case "share":
            var url = try file()
            if let name = a.name { // a file of the page has no name of its own yet
                let own = try Shelf.place("tmp/" + name.replacingOccurrences(of: "/", with: "-"))
                if own != url { try? FileManager.default.removeItem(at: own); try FileManager.default.copyItem(at: url, to: own); url = own }
            }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = page.view
            page.present(sheet, animated: true)
        #if PROBE
        case "note": note(a.text ?? "")
        #endif
        default: throw Trouble("App chưa có chức năng \(what).")
        }
        return "null"
    }

    private func export(_ told: Plan, name: String) async throws -> String {
        var plan = told
        plan.screens = screens; screens = []
        _ = stage.pause()
        UIApplication.shared.isIdleTimerDisabled = true // iOS stops the video chips when the screen goes dark
        defer { UIApplication.shared.isIdleTimerDisabled = false; job = nil }
        let film = try await Film(plan, live: false, place: Shelf.place)
        let safe = String(name.map { "/:\\".contains($0) ? "-" : $0 }.prefix(80)).trimmingCharacters(in: CharacterSet(charactersIn: ". ")), path = "tmp/\(safe.isEmpty ? "video" : safe) \(UUID().uuidString.prefix(4)).mp4"
        let url = try Shelf.place(path), task = Task { [weak self] in try await film.export(to: url) { p in Task { @MainActor in self?.tell("exporting", p) } } }
        job = task
        do { try await task.value } catch is CancellationError { return "null" }
        var done = try Shelf.held(path, name: safe + ".mp4", type: "video/mp4")
        done.note = try? await Film.facts(url)
        return try json(done)
    }

    private func save(_ url: URL) async throws {
        let still = UTType(filenameExtension: url.pathExtension)?.conforms(to: .image) ?? false
        #if PROBE
        let to = URL.documentsDirectory.appending(path: still ? "out.jpg" : "out.mp4")
        try? FileManager.default.removeItem(at: to)
        try FileManager.default.copyItem(at: url, to: to); return
        #else
        guard await PHPhotoLibrary.requestAuthorization(for: .addOnly) == .authorized else { throw Trouble("App chưa được phép lưu vào Ảnh. Hãy bật trong Cài đặt, hoặc bấm \(still ? "Chép ảnh" : "Chia sẻ").") }
        try await PHPhotoLibrary.shared().performChanges { _ = still ? PHAssetChangeRequest.creationRequestForAssetFromImage(atFileURL: url) : PHAssetChangeRequest.creationRequestForAssetFromVideo(atFileURL: url) }
        #endif
    }

    // MARK: choosing from Photos

    private func pick(video: Bool) async throws -> String {
        #if PROBE
        let path = Shelf.fresh(video ? "mp4" : "jpg")
        if video { try FileManager.default.copyItem(at: Bundle.main.url(forResource: "sample", withExtension: "mp4")!, to: Shelf.place(path)) } else { try Study.photo(Bundle.main.url(forResource: "photo", withExtension: "png")!, to: Shelf.place(path)) }
        return try json(Shelf.held(path, name: video ? "sample.mp4" : "photo.png", type: video ? "video/mp4" : "image/jpeg"))
        #else
        var setup = PHPickerConfiguration()
        setup.filter = video ? .videos : .any(of: [.images, .videos])
        setup.preferredAssetRepresentationMode = .current // the recording itself, not a converted copy
        let sheet = PHPickerViewController(configuration: setup)
        sheet.delegate = self
        picked?.resume(returning: nil)
        guard let found = await withCheckedContinuation({ (c: CheckedContinuation<PHPickerResult?, Never>) in picked = c; page.present(sheet, animated: true) })?.itemProvider else { return "null" }
        let movie = found.hasItemConformingToTypeIdentifier(UTType.movie.identifier), raw = try await copy(found, movie ? .movie : .image)
        let ending = Shelf.ending(raw.name)
        if movie { return try json(Shelf.held(raw.path, name: raw.name, type: ending == "mov" ? "video/quicktime" : "video/mp4")) }
        let path = Shelf.fresh("jpg")
        try Study.photo(Shelf.place(raw.path), to: Shelf.place(path))
        return try json(Shelf.held(path, name: raw.name, type: "image/jpeg"))
        #endif
    }
    /// A video from Files; the picker hands over a copy of its own.
    private func browse() async throws -> String {
        #if PROBE
        return try await pick(video: true)
        #else
        let sheet = UIDocumentPickerViewController(forOpeningContentTypes: [.movie], asCopy: true)
        guard let url = await choose(sheet).first else { return "null" }
        let ending = Shelf.ending(url.lastPathComponent), path = Shelf.fresh(ending)
        try FileManager.default.moveItem(at: url, to: Shelf.place(path))
        return try json(Shelf.held(path, name: url.lastPathComponent, type: ending == "mov" ? "video/quicktime" : "video/mp4"))
        #endif
    }
    private func choose(_ sheet: UIDocumentPickerViewController) async -> [URL] {
        sheet.delegate = self
        opened?.resume(returning: [])
        return await withCheckedContinuation { c in opened = c; page.present(sheet, animated: true) }
    }
    /// Music and effects, chosen in Files. They stay in the app: a long file read into the page stops the phone for minutes.
    /// Of a video only the sound is taken.
    private func sounds() async throws -> String {
        #if PROBE
        let urls = [Bundle.main.url(forResource: "sample", withExtension: "mp4")!]
        #else
        let sheet = UIDocumentPickerViewController(forOpeningContentTypes: [.audio, .movie], asCopy: true)
        sheet.allowsMultipleSelection = true
        let urls = await choose(sheet)
        #endif
        var found: [Held] = []
        for url in urls {
            let asset = AVURLAsset(url: url), video = try await !asset.loadTracks(withMediaType: .video).isEmpty
            let ending = video ? "m4a" : Shelf.ending(url.lastPathComponent), path = Shelf.fresh(ending), to = try Shelf.place(path)
            if video {
                guard let export = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetAppleM4A) else { throw Trouble("Video không có âm thanh.") }
                export.outputURL = to; export.outputFileType = .m4a
                await export.export()
                if export.status != .completed { throw Trouble("Không lấy được âm thanh của \(url.lastPathComponent).") }
            } else { try FileManager.default.copyItem(at: url, to: to) }
            found.append(try Shelf.held(path, name: url.lastPathComponent, type: UTType(filenameExtension: ending)?.preferredMIMEType ?? "audio/mp4"))
        }
        return try json(found)
    }
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { opened?.resume(returning: urls); opened = nil }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { opened?.resume(returning: []); opened = nil }
    private func copy(_ item: NSItemProvider, _ type: UTType) async throws -> (path: String, name: String) {
        try await withCheckedThrowingContinuation { done in
            _ = item.loadFileRepresentation(forTypeIdentifier: type.identifier) { url, error in
                guard let url else { return done.resume(throwing: error ?? Trouble("Không lấy được file từ Ảnh.")) }
                do { // the file is gone when this returns
                    let path = Shelf.fresh(Shelf.ending(url.lastPathComponent))
                    try FileManager.default.copyItem(at: url, to: Shelf.place(path))
                    done.resume(returning: (path, url.lastPathComponent))
                } catch { done.resume(throwing: error) }
            }
        }
    }
    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        picked?.resume(returning: results.first); picked = nil
    }
}

/// Gives the page its own files out of the app, the files of the projects, and passes on what it asks of the AI service.
final class Post: NSObject, WKURLSchemeHandler {
    static let scheme = "capnhanh", service = "https://cap-nhanh.khangdayn3.workers.dev"
    private var running: [ObjectIdentifier: URLSessionDataTask] = [:]
    private let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "json": "application/json", "m4a": "audio/mp4", "mp3": "audio/mpeg", "png": "image/png", "jpg": "image/jpeg", "wav": "audio/wav", "woff": "font/woff", "woff2": "font/woff2", "ttf": "font/ttf", "txt": "text/plain"]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return task.didFailWithError(URLError(.badURL)) }
        if url.path.hasPrefix("/api/") { return ask(task, url) }
        do {
            let web = Bundle.main.bundleURL.appending(path: "web").standardizedFileURL
            let file = url.path.hasPrefix("/files/") ? try Shelf.place(String(url.path.dropFirst(7))) : web.appending(path: url.path == "/" ? "index.html" : url.path).standardizedFileURL
            guard url.path.hasPrefix("/files/") || file.path.hasPrefix(web.path + "/"), let data = try? Data(contentsOf: file, options: .mappedIfSafe) else { return give(task, url, 404, Data(), "text/plain") }
            give(task, url, 200, data, types[file.pathExtension.lowercased()] ?? "application/octet-stream")
        } catch { give(task, url, 404, Data(), "text/plain") }
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { running.removeValue(forKey: ObjectIdentifier(task))?.cancel() }

    private func give(_ task: WKURLSchemeTask, _ url: URL, _ status: Int, _ data: Data, _ type: String) {
        task.didReceive(HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": type, "Content-Length": "\(data.count)", "Cache-Control": "no-store"])!)
        task.didReceive(data)
        task.didFinish()
    }
    private func ask(_ task: WKURLSchemeTask, _ url: URL) {
        #if PROBE
        note("asked \(url.path) with \(task.request.httpBody?.count ?? -1) bytes") // answered here: a try must not use up the service
        let words = url.path == "/api/transcribe" ? try? Data(contentsOf: Bundle.main.url(forResource: "transcribe", withExtension: "json")!) : nil
        give(task, url, words == nil ? 429 : 200, words ?? Data("{}".utf8), "application/json")
        #else
        var out = URLRequest(url: URL(string: Post.service + url.path + (url.query.map { "?" + $0 } ?? ""))!, timeoutInterval: 120)
        out.httpMethod = task.request.httpMethod
        out.httpBody = task.request.httpBody
        out.setValue(Post.service, forHTTPHeaderField: "Origin") // the service answers only its own app
        out.setValue("text/plain;charset=UTF-8", forHTTPHeaderField: "Content-Type")
        let id = ObjectIdentifier(task)
        let work = URLSession.shared.dataTask(with: out) { data, response, error in
            DispatchQueue.main.async {
                guard self.running.removeValue(forKey: id) != nil else { return } // the page gave up on it
                if let error { return task.didFailWithError(error) }
                self.give(task, url, (response as? HTTPURLResponse)?.statusCode ?? 502, data ?? Data(), response?.mimeType ?? "application/json")
            }
        }
        running[id] = work
        work.resume()
        #endif
    }
}
