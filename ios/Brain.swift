// Hears the words and thinks about them inside the phone: Whisper on the graphics chip, Apple's own language model on the neural one. Nothing leaves the phone.
import CryptoKit
import Foundation
import whisper
#if canImport(FoundationModels)
import FoundationModels
#endif

/// The recognizer: the same Whisper (large-v3-turbo) that the online service runs, in a smaller packing.
actor Ear {
    struct Word: Encodable { var word: String, start: Double, end: Double }
    static let shared = Ear()
    static let model = URL.applicationSupportDirectory.appending(path: "ggml-large-v3-turbo-q5_0.bin")
    static var here: Bool { FileManager.default.fileExists(atPath: model.path) }
    private var engine: OpaquePointer?

    /// The words of at most half a minute of sound (16 000 samples a second), with their times in seconds.
    func words(_ samples: [Float], lang: String) throws -> [Word] {
        if engine == nil {
            var setup = whisper_context_default_params()
            #if targetEnvironment(simulator)
            setup.use_gpu = false // the simulated graphics chip lacks what it needs
            #endif
            setup.flash_attn = false // goes not together with the times of the words
            setup.dtw_token_timestamps = true
            setup.dtw_aheads_preset = WHISPER_AHEADS_LARGE_V3_TURBO
            engine = whisper_init_from_file_with_params(Ear.model.path, setup)
        }
        guard let engine else { throw Trouble("Không mở được bộ nhận dạng trong máy. Hãy tắt bớt app khác rồi thử lại.") }
        var how = whisper_full_default_params(WHISPER_SAMPLING_GREEDY)
        how.n_threads = Int32(min(4, ProcessInfo.processInfo.activeProcessorCount))
        how.no_context = true; how.suppress_nst = true
        how.print_progress = false; how.print_realtime = false; how.print_timestamps = false; how.print_special = false
        let failed = lang.withCString { how.language = $0; return whisper_full(engine, how, samples, Int32(samples.count)) }
        guard failed == 0 else { throw Trouble("iPhone dừng nhận dạng giữa chừng. Hãy giữ app mở rồi thử lại.") }

        var found: [(bytes: Data, start: Double, end: Double)] = [], last = 0.0
        for s in 0..<whisper_full_n_segments(engine) where whisper_full_get_segment_no_speech_prob(engine, s) < 0.6 {
            last = max(last, Double(whisper_full_get_segment_t0(engine, s)) / 100)
            for k in 0..<whisper_full_n_tokens(engine, s) {
                let token = whisper_full_get_token_data(engine, s, k)
                guard token.id < whisper_token_eot(engine), let text = whisper_full_get_token_text(engine, s, k) else { continue }
                let bytes = Data(bytes: text, count: strlen(text)), end = max(last, token.t_dtw >= 0 ? Double(token.t_dtw) / 100 : Double(token.t1) / 100) // a token ends when it is told
                let mark = bytes.allSatisfy { ispunct(Int32($0)) != 0 } // a full stop is told at the end of the silence after it
                if bytes.first == 0x20 || found.isEmpty { found.append((bytes, last, end)) } else { found[found.count - 1].bytes += bytes; if !mark { found[found.count - 1].end = end } } // a letter with its accents may come in several tokens
                last = end
            }
        }
        // The silence before a word is counted to the word: one that is much longer than the others begins later.
        let usual = found.map { $0.end - $0.start }.sorted(), most = min(0.7, usual.isEmpty ? 0.7 : max(0.1, usual[usual.count / 2]) * 2)
        return found.map { Word(word: String(decoding: $0.bytes, as: UTF8.self), start: max($0.start, $0.end - most), end: $0.end) }
    }
    /// Gives back its gigabyte of memory: the video needs it.
    func rest() { if let engine { whisper_free(engine) }; engine = nil }
}

/// Brings the recognizer into the phone, once.
@MainActor final class Fetch: NSObject, URLSessionDownloadDelegate {
    static let from = URL(string: "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-large-v3-turbo-q5_0.bin")!
    static let mark = "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2"
    private static var rest: Data? // what a broken download can go on from
    private var done: CheckedContinuation<Void, Error>?, task: URLSessionDownloadTask?
    private let told: (Double) -> Void
    init(_ told: @escaping (Double) -> Void) { self.told = told }

    // shortcut: downloads only while the app is open, a background session when people complain
    func run() async throws {
        let session = URLSession(configuration: .default, delegate: self, delegateQueue: .main)
        defer { session.finishTasksAndInvalidate() }
        try await withCheckedThrowingContinuation { c in
            done = c
            task = Fetch.rest.map { session.downloadTask(withResumeData: $0) } ?? session.downloadTask(with: Fetch.from)
            Fetch.rest = nil
            task?.resume()
        }
    }
    func stop() { task?.cancel { rest in Task { @MainActor in Fetch.rest = rest } } }

    nonisolated func urlSession(_ s: URLSession, downloadTask: URLSessionDownloadTask, didWriteData: Int64, totalBytesWritten n: Int64, totalBytesExpectedToWrite all: Int64) {
        MainActor.assumeIsolated { told(Double(n) / Double(max(all, 1))) }
    }
    nonisolated func urlSession(_ s: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo file: URL) { // the file is gone when this returns
        MainActor.assumeIsolated {
            do {
                let sum = SHA256.hash(data: try Data(contentsOf: file, options: .alwaysMapped)).map { String(format: "%02x", $0) }.joined()
                guard sum == Fetch.mark else { throw Trouble("File tải về bị lỗi. Hãy tải lại.") }
                try FileManager.default.createDirectory(at: Ear.model.deletingLastPathComponent(), withIntermediateDirectories: true)
                try? FileManager.default.removeItem(at: Ear.model)
                try FileManager.default.moveItem(at: file, to: Ear.model)
                var to = Ear.model, rule = URLResourceValues()
                rule.isExcludedFromBackup = true
                try? to.setResourceValues(rule)
                done?.resume()
            } catch { done?.resume(throwing: error) }
            done = nil
        }
    }
    nonisolated func urlSession(_ s: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        MainActor.assumeIsolated {
            guard let done, let error else { return }
            self.done = nil
            if let rest = (error as NSError).userInfo[NSURLSessionDownloadTaskResumeData] as? Data { Fetch.rest = rest }
            done.resume(throwing: (error as? URLError)?.code == .cancelled ? error : Trouble("Tải bị ngắt giữa chừng. Bấm Tải về để tải tiếp."))
        }
    }
}

/// Apple's language model in the phone, for choosing the screens, the emphasis and the sounds.
enum Mind {
    /// Why it cannot be used, or nothing.
    static var trouble: String? {
        #if canImport(FoundationModels)
        guard #available(iOS 26, *) else { return "AI trong máy cần iOS 26 trở lên." }
        switch SystemLanguageModel.default.availability {
        case .available: return SystemLanguageModel.default.supportsLocale(Locale(identifier: "vi_VN")) ? nil : "AI trong máy chưa có tiếng Việt, hãy cập nhật iOS."
        case .unavailable(.appleIntelligenceNotEnabled): return "Hãy bật Apple Intelligence trong Cài đặt để AI chạy trong máy."
        case .unavailable(.modelNotReady): return "iPhone đang tải AI của máy, hãy thử lại sau."
        default: return "iPhone này không có AI trong máy."
        }
        #else
        return "AI trong máy cần iOS 26 trở lên."
        #endif
    }
    static func answer(_ system: String, _ text: String) async throws -> String {
        if let trouble { throw Trouble(trouble) }
        #if canImport(FoundationModels)
        if #available(iOS 26, *) {
            let session = LanguageModelSession(model: SystemLanguageModel(guardrails: .permissiveContentTransformations), instructions: system)
            return try await session.respond(to: text, options: GenerationOptions(temperature: 0.2)).content
        }
        #endif
        return ""
    }
}
