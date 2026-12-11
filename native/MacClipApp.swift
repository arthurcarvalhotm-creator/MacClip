import SwiftUI
import AppKit
import Carbon
import ApplicationServices
import ServiceManagement
@preconcurrency import Vision
import ImageIO

// MARK: - Data Models

enum ClipContentType: String, Codable {
    case text
    case code
    case url
    case color
    case image
}

enum TextTransformType: String, CaseIterable, Identifiable {
    case jsonPretty = "JSON"
    case slugify = "Slug"
    case uppercase = "MAIÚSC"
    case lowercase = "minúsc"
    case trimNormalize = "Trim"

    var id: String { rawValue }

    var title: String {
        switch self {
        case .jsonPretty: return "Formatar JSON"
        case .slugify: return "Slugify (slug-url)"
        case .uppercase: return "MAIÚSCULAS"
        case .lowercase: return "minúsculas"
        case .trimNormalize: return "Limpar Espaços"
        }
    }

    var icon: String {
        switch self {
        case .jsonPretty: return "curlybraces"
        case .slugify: return "link"
        case .uppercase: return "textformat.size.larger"
        case .lowercase: return "textformat.size.smaller"
        case .trimNormalize: return "arrow.left.and.right.text.vertical"
        }
    }
}

struct ClipEntry: Identifiable, Equatable {
    let id: UUID
    var title: String
    var text: String?
    var image: NSImage?
    var pngData: Data?
    var contentType: ClipContentType
    var sourceApp: String
    var timestamp: Date
    var isPinned: Bool
    var copyCount: Int
    var isSample: Bool
    var ocrText: String?
    var dominantColors: [String]?

    init(
        id: UUID = UUID(),
        title: String,
        text: String? = nil,
        image: NSImage? = nil,
        pngData: Data? = nil,
        contentType: ClipContentType = .text,
        sourceApp: String = "macOS",
        timestamp: Date = .now,
        isPinned: Bool = false,
        copyCount: Int = 1,
        isSample: Bool = false,
        ocrText: String? = nil,
        dominantColors: [String]? = nil
    ) {
        self.id = id
        self.title = title
        self.text = text
        self.image = image
        self.pngData = pngData
        self.contentType = contentType
        self.sourceApp = sourceApp
        self.timestamp = timestamp
        self.isPinned = isPinned
        self.copyCount = copyCount
        self.isSample = isSample
        self.ocrText = ocrText
        self.dominantColors = dominantColors
    }

    static func == (lhs: ClipEntry, rhs: ClipEntry) -> Bool {
        lhs.id == rhs.id &&
        lhs.title == rhs.title &&
        lhs.text == rhs.text &&
        lhs.isPinned == rhs.isPinned &&
        lhs.copyCount == rhs.copyCount &&
        lhs.timestamp == rhs.timestamp &&
        lhs.isSample == rhs.isSample &&
        lhs.ocrText == rhs.ocrText &&
        lhs.dominantColors == rhs.dominantColors
    }
}

struct PersistedClipEntry: Codable {
    let id: UUID
    let title: String
    let text: String?
    let pngBase64: String?
    let contentType: ClipContentType
    let sourceApp: String
    let timestamp: Date
    let isPinned: Bool
    let copyCount: Int
    var isSample: Bool? = false
    var ocrText: String? = nil
    var dominantColors: [String]? = nil
}

enum PopupFilter: String, CaseIterable {
    case all = "Todos"
    case pinned = "Fixados"
    case text = "Textos"
    case image = "Imagens"
}

// MARK: - Non-Activating Floating Panel (Allows 1-click cursor insertion without stealing focus)

final class FloatingClipPanel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }

    override func cancelOperation(_ sender: Any?) {
        AppDelegate.shared?.hidePopupPanel()
    }

    override func keyDown(with event: NSEvent) {
        if event.keyCode == 53 { // ESC key
            AppDelegate.shared?.hidePopupPanel()
            return
        }
        super.keyDown(with: event)
    }

    override func orderOut(_ sender: Any?) {
        AppDelegate.shared?.stopOutsideClickMonitoring()
        super.orderOut(sender)
    }

    init(contentRect: NSRect) {
        super.init(
            contentRect: contentRect,
            styleMask: [
                .nonactivatingPanel,
                .titled,
                .closable,
                .resizable,
                .fullSizeContentView
            ],
            backing: .buffered,
            defer: false
        )

        self.isFloatingPanel = true
        self.level = .floating
        self.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .transient]
        self.titleVisibility = .hidden
        self.titlebarAppearsTransparent = true
        self.isMovableByWindowBackground = false
        self.becomesKeyOnlyIfNeeded = true
        self.hidesOnDeactivate = false
        self.isReleasedWhenClosed = false
        self.backgroundColor = NSColor(calibratedRed: 0.06, green: 0.09, blue: 0.16, alpha: 0.98)
        self.hasShadow = true
        self.minSize = NSSize(width: 340, height: 420)
    }
}

// MARK: - Pasteboard & Cursor Insertion Manager

@MainActor
final class PasteboardManager: ObservableObject {
    static let shared = PasteboardManager()

    @Published var items: [ClipEntry] = [] {
        didSet {
            AppDelegate.shared?.updateMenuBarCount(items.count)
        }
    }
    @Published var searchQuery: String = ""
    @Published var activeFilter: PopupFilter = .all
    @Published var autoPasteAtCursor: Bool = {
        if UserDefaults.standard.object(forKey: "macclip_auto_paste_cursor") == nil {
            return true // Por padrão, ativo: 1 clique insere diretamente no cursor
        }
        return UserDefaults.standard.bool(forKey: "macclip_auto_paste_cursor")
    }() {
        didSet {
            UserDefaults.standard.set(autoPasteAtCursor, forKey: "macclip_auto_paste_cursor")
            showBanner(autoPasteAtCursor ? "✓ 1 Clique = Inserir Direto no Cursor" : "1 Clique = Apenas Copiar")
        }
    }
    @Published var keepPopupOpenAfterPaste: Bool = {
        if UserDefaults.standard.object(forKey: "macclip_keep_open_after_paste") == nil {
            return false // Por padrão, Auto-Fechar (fecha ao colar e ao clicar fora)
        }
        return UserDefaults.standard.bool(forKey: "macclip_keep_open_after_paste")
    }() {
        didSet {
            UserDefaults.standard.set(keepPopupOpenAfterPaste, forKey: "macclip_keep_open_after_paste")
            showBanner(keepPopupOpenAfterPaste ? "Modo Fixo: pop-up permanecerá aberto na tela" : "Auto-Fechar: fechará ao colar ou clicar fora")
        }
    }
    @Published var startMinimized: Bool = {
        if UserDefaults.standard.object(forKey: "macclip_start_minimized") == nil {
            return true // Por padrão, inicia minimizado em segundo plano na barra de tarefas
        }
        return UserDefaults.standard.bool(forKey: "macclip_start_minimized")
    }() {
        didSet {
            UserDefaults.standard.set(startMinimized, forKey: "macclip_start_minimized")
            showBanner(startMinimized ? "✓ Iniciará minimizado em segundo plano" : "Iniciará com pop-up aberto na tela")
        }
    }
    @Published var alwaysOnTop: Bool = true {
        didSet {
            AppDelegate.shared?.updatePanelLevel(alwaysOnTop: alwaysOnTop)
        }
    }
    @Published var lastInsertedId: UUID? = nil
    @Published var statusBanner: String? = nil
    @Published var isAccessibilityGranted: Bool = AXIsProcessTrusted()
    @Published var bannerDismissed: Bool = UserDefaults.standard.bool(forKey: "macclip_ax_banner_dismissed_v3")
    @Published var targetAppName: String = "Aplicativo Ativo"
    @Published var targetAppIcon: NSImage? = nil
    @Published var showQuickTestPad: Bool = false
    @Published var testPadText: String = "Clique aqui ou em qualquer app do Mac (Notas, VS Code, Safari, WhatsApp) e depois clique em um item acima para inserir diretamente no cursor!"

    @Published var blockedApps: [String] = {
        let key = "macclip_blocked_bundles"
        if let saved = UserDefaults.standard.stringArray(forKey: key) {
            return saved
        }
        return [
            "com.1password.1password",
            "com.agilebits.onepassword7",
            "com.apple.keychainaccess",
            "com.bitwarden.desktop",
            "org.keepassxc.keepassxc",
            "com.lastpass.LastPass"
        ]
    }() {
        didSet {
            UserDefaults.standard.set(blockedApps, forKey: "macclip_blocked_bundles")
        }
    }
    @Published var showBlockedAppsSheet: Bool = false
    @Published var expandedItemId: UUID? = nil
    @Published var hoveredId: UUID? = nil

    private var lastChangeCount: Int = NSPasteboard.general.changeCount
    private var ignoredInternalChangeCount: Int? = nil
    private var pendingRetryChangeCount: Int? = nil
    private var pendingRetryAttempts: Int = 0
    private var lastActiveApp: NSRunningApplication? = nil
    private var clipboardTimer: Timer?
    private let storageURL: URL

    // MARK: - Blocked Apps Management

    func isAppBlocked(bundleId: String) -> Bool {
        return blockedApps.contains(bundleId)
    }

    func blockApp(bundleId: String) {
        guard !blockedApps.contains(bundleId) else { return }
        blockedApps.append(bundleId)
        let name = appName(for: bundleId)
        showBanner("🛡️ \(name) bloqueado")
    }

    func unblockApp(bundleId: String) {
        blockedApps.removeAll { $0 == bundleId }
        let name = appName(for: bundleId)
        showBanner("✓ \(name) desbloqueado")
    }

    func toggleBlockCurrentApp() {
        guard let front = lastActiveApp ?? NSWorkspace.shared.frontmostApplication,
              let bundleId = front.bundleIdentifier,
              isValidTargetApp(front) else { return }
        if isAppBlocked(bundleId: bundleId) {
            unblockApp(bundleId: bundleId)
        } else {
            blockApp(bundleId: bundleId)
        }
    }

    func appName(for bundleId: String) -> String {
        if let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleId),
           let bundle = Bundle(url: url) {
            if let name = bundle.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String, !name.isEmpty {
                return name
            }
            if let name = bundle.object(forInfoDictionaryKey: "CFBundleName") as? String, !name.isEmpty {
                return name
            }
        }
        let parts = bundleId.split(separator: ".")
        if let last = parts.last {
            return String(last).capitalized
        }
        return bundleId
    }

    func appIcon(for bundleId: String) -> NSImage? {
        if let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleId) {
            return NSWorkspace.shared.icon(forFile: url.path)
        }
        return nil
    }

    // MARK: - Apple Vision OCR & Color Palette Extraction

    static func performVisionOCR(onImageData data: Data) async -> String? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil),
              let cgImage = CGImageSourceCreateImageAtIndex(src, 0, nil) else {
            return nil
        }
        return await performVisionOCR(onCGImage: cgImage)
    }

    static func performVisionOCR(on image: NSImage) async -> String? {
        guard let tiff = image.tiffRepresentation,
              let rep = NSBitmapImageRep(data: tiff),
              let cgImage = rep.cgImage else {
            return nil
        }
        return await performVisionOCR(onCGImage: cgImage)
    }

    static func performVisionOCR(onCGImage cgImage: CGImage) async -> String? {
        return await withCheckedContinuation { continuation in
            DispatchQueue.global(qos: .userInitiated).async {
                let request = VNRecognizeTextRequest { req, err in
                    guard err == nil, let observations = req.results as? [VNRecognizedTextObservation] else {
                        continuation.resume(returning: nil)
                        return
                    }
                    let recognizedStrings = observations.compactMap { $0.topCandidates(1).first?.string }
                    let text = recognizedStrings.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
                    continuation.resume(returning: text.isEmpty ? nil : text)
                }
                request.recognitionLevel = .accurate
                request.usesLanguageCorrection = true
                if #available(macOS 13.0, *) {
                    request.recognitionLanguages = ["pt-BR", "en-US", "es-ES"]
                }

                let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
                do {
                    try handler.perform([request])
                } catch {
                    continuation.resume(returning: nil)
                }
            }
        }
    }

    static func extractDominantColors(from image: NSImage, maxColors: Int = 4) -> [String] {
        guard let tiff = image.tiffRepresentation,
              let rep = NSBitmapImageRep(data: tiff),
              let cgImage = rep.cgImage else {
            return []
        }

        let sampleWidth = 32
        let sampleHeight = 32
        let colorSpace = CGColorSpaceCreateDeviceRGB()
        var rawData = [UInt8](repeating: 0, count: sampleWidth * sampleHeight * 4)

        guard let context = CGContext(
            data: &rawData,
            width: sampleWidth,
            height: sampleHeight,
            bitsPerComponent: 8,
            bytesPerRow: sampleWidth * 4,
            space: colorSpace,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ) else {
            return []
        }

        context.draw(cgImage, in: CGRect(x: 0, y: 0, width: sampleWidth, height: sampleHeight))

        var buckets: [String: (count: Int, r: Int, g: Int, b: Int)] = [:]

        for y in 0..<sampleHeight {
            for x in 0..<sampleWidth {
                let offset = (y * sampleWidth + x) * 4
                let alpha = Int(rawData[offset + 3])
                guard alpha > 60 else { continue } // Ignora pixels transparentes

                let r = Int(rawData[offset])
                let g = Int(rawData[offset + 1])
                let b = Int(rawData[offset + 2])

                // Quantiza para agrupar tons similares
                let qr = (r / 28) * 28
                let qg = (g / 28) * 28
                let qb = (b / 28) * 28
                let key = String(format: "#%02X%02X%02X", qr, qg, qb)

                if let existing = buckets[key] {
                    buckets[key] = (existing.count + 1, existing.r + r, existing.g + g, existing.b + b)
                } else {
                    buckets[key] = (1, r, g, b)
                }
            }
        }

        let sorted = buckets.values.sorted { $0.count > $1.count }
        var result: [String] = []

        for bucket in sorted {
            let avgR = bucket.r / bucket.count
            let avgG = bucket.g / bucket.count
            let avgB = bucket.b / bucket.count
            let hex = String(format: "#%02X%02X%02X", avgR, avgG, avgB)

            let isDistinct = !result.contains { existing in
                guard let c1 = NSColor(hexString: existing),
                      let c2 = NSColor(hexString: hex) else { return false }
                let dr = (c1.redComponent - c2.redComponent) * 255
                let dg = (c1.greenComponent - c2.greenComponent) * 255
                let db = (c1.blueComponent - c2.blueComponent) * 255
                return sqrt(dr * dr + dg * dg + db * db) < 32
            }

            if isDistinct {
                result.append(hex)
                if result.count >= maxColors { break }
            }
        }

        return result
    }

    // MARK: - Text Transformations

    func applyTextTransform(_ transform: TextTransformType, to entry: ClipEntry) {
        guard let originalText = entry.text, !originalText.isEmpty else { return }

        let transformedText: String
        switch transform {
        case .jsonPretty:
            guard let data = originalText.data(using: .utf8),
                  let jsonObject = try? JSONSerialization.jsonObject(with: data, options: []),
                  let formattedData = try? JSONSerialization.data(withJSONObject: jsonObject, options: [.prettyPrinted, .sortedKeys]),
                  let prettyString = String(data: formattedData, encoding: .utf8) else {
                showBanner("⚠️ Não é um JSON válido")
                return
            }
            transformedText = prettyString

        case .slugify:
            let folded = originalText
                .folding(options: .diacriticInsensitive, locale: .current)
                .lowercased()
            let clean = folded.replacingOccurrences(of: #"[^a-z0-9]+"#, with: "-", options: .regularExpression)
            transformedText = clean.trimmingCharacters(in: CharacterSet(charactersIn: "-"))

        case .uppercase:
            transformedText = originalText.uppercased()

        case .lowercase:
            transformedText = originalText.lowercased()

        case .trimNormalize:
            let lines = originalText.components(separatedBy: .newlines)
            let trimmedLines = lines.map { line in
                line.replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
                    .trimmingCharacters(in: .whitespaces)
            }
            transformedText = trimmedLines.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
        }

        if let idx = items.firstIndex(where: { $0.id == entry.id }) {
            items[idx].text = transformedText
            items[idx].title = makeTitle(for: transformedText)
            items[idx].timestamp = .now
            copyToPasteboard(items[idx], showNotification: false)
            showBanner("✓ \(transform.title): aplicado!")
            saveHistory()
        }
    }

    func isStarterSampleItem(_ entry: ClipEntry) -> Bool {
        if entry.isSample { return true }
        if entry.sourceApp == "MacClip" && entry.title.contains("Bem-vindo ao MacClip") { return true }
        if entry.sourceApp == "MacClip Preview" && entry.title.contains("Imagem Demo MacClip") { return true }
        if entry.sourceApp == "Terminal" && entry.text == "git status && git log --oneline -n 5" { return true }
        if entry.sourceApp == "Safari" && entry.text == "https://github.com/arthurcarvalhotm-creator/MacClip" { return true }
        return false
    }

    var hasActiveSampleItems: Bool {
        items.contains(where: { isStarterSampleItem($0) })
    }

    init() {
        let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        let folder = appSupport.appendingPathComponent("MacClip", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        self.storageURL = folder.appendingPathComponent("history_v2.json")

        syncTCCForCurrentBinaryIfNeeded()
        loadHistory()

        let hasSeededBefore = UserDefaults.standard.bool(forKey: "macclip_starter_seeded_v1")
        let samplesDismissed = UserDefaults.standard.bool(forKey: "macclip_samples_dismissed")

        if samplesDismissed {
            items.removeAll { isStarterSampleItem($0) }
            saveHistory()
        } else if items.isEmpty && !hasSeededBefore {
            seedStarterItems()
        }

        captureCurrentPasteboardIfNeeded()
        setupActiveAppTracking()
        startMonitoring()
    }

    /// Cleans up stale CDHash in macOS TCC database once when a new binary is compiled
    private func syncTCCForCurrentBinaryIfNeeded() {
        let execPath = Bundle.main.executablePath ?? ""
        let modTime = (try? FileManager.default.attributesOfItem(atPath: execPath)[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0
        let currentBuildSig = "sig_\(Int(modTime))"
        let sigKey = "macclip_tcc_build_sig_v3"

        if UserDefaults.standard.string(forKey: sigKey) != currentBuildSig {
            UserDefaults.standard.set(currentBuildSig, forKey: sigKey)
            UserDefaults.standard.set(false, forKey: "macclip_ax_banner_dismissed_v3")
            self.bannerDismissed = false
            if !AXIsProcessTrusted() {
                let proc = Process()
                proc.executableURL = URL(fileURLWithPath: "/usr/bin/tccutil")
                proc.arguments = ["reset", "Accessibility", Bundle.main.bundleIdentifier ?? "com.macclip.clipboard"]
                try? proc.run()
                proc.waitUntilExit()
            }
        }
        self.isAccessibilityGranted = AXIsProcessTrusted()
    }

    private let systemUIProcessBundles: Set<String> = [
        "com.apple.systempreferences",
        "com.apple.Settings",
        "com.apple.controlcenter",
        "com.apple.systemuiserver",
        "com.apple.notificationcenterui"
    ]

    func isValidTargetApp(_ app: NSRunningApplication) -> Bool {
        guard !app.isTerminated else { return false }
        let bundleId = app.bundleIdentifier ?? ""
        if bundleId == Bundle.main.bundleIdentifier { return false }
        if systemUIProcessBundles.contains(bundleId) { return false }
        return true
    }

    private func setupActiveAppTracking() {
        if let front = NSWorkspace.shared.frontmostApplication,
           isValidTargetApp(front) {
            updateLastActiveApp(front)
        }

        NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.didActivateApplicationNotification,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            guard let self = self else { return }
            if let app = notification.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication,
               app.bundleIdentifier != Bundle.main.bundleIdentifier {
                Task { @MainActor in
                    self.isAccessibilityGranted = AXIsProcessTrusted()
                    if self.isValidTargetApp(app) {
                        self.updateLastActiveApp(app)
                    }
                }
            }
        }
    }

    func updateLastActiveApp(_ app: NSRunningApplication) {
        guard isValidTargetApp(app) else { return }
        self.lastActiveApp = app
        self.targetAppName = app.localizedName ?? "Aplicativo Ativo"
        self.targetAppIcon = app.icon
    }

    private func startMonitoring() {
        clipboardTimer?.invalidate()
        let timer = Timer(timeInterval: 0.18, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self = self else { return }
                self.checkPasteboard()
                let trusted = AXIsProcessTrusted()
                if trusted != self.isAccessibilityGranted {
                    self.isAccessibilityGranted = trusted
                }
                if let front = NSWorkspace.shared.frontmostApplication,
                   self.isValidTargetApp(front) {
                    self.updateLastActiveApp(front)
                }
            }
        }
        RunLoop.main.add(timer, forMode: .common)
        self.clipboardTimer = timer

        NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.didWakeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.checkPasteboard()
            }
        }
    }

    func requestAccessibilityPermission(promptUser: Bool = true) {
        let trusted = AXIsProcessTrusted()
        self.isAccessibilityGranted = trusted
        guard !trusted else { return }

        if promptUser {
            let options = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
            _ = AXIsProcessTrustedWithOptions(options)
            if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility") {
                NSWorkspace.shared.open(url)
            }
        }
    }

    func confirmPermissionAndReload() {
        UserDefaults.standard.set(true, forKey: "macclip_ax_banner_dismissed_v3")
        self.bannerDismissed = true
        self.isAccessibilityGranted = AXIsProcessTrusted()
        // Relaunch app cleanly so macOS WindowServer attaches the new Accessibility token to the fresh process
        let bundlePath = Bundle.main.bundlePath
        let task = Process()
        task.executableURL = URL(fileURLWithPath: "/bin/sh")
        task.arguments = ["-c", "sleep 0.25 && open \"\(bundlePath)\""]
        try? task.run()
        NSApplication.shared.terminate(nil)
    }

    var filteredItems: [ClipEntry] {
        let categoryFiltered = items.filter { entry in
            switch activeFilter {
            case .all: return true
            case .pinned: return entry.isPinned
            case .text: return entry.contentType != .image
            case .image: return entry.contentType == .image
            }
        }

        let sorted = categoryFiltered.sorted {
            if $0.isPinned != $1.isPinned { return $0.isPinned && !$1.isPinned }
            return $0.timestamp > $1.timestamp
        }

        let query = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty else { return sorted }

        return sorted.filter { entry in
            if entry.title.localizedCaseInsensitiveContains(query) { return true }
            if let text = entry.text, text.localizedCaseInsensitiveContains(query) { return true }
            if entry.sourceApp.localizedCaseInsensitiveContains(query) { return true }
            if let ocr = entry.ocrText, ocr.localizedCaseInsensitiveContains(query) { return true }
            if let colors = entry.dominantColors, colors.contains(where: { $0.localizedCaseInsensitiveContains(query) }) { return true }
            return false
        }
    }

    private func detectType(for text: String) -> ClipContentType {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.range(of: #"^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$"#, options: .regularExpression) != nil {
            return .color
        }
        if trimmed.range(of: #"^https?://[^\s]+$"#, options: .regularExpression) != nil, !trimmed.contains("\n") {
            return .url
        }
        if trimmed.contains("func ") || trimmed.contains("import ") || trimmed.contains("const ") || trimmed.contains("SELECT ") || (trimmed.hasPrefix("{") && trimmed.hasSuffix("}")) {
            return .code
        }
        return .text
    }

    private func makeTitle(for text: String) -> String {
        let firstLine = text
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .components(separatedBy: .newlines)
            .first(where: { !$0.trimmingCharacters(in: .whitespaces).isEmpty }) ?? "Texto Copiado"
        let clean = firstLine.trimmingCharacters(in: .whitespaces)
        if clean.count <= 68 { return clean }
        return String(clean.prefix(68)) + "…"
    }

    private static let imageFileExtensions: Set<String> = [
        "png", "jpg", "jpeg", "gif", "webp", "heic", "heif", "tiff", "tif", "bmp"
    ]

    private func captureCurrentPasteboardIfNeeded() {
        let pb = NSPasteboard.general
        if let str = extractText(from: pb),
           !str.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            if !items.contains(where: { $0.text == str }) {
                let type = detectType(for: str)
                let entry = ClipEntry(
                    title: makeTitle(for: str),
                    text: str,
                    contentType: type,
                    sourceApp: lastActiveApp?.localizedName ?? "macOS Clipboard",
                    timestamp: .now
                )
                items.insert(entry, at: 0)
                saveHistory()
            }
        }
        lastChangeCount = pb.changeCount
    }

    func checkPasteboard() {
        let pb = NSPasteboard.general
        let currentCount = pb.changeCount

        let isNewChange = currentCount != lastChangeCount
        let isRetrying = (pendingRetryChangeCount == currentCount)

        guard isNewChange || isRetrying else { return }

        // Ignora SOMENTE o changeCount exato gravado por uma cópia interna do próprio MacClip
        if let ignored = ignoredInternalChangeCount, currentCount == ignored {
            lastChangeCount = currentCount
            ignoredInternalChangeCount = nil
            pendingRetryChangeCount = nil
            pendingRetryAttempts = 0
            return
        }
        ignoredInternalChangeCount = nil

        if let front = NSWorkspace.shared.frontmostApplication,
           let bundleId = front.bundleIdentifier,
           isAppBlocked(bundleId: bundleId) {
            lastChangeCount = currentCount
            pendingRetryChangeCount = nil
            pendingRetryAttempts = 0
            return
        }

        let frontApp = NSWorkspace.shared.frontmostApplication
        let sourceName: String
        if let front = frontApp, isValidTargetApp(front) {
            sourceName = front.localizedName ?? lastActiveApp?.localizedName ?? "macOS"
        } else {
            sourceName = lastActiveApp?.localizedName ?? frontApp?.localizedName ?? "macOS"
        }

        if capturePasteboardContent(from: pb, sourceName: sourceName) {
            lastChangeCount = currentCount
            pendingRetryChangeCount = nil
            pendingRetryAttempts = 0
            return
        }

        // Alguns apps (Chrome, Figma, WhatsApp, Electron) incrementam changeCount antes de
        // finalizar a gravação ou usam promises assíncronas; re-tenta brevemente antes de desistir.
        if isRetrying {
            pendingRetryAttempts += 1
        } else {
            pendingRetryChangeCount = currentCount
            pendingRetryAttempts = 1
        }

        if pendingRetryAttempts >= 5 {
            lastChangeCount = currentCount
            pendingRetryChangeCount = nil
            pendingRetryAttempts = 0
        }
    }

    @discardableResult
    private func capturePasteboardContent(from pb: NSPasteboard, sourceName: String) -> Bool {
        // 1. Verifica URLs de arquivos locais (Finder Cmd+C ou arquivos temporários de imagem)
        if let fileURLs = pb.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL],
           !fileURLs.isEmpty {
            if fileURLs.count == 1, let fileURL = fileURLs.first {
                let ext = fileURL.pathExtension.lowercased()
                let isTempFile = fileURL.path.contains("/var/folders/") ||
                                 fileURL.path.contains("/tmp/") ||
                                 fileURL.path.contains("/Caches/")
                if Self.imageFileExtensions.contains(ext) {
                    if let img = NSImage(contentsOf: fileURL), img.size.width > 1 && img.size.height > 1 {
                        saveCapturedImage(img, pasteboard: pb, sourceName: sourceName, customTitle: fileURL.lastPathComponent)
                        return true
                    }
                    if let imgResult = extractImage(from: pb) {
                        saveCapturedImage(imgResult.image, precomputedPng: imgResult.pngData, pasteboard: pb, sourceName: sourceName, customTitle: fileURL.lastPathComponent)
                        return true
                    }
                } else if isTempFile {
                    if let imgResult = extractImage(from: pb) {
                        saveCapturedImage(imgResult.image, precomputedPng: imgResult.pngData, pasteboard: pb, sourceName: sourceName, customTitle: fileURL.lastPathComponent)
                        return true
                    }
                    if let img = NSImage(contentsOf: fileURL), img.size.width > 1 && img.size.height > 1 {
                        saveCapturedImage(img, pasteboard: pb, sourceName: sourceName, customTitle: fileURL.lastPathComponent)
                        return true
                    }
                }
            }

            // Para arquivos não-imagem ou múltiplos arquivos, salva o texto real (ou caminhos completos)
            let joinedPaths = fileURLs.map { $0.path }.joined(separator: "\n")
            if let text = extractText(from: pb), !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                let candidate = (text == fileURLs.first?.lastPathComponent) ? joinedPaths : text
                upsertTextItem(candidate, sourceApp: sourceName)
                return true
            } else if !joinedPaths.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                upsertTextItem(joinedPaths, sourceApp: sourceName)
                return true
            }
        }

        // 2. Extrai texto e/ou imagem presentes no pasteboard
        let extractedText = extractText(from: pb)
        let hasText = extractedText != nil && !(extractedText!.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        let extractedImg = extractImage(from: pb)

        if let text = extractedText, hasText {
            if let imgResult = extractedImg, isProbablyImageOnlyCopy(pb: pb, text: text) {
                saveCapturedImage(imgResult.image, precomputedPng: imgResult.pngData, pasteboard: pb, sourceName: sourceName)
                return true
            }
            upsertTextItem(text, sourceApp: sourceName)
            return true
        }

        if let imgResult = extractedImg {
            saveCapturedImage(imgResult.image, precomputedPng: imgResult.pngData, pasteboard: pb, sourceName: sourceName)
            return true
        }

        return false
    }

    private func extractText(from pb: NSPasteboard) -> String? {
        let stringTypes: [NSPasteboard.PasteboardType] = [
            .string,
            NSPasteboard.PasteboardType("public.utf8-plain-text"),
            NSPasteboard.PasteboardType("public.utf16-external-plain-text"),
            .URL,
            NSPasteboard.PasteboardType("public.url")
        ]

        for type in stringTypes {
            if let str = pb.string(forType: type),
               !str.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                return str
            }
        }

        if let pbItems = pb.pasteboardItems {
            for item in pbItems {
                for type in stringTypes {
                    if let str = item.string(forType: type),
                       !str.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        return str
                    }
                }
            }
        }

        if let rtfData = pb.data(forType: .rtf),
           let attr = try? NSAttributedString(data: rtfData, options: [.documentType: NSAttributedString.DocumentType.rtf], documentAttributes: nil) {
            let plain = attr.string
            if !plain.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                return plain
            }
        }

        if let rtfdData = pb.data(forType: .rtfd),
           let attr = try? NSAttributedString(data: rtfdData, options: [.documentType: NSAttributedString.DocumentType.rtfd], documentAttributes: nil) {
            let plain = attr.string
            if !plain.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                return plain
            }
        }

        if let urls = pb.readObjects(forClasses: [NSURL.self], options: nil) as? [URL], !urls.isEmpty {
            let joined = urls.map { $0.isFileURL ? $0.path : $0.absoluteString }.joined(separator: "\n")
            if !joined.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                return joined
            }
        }

        return nil
    }

    private func decodeImage(fromData data: Data) -> NSImage? {
        if let img = NSImage(data: data), img.size.width > 1 && img.size.height > 1 {
            return img
        }
        if let src = CGImageSourceCreateWithData(data as CFData, nil),
           let cgImg = CGImageSourceCreateImageAtIndex(src, 0, nil) {
            let img = NSImage(cgImage: cgImg, size: NSSize(width: cgImg.width, height: cgImg.height))
            if img.size.width > 1 && img.size.height > 1 {
                return img
            }
        }
        return nil
    }

    private func extractImage(from pb: NSPasteboard) -> (image: NSImage, pngData: Data?)? {
        let imageTypes: [NSPasteboard.PasteboardType] = [
            .png,
            NSPasteboard.PasteboardType("public.jpeg"),
            NSPasteboard.PasteboardType("public.heic"),
            NSPasteboard.PasteboardType("public.heif"),
            NSPasteboard.PasteboardType("org.webp.webp"),
            NSPasteboard.PasteboardType("com.compuserve.gif"),
            .tiff,
            NSPasteboard.PasteboardType("com.microsoft.bmp")
        ]

        for type in imageTypes {
            if let data = pb.data(forType: type), let img = decodeImage(fromData: data) {
                let png = (type == .png) ? data : extractPNGData(from: img, pasteboard: pb)
                return (img, png)
            }
        }

        if let img = NSImage(pasteboard: pb), img.size.width > 1 && img.size.height > 1 {
            let png = extractPNGData(from: img, pasteboard: pb)
            return (img, png)
        }

        return nil
    }

    private func isProbablyImageOnlyCopy(pb: NSPasteboard, text: String) -> Bool {
        let types = Set((pb.types ?? []).map { $0.rawValue })
        let hasDirectImageType = types.contains("public.png") ||
                                 types.contains("public.tiff") ||
                                 types.contains("public.jpeg") ||
                                 types.contains("public.heic") ||
                                 types.contains("org.webp.webp") ||
                                 types.contains("com.compuserve.gif")
        guard hasDirectImageType else { return false }

        // Apps de texto/planilha (Excel, Word, Notas, Pages) colocam RTF/RTFD junto com miniatura TIFF: prioriza o texto
        let hasRichText = types.contains("public.rtf") ||
                          types.contains("com.apple.flat-rtfd") ||
                          types.contains("public.rtfd")
        if hasRichText {
            return false
        }

        // Em navegadores, "Copiar imagem" frequentemente envia apenas <img> no HTML + URL da imagem no texto
        if let html = pb.string(forType: .html) {
            let lower = html.lowercased()
            if lower.contains("<table") || lower.contains("<tr") || lower.contains("<p") || lower.contains("<div") {
                return false
            }
            if lower.contains("<img") && text.trimmingCharacters(in: .whitespacesAndNewlines).count < 260 {
                return true
            }
        }

        // Se o texto é apenas URL ou nome de arquivo de imagem junto aos bytes da imagem, prioriza a imagem
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.range(of: #"^(https?|file)://[^\s]+$"#, options: .regularExpression) != nil {
            return true
        }
        let lowerExt = (trimmed as NSString).pathExtension.lowercased()
        if !trimmed.contains("\n") && Self.imageFileExtensions.contains(lowerExt) {
            return true
        }

        let frontBundle = NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? ""
        let imageFirstApps: Set<String> = [
            "com.apple.Preview",
            "com.figma.Desktop",
            "com.adobe.Photoshop",
            "com.bohemiancoding.sketch3",
            "cc.ffitch.shottr",
            "com.makeswift.cleanshot",
            "pl.maketheweb.cleanshotx",
            "com.apple.ScreenCapture"
        ]
        if imageFirstApps.contains(frontBundle) {
            return true
        }

        return false
    }

    private func saveCapturedImage(
        _ img: NSImage,
        precomputedPng: Data? = nil,
        pasteboard pb: NSPasteboard,
        sourceName: String,
        customTitle: String? = nil
    ) {
        let pngData = precomputedPng ?? extractPNGData(from: img, pasteboard: pb)
        let w = Int(img.size.width)
        let h = Int(img.size.height)
        let title = customTitle.map { "\($0) (\(w)×\(h) px)" } ?? "Imagem (\(w)×\(h) px)"
        let colors = Self.extractDominantColors(from: img, maxColors: 4)
        let entry = ClipEntry(
            title: title,
            text: nil,
            image: img,
            pngData: pngData,
            contentType: .image,
            sourceApp: sourceName,
            timestamp: .now,
            dominantColors: colors.isEmpty ? nil : colors
        )
        items.insert(entry, at: 0)
        trimAndSave()

        if let ocrSourceData = pngData ?? img.tiffRepresentation {
            let targetId = entry.id
            Task.detached(priority: .userInitiated) {
                let ocr = await Self.performVisionOCR(onImageData: ocrSourceData)
                if let ocr = ocr, !ocr.isEmpty {
                    await MainActor.run {
                        if let idx = self.items.firstIndex(where: { $0.id == targetId }) {
                            self.items[idx].ocrText = ocr
                            self.saveHistory()
                        }
                    }
                }
            }
        }
    }

    private func upsertTextItem(_ rawText: String, sourceApp: String) {
        let trimmed = rawText.trimmingCharacters(in: .newlines)
        guard !trimmed.isEmpty else { return }

        if let existingIdx = items.firstIndex(where: { $0.text == rawText }) {
            var existing = items.remove(at: existingIdx)
            existing.timestamp = .now
            existing.copyCount += 1
            existing.sourceApp = sourceApp
            items.insert(existing, at: 0)
        } else {
            let entry = ClipEntry(
                title: makeTitle(for: rawText),
                text: rawText,
                contentType: detectType(for: rawText),
                sourceApp: sourceApp,
                timestamp: .now
            )
            items.insert(entry, at: 0)
        }
        trimAndSave()
    }

    private func extractPNGData(from image: NSImage, pasteboard: NSPasteboard) -> Data? {
        if let directPng = pasteboard.data(forType: .png) {
            return directPng
        }
        if let tiff = image.tiffRepresentation,
           let rep = NSBitmapImageRep(data: tiff),
           let png = rep.representation(using: .png, properties: [:]) {
            return png
        }
        let targetSize = image.size
        guard targetSize.width > 0, targetSize.height > 0,
              let bitmap = NSBitmapImageRep(
                bitmapDataPlanes: nil,
                pixelsWide: Int(targetSize.width),
                pixelsHigh: Int(targetSize.height),
                bitsPerSample: 8,
                samplesPerPixel: 4,
                hasAlpha: true,
                isPlanar: false,
                colorSpaceName: .deviceRGB,
                bytesPerRow: 0,
                bitsPerPixel: 0
              ) else {
            return nil
        }
        NSGraphicsContext.saveGraphicsState()
        if let ctx = NSGraphicsContext(bitmapImageRep: bitmap) {
            NSGraphicsContext.current = ctx
            image.draw(in: NSRect(origin: .zero, size: targetSize))
            ctx.flushGraphics()
        }
        NSGraphicsContext.restoreGraphicsState()
        return bitmap.representation(using: .png, properties: [:])
    }

    func copyToPasteboard(_ entry: ClipEntry, showNotification: Bool = true) {
        let pb = NSPasteboard.general
        pb.clearContents()

        if entry.contentType == .image, let img = entry.image {
            if let png = entry.pngData {
                pb.setData(png, forType: .png)
            }
            if let tiff = img.tiffRepresentation {
                pb.setData(tiff, forType: .tiff)
            }
            pb.writeObjects([img])
        } else if let text = entry.text {
            pb.setString(text, forType: .string)
        }

        let currentCount = pb.changeCount
        lastChangeCount = currentCount
        ignoredInternalChangeCount = currentCount
        pendingRetryChangeCount = nil
        pendingRetryAttempts = 0

        if let idx = items.firstIndex(where: { $0.id == entry.id }) {
            items[idx].copyCount += 1
        }

        if showNotification {
            showBanner("Copiado para a área de transferência!")
        }
    }

    /// 1-Click Direct Insertion at the active cursor on macOS (without needing Cmd+1..9 or Cmd+V)
    func pasteDirectlyAtCursor(_ entry: ClipEntry) {
        copyToPasteboard(entry, showNotification: false)
        lastInsertedId = entry.id

        // Also insert into internal quick test pad if it is open
        if showQuickTestPad, let text = entry.text {
            if testPadText.hasSuffix(" ") || testPadText.isEmpty {
                testPadText += text
            } else {
                testPadText += "\n" + text
            }
        }

        guard autoPasteAtCursor else {
            showBanner("Copiado! (Ative '1 Clique = Inserir' para colar direto)")
            return
        }

        var targetApp = self.lastActiveApp
        if targetApp == nil || (targetApp?.isTerminated ?? true) {
            if let front = NSWorkspace.shared.frontmostApplication, isValidTargetApp(front) {
                targetApp = front
            }
        }

        AppDelegate.shared?.resignPanelKeyFocus()
        if !keepPopupOpenAfterPaste {
            AppDelegate.shared?.hidePopupPanel()
        }

        if let targetApp = targetApp, targetApp.bundleIdentifier != Bundle.main.bundleIdentifier {
            if #available(macOS 14.0, *) {
                NSApp.yieldActivation(to: targetApp)
                targetApp.activate()
            } else {
                targetApp.activate(options: [.activateIgnoringOtherApps])
            }
        } else {
            NSApp.deactivate()
        }

        let appLabel = targetApp?.localizedName ?? "cursor ativo"
        showBanner("✓ Inserido em \(appLabel)!")

        // Synthesize Cmd+V after target app regains key focus
        let delay: TimeInterval = 0.08
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
            guard let self = self else { return }
            self.synthesizeCommandV(targetPid: targetApp?.processIdentifier)
        }

        DispatchQueue.main.asyncAfter(deadline: .now() + 1.4) { [weak self] in
            if self?.lastInsertedId == entry.id {
                self?.lastInsertedId = nil
            }
        }
    }

    private func synthesizeCommandV(targetPid: pid_t?) {
        let src = CGEventSource(stateID: .combinedSessionState)
        src?.setLocalEventsFilterDuringSuppressionState(
            [.permitLocalMouseEvents, .permitSystemDefinedEvents],
            state: .eventSuppressionStateSuppressionInterval
        )
        src?.setLocalEventsFilterDuringSuppressionState(
            [.permitLocalMouseEvents, .permitSystemDefinedEvents],
            state: .eventSuppressionStateRemoteMouseDrag
        )

        let cmdKey: CGKeyCode = 0x37 // kVK_Command
        let vKey: CGKeyCode = 0x09   // kVK_ANSI_V
        guard let cmdDown = CGEvent(keyboardEventSource: src, virtualKey: cmdKey, keyDown: true),
              let vDown = CGEvent(keyboardEventSource: src, virtualKey: vKey, keyDown: true),
              let vUp = CGEvent(keyboardEventSource: src, virtualKey: vKey, keyDown: false),
              let cmdUp = CGEvent(keyboardEventSource: src, virtualKey: cmdKey, keyDown: false) else {
            return
        }
        cmdDown.flags = .maskCommand
        vDown.flags = .maskCommand
        vUp.flags = .maskCommand
        cmdUp.flags = []

        cmdDown.post(tap: .cghidEventTap)
        vDown.post(tap: .cghidEventTap)
        usleep(10_000)
        vUp.post(tap: .cghidEventTap)
        cmdUp.post(tap: .cghidEventTap)
    }

    func togglePin(_ id: UUID) {
        guard let idx = items.firstIndex(where: { $0.id == id }) else { return }
        let entry = items[idx]

        // Se for um item fixado de amostra inicial e o usuário desafixar, dispensa-o definitivamente
        if (entry.isSample || isStarterSampleItem(entry)) && entry.isPinned {
            items.remove(at: idx)
            if !hasActiveSampleItems {
                UserDefaults.standard.set(true, forKey: "macclip_samples_dismissed")
            }
            showBanner("Amostra inicial dispensada")
            saveHistory()
            return
        }

        items[idx].isPinned.toggle()
        let pinned = items[idx].isPinned
        showBanner(pinned ? "📌 Fixado no topo" : "Desafixado")
        saveHistory()
    }

    func deleteItem(_ id: UUID) {
        items.removeAll { $0.id == id }
        if !hasActiveSampleItems {
            UserDefaults.standard.set(true, forKey: "macclip_samples_dismissed")
        }
        saveHistory()
        AppDelegate.shared?.updateMenuBarCount(items.count)
    }

    func dismissAllSampleItems() {
        items.removeAll { $0.isSample || isStarterSampleItem($0) }
        UserDefaults.standard.set(true, forKey: "macclip_samples_dismissed")
        showBanner("✓ Amostras iniciais dispensadas")
        saveHistory()
        AppDelegate.shared?.updateMenuBarCount(items.count)
    }

    func clearUnpinned() {
        let countBefore = items.count
        items.removeAll { !$0.isPinned }
        let removed = countBefore - items.count
        if items.isEmpty {
            showBanner("✓ Histórico limpo (0 itens)")
        } else {
            showBanner("✓ \(removed) itens removidos (\(items.count) fixados)")
        }
        saveHistory()
        AppDelegate.shared?.updateMenuBarCount(items.count)
    }

    func clearAll() {
        items.removeAll()
        showBanner("✓ Histórico limpo (0 itens)")
        saveHistory()
        AppDelegate.shared?.updateMenuBarCount(0)
    }

    func showBanner(_ message: String) {
        statusBanner = message
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) { [weak self] in
            if self?.statusBanner == message {
                self?.statusBanner = nil
            }
        }
    }

    private func trimAndSave() {
        if items.count > 120 {
            let pinned = items.filter { $0.isPinned }
            let unpinned = items.filter { !$0.isPinned }.prefix(100)
            items = pinned + unpinned
        }
        saveHistory()
        AppDelegate.shared?.updateMenuBarCount(items.count)
    }

    private func saveHistory() {
        AppDelegate.shared?.updateMenuBarCount(items.count)
        let persisted: [PersistedClipEntry] = items.prefix(120).map { entry in
            let b64 = entry.pngData?.base64EncodedString()
            return PersistedClipEntry(
                id: entry.id,
                title: entry.title,
                text: entry.text,
                pngBase64: b64,
                contentType: entry.contentType,
                sourceApp: entry.sourceApp,
                timestamp: entry.timestamp,
                isPinned: entry.isPinned,
                copyCount: entry.copyCount,
                isSample: entry.isSample || isStarterSampleItem(entry),
                ocrText: entry.ocrText,
                dominantColors: entry.dominantColors
            )
        }
        if let data = try? JSONEncoder().encode(persisted) {
            try? data.write(to: storageURL, options: .atomic)
        }
    }

    private func loadHistory() {
        guard let data = try? Data(contentsOf: storageURL),
              let decoded = try? JSONDecoder().decode([PersistedClipEntry].self, from: data) else {
            return
        }
        self.items = decoded.map { p in
            var nsImg: NSImage? = nil
            var rawData: Data? = nil
            if let b64 = p.pngBase64, let d = Data(base64Encoded: b64) {
                rawData = d
                nsImg = NSImage(data: d)
            }
            let isSampleItem = (p.isSample ?? false) ||
                (p.sourceApp == "MacClip" && p.title.contains("Bem-vindo ao MacClip")) ||
                (p.sourceApp == "MacClip Preview" && p.title.contains("Imagem Demo MacClip")) ||
                (p.sourceApp == "Terminal" && p.text == "git status && git log --oneline -n 5") ||
                (p.sourceApp == "Safari" && p.text == "https://github.com/arthurcarvalhotm-creator/MacClip")

            return ClipEntry(
                id: p.id,
                title: p.title,
                text: p.text,
                image: nsImg,
                pngData: rawData,
                contentType: p.contentType,
                sourceApp: p.sourceApp,
                timestamp: p.timestamp,
                isPinned: p.isPinned,
                copyCount: p.copyCount,
                isSample: isSampleItem,
                ocrText: p.ocrText,
                dominantColors: p.dominantColors
            )
        }
    }

    private func seedStarterItems() {
        UserDefaults.standard.set(true, forKey: "macclip_starter_seeded_v1")
        let sampleImg = Self.createSampleBadgeImage()
        let samplePng = sampleImg.tiffRepresentation.flatMap { NSBitmapImageRep(data: $0)?.representation(using: .png, properties: [:]) }

        items = [
            ClipEntry(
                title: "Bem-vindo ao MacClip! Clique aqui para inserir este texto direto no cursor.",
                text: "Bem-vindo ao MacClip! Clique aqui para inserir este texto direto no cursor.",
                contentType: .text,
                sourceApp: "MacClip",
                timestamp: Date(),
                isPinned: true,
                isSample: true
            ),
            ClipEntry(
                title: "Imagem Demo MacClip (Clique para colar a imagem direto no cursor)",
                text: nil,
                image: sampleImg,
                pngData: samplePng,
                contentType: .image,
                sourceApp: "MacClip Preview",
                timestamp: Date().addingTimeInterval(-30),
                isPinned: true,
                isSample: true
            ),
            ClipEntry(
                title: "git status && git log --oneline -n 5",
                text: "git status && git log --oneline -n 5",
                contentType: .code,
                sourceApp: "Terminal",
                timestamp: Date().addingTimeInterval(-90),
                isPinned: false,
                isSample: true
            ),
            ClipEntry(
                title: "https://github.com/arthurcarvalhotm-creator/MacClip",
                text: "https://github.com/arthurcarvalhotm-creator/MacClip",
                contentType: .url,
                sourceApp: "Safari",
                timestamp: Date().addingTimeInterval(-180),
                isPinned: false,
                isSample: true
            )
        ]
        saveHistory()
    }

    private static func createSampleBadgeImage() -> NSImage {
        let size = NSSize(width: 320, height: 140)
        let img = NSImage(size: size)
        img.lockFocus()

        NSColor(calibratedRed: 0.06, green: 0.09, blue: 0.16, alpha: 1.0).setFill()
        NSBezierPath(roundedRect: NSRect(origin: .zero, size: size), xRadius: 12, yRadius: 12).fill()

        NSColor(calibratedRed: 0.02, green: 0.52, blue: 0.78, alpha: 1.0).setStroke()
        let border = NSBezierPath(roundedRect: NSRect(x: 2, y: 2, width: size.width - 4, height: size.height - 4), xRadius: 10, yRadius: 10)
        border.lineWidth = 2
        border.stroke()

        let titleAttrs: [NSAttributedString.Key: Any] = [
            .font: NSFont.boldSystemFont(ofSize: 18),
            .foregroundColor: NSColor.white
        ]
        let subAttrs: [NSAttributedString.Key: Any] = [
            .font: NSFont.monospacedSystemFont(ofSize: 11, weight: .medium),
            .foregroundColor: NSColor(calibratedRed: 0.22, green: 0.74, blue: 0.97, alpha: 1.0)
        ]

        NSString(string: "📎 MacClip — Auto-Paste").draw(at: NSPoint(x: 24, y: 80), withAttributes: titleAttrs)
        NSString(string: "1 Clique = Inserir Imagem no Cursor").draw(at: NSPoint(x: 24, y: 46), withAttributes: subAttrs)

        img.unlockFocus()
        return img
    }
}

// MARK: - Compact Floating Pop-up View (SwiftUI)

struct CompactPopupView: View {
    @ObservedObject var manager: PasteboardManager

    var body: some View {
        VStack(spacing: 0) {
            topHeaderSection
            Divider().overlay(Color.white.opacity(0.1))
            statusBannerSection
            itemsListSection
            quickTestSection
            Divider().overlay(Color.white.opacity(0.1))
            footerSection
        }
        .frame(minWidth: 360, idealWidth: 400, minHeight: 440, idealHeight: 510)
        .background(Color(red: 0.06, green: 0.09, blue: 0.16))
        .preferredColorScheme(.dark)
    }

    private var topHeaderSection: some View {
        VStack(spacing: 8) {
            titleRowView
            if !manager.isAccessibilityGranted && !manager.bannerDismissed {
                accessibilityBannerView
            }
            searchBarView
            filterBarView
        }
        .padding(.horizontal, 12)
        .padding(.top, 24)
        .padding(.bottom, 8)
        .background(Color(red: 0.05, green: 0.08, blue: 0.14))
    }

    private var titleRowView: some View {
        HStack(alignment: .center, spacing: 12) {
            // Logo e Título em destaque
            HStack(spacing: 8) {
                Image(systemName: "paperclip.circle.fill")
                    .font(.system(size: 25, weight: .semibold))
                    .foregroundStyle(Color(red: 0.22, green: 0.74, blue: 0.97))

                Text("MacClip")
                    .font(.system(size: 17.5, weight: .bold))
                    .foregroundStyle(.white)
            }
            .fixedSize(horizontal: true, vertical: false)

            // Pill: "Inserir em: [Logo do App Destino]"
            HStack(spacing: 6) {
                Text("Inserir em:")
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(Color(white: 0.78))
                    .fixedSize(horizontal: true, vertical: false)

                if let icon = manager.targetAppIcon {
                    Image(nsImage: icon)
                        .resizable()
                        .interpolation(.high)
                        .frame(width: 20, height: 20)
                } else {
                    Image(systemName: "cursorarrow.click")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(.green)
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(Color.white.opacity(0.08))
            .clipShape(Capsule())
            .fixedSize(horizontal: true, vertical: false)
            .help("Inserir diretamente no cursor ativo em: \(manager.targetAppName)")

            Spacer(minLength: 6)

            // Botões de controle empilhados amplos e confortáveis
            VStack(alignment: .trailing, spacing: 5) {
                Button {
                    manager.startMinimized.toggle()
                } label: {
                    HStack(spacing: 6) {
                        Image(systemName: manager.startMinimized ? "eye.slash.fill" : "macwindow")
                            .font(.system(size: 11, weight: .medium))
                        Text(manager.startMinimized ? "Minimizado" : "Na Tela")
                            .font(.system(size: 11.5, weight: .semibold))
                            .lineLimit(1)
                            .fixedSize(horizontal: true, vertical: false)
                    }
                    .frame(width: 124, height: 25)
                    .background(manager.startMinimized ? Color.purple.opacity(0.32) : Color.white.opacity(0.09))
                    .foregroundStyle(manager.startMinimized ? Color(red: 0.85, green: 0.72, blue: 1.0) : Color(white: 0.82))
                    .clipShape(RoundedRectangle(cornerRadius: 7))
                }
                .buttonStyle(.plain)
                .help("Minimizado: inicia oculto em segundo plano na barra de tarefas ao ligar o Mac (acionado via ⌥V).")

                Button {
                    manager.keepPopupOpenAfterPaste.toggle()
                } label: {
                    HStack(spacing: 6) {
                        Image(systemName: manager.keepPopupOpenAfterPaste ? "pin.fill" : "pip.exit")
                            .font(.system(size: 11, weight: .medium))
                        Text(manager.keepPopupOpenAfterPaste ? "Fixo" : "Auto-Fechar")
                            .font(.system(size: 11.5, weight: .semibold))
                            .lineLimit(1)
                            .fixedSize(horizontal: true, vertical: false)
                    }
                    .frame(width: 124, height: 25)
                    .background(manager.keepPopupOpenAfterPaste ? Color.blue.opacity(0.32) : Color.white.opacity(0.09))
                    .foregroundStyle(manager.keepPopupOpenAfterPaste ? Color(red: 0.54, green: 0.88, blue: 1.0) : Color(white: 0.82))
                    .clipShape(RoundedRectangle(cornerRadius: 7))
                }
                .buttonStyle(.plain)
                .help("Fixo: mantém o pop-up fixo na tela. Auto-Fechar: fecha automaticamente ao colar ou clicar fora.")
            }
            .fixedSize(horizontal: true, vertical: false)
        }
    }

    private var accessibilityBannerView: some View {
        HStack(spacing: 6) {
            Image(systemName: "checkmark.shield.fill")
                .foregroundStyle(.orange)
                .font(.system(size: 12))
            VStack(alignment: .leading, spacing: 1) {
                Text("Permissão de Auto-Colar (Acessibilidade)")
                    .font(.system(size: 10.5, weight: .semibold))
                    .foregroundStyle(.white)
                Text("Após ativar nos Ajustes, clique em 'Já Liberei ✓'")
                    .font(.system(size: 9.5))
                    .foregroundStyle(Color(white: 0.78))
            }
            Spacer()
            Button("Ajustes") {
                manager.requestAccessibilityPermission(promptUser: true)
            }
            .buttonStyle(.bordered)
            .controlSize(.mini)

            Button("Já Liberei ✓") {
                manager.confirmPermissionAndReload()
            }
            .buttonStyle(.borderedProminent)
            .tint(.green)
            .controlSize(.mini)
        }
        .padding(7)
        .background(Color.orange.opacity(0.16))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(Color.orange.opacity(0.4), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 8))
    }

    private var searchBarView: some View {
        HStack(spacing: 6) {
            Image(systemName: "magnifyingglass")
                .font(.system(size: 11))
                .foregroundStyle(Color(white: 0.55))
            TextField("Buscar texto ou imagem...", text: $manager.searchQuery)
                .textFieldStyle(.plain)
                .font(.system(size: 12))
                .foregroundStyle(.white)
            if !manager.searchQuery.isEmpty {
                Button {
                    manager.searchQuery = ""
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.system(size: 11))
                        .foregroundStyle(Color(white: 0.6))
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 5)
        .background(Color.black.opacity(0.35))
        .overlay(
            RoundedRectangle(cornerRadius: 7)
                .stroke(Color.white.opacity(0.14), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 7))
    }

    private var filterBarView: some View {
        HStack(spacing: 4) {
            ForEach(PopupFilter.allCases, id: \.self) { filter in
                let isSelected = manager.activeFilter == filter
                Button {
                    manager.activeFilter = filter
                } label: {
                    Text(filter.rawValue)
                        .font(.system(size: 10.5, weight: isSelected ? .semibold : .regular))
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3.5)
                        .background(isSelected ? Color(red: 0.02, green: 0.52, blue: 0.78) : Color.white.opacity(0.05))
                        .foregroundStyle(isSelected ? .white : Color(white: 0.72))
                        .clipShape(RoundedRectangle(cornerRadius: 6))
                }
                .buttonStyle(.plain)
            }

            Spacer()

            Button {
                manager.autoPasteAtCursor.toggle()
            } label: {
                HStack(spacing: 3) {
                    Circle()
                        .fill(manager.autoPasteAtCursor ? Color.green : Color.gray)
                        .frame(width: 6, height: 6)
                    Text("1 Clique = Inserir")
                        .font(.system(size: 10, weight: .medium))
                        .foregroundStyle(
                            manager.autoPasteAtCursor
                                ? Color(red: 0.4, green: 0.92, blue: 0.65)
                                : Color(white: 0.6)
                        )
                }
                .padding(.horizontal, 6)
                .padding(.vertical, 3)
                .background(Color.white.opacity(0.05))
                .clipShape(RoundedRectangle(cornerRadius: 6))
            }
            .buttonStyle(.plain)
        }
    }

    @ViewBuilder
    private var statusBannerSection: some View {
        if let banner = manager.statusBanner {
            HStack {
                Text(banner)
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(Color(red: 0.45, green: 0.95, blue: 0.7))
                Spacer()
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 5)
            .background(Color.green.opacity(0.14))
        }
    }

    @ViewBuilder
    private var itemsListSection: some View {
        if manager.filteredItems.isEmpty {
            VStack(spacing: 8) {
                Spacer()
                Image(systemName: "doc.on.clipboard")
                    .font(.system(size: 26))
                    .foregroundStyle(Color(white: 0.45))
                Text("Nenhum recorte encontrado")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(Color(white: 0.8))
                Text("Copie qualquer texto ou imagem (Cmd+C) no Mac para aparecer aqui automaticamente.")
                    .font(.system(size: 11))
                    .foregroundStyle(Color(white: 0.55))
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 24)
                Spacer()
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            ScrollView {
                LazyVStack(spacing: 4) {
                    ForEach(manager.filteredItems) { item in
                        itemRowView(item: item)
                    }
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
            }
        }
    }

    private func itemRowView(item: ClipEntry) -> some View {
        let isHovered = manager.hoveredId == item.id
        let isInserted = manager.lastInsertedId == item.id
        let rowBg = isInserted
            ? Color.green.opacity(0.18)
            : (isHovered ? Color.white.opacity(0.10) : Color.white.opacity(0.03))
        let rowBorder = isInserted
            ? Color.green.opacity(0.5)
            : (isHovered ? Color(red: 0.22, green: 0.74, blue: 0.97).opacity(0.45) : Color.clear)

        return HStack(spacing: 9) {
            Button {
                manager.pasteDirectlyAtCursor(item)
            } label: {
                HStack(spacing: 9) {
                    itemThumbnailView(item: item)
                    itemTextInfoView(item: item)
                    Spacer(minLength: 4)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            itemActionsView(item: item, isHovered: isHovered, isInserted: isInserted)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .background(RoundedRectangle(cornerRadius: 8).fill(rowBg))
        .overlay(RoundedRectangle(cornerRadius: 8).stroke(rowBorder, lineWidth: 1))
        .contentShape(Rectangle())
        .onTapGesture {
            manager.pasteDirectlyAtCursor(item)
        }
        .onHover { hovering in
            if hovering {
                manager.hoveredId = item.id
            } else if manager.hoveredId == item.id {
                manager.hoveredId = nil
            }
        }
    }

    @ViewBuilder
    private func itemThumbnailView(item: ClipEntry) -> some View {
        if item.contentType == .image, let nsImg = item.image {
            Image(nsImage: nsImg)
                .resizable()
                .scaledToFill()
                .frame(width: 42, height: 32)
                .clipShape(RoundedRectangle(cornerRadius: 5))
                .overlay(
                    RoundedRectangle(cornerRadius: 5)
                        .stroke(Color.white.opacity(0.2), lineWidth: 1)
                )
        } else if item.contentType == .color, let hex = item.text {
            RoundedRectangle(cornerRadius: 6)
                .fill(Color(nsColor: NSColor(hexString: hex) ?? .systemBlue))
                .frame(width: 28, height: 28)
                .overlay(
                    RoundedRectangle(cornerRadius: 6)
                        .stroke(Color.white.opacity(0.25), lineWidth: 1)
                )
        } else {
            ZStack {
                RoundedRectangle(cornerRadius: 6)
                    .fill(Color.white.opacity(0.07))
                    .frame(width: 28, height: 28)
                Image(systemName: iconName(for: item.contentType))
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(iconColor(for: item.contentType))
            }
        }
    }

    private func itemTextInfoView(item: ClipEntry) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 4) {
                if item.isPinned {
                    Image(systemName: "pin.fill")
                        .font(.system(size: 9))
                        .foregroundStyle(.orange)
                }
                if item.isSample || manager.isStarterSampleItem(item) {
                    Text("Amostra")
                        .font(.system(size: 8.5, weight: .semibold))
                        .padding(.horizontal, 4)
                        .padding(.vertical, 1)
                        .background(Color.blue.opacity(0.22))
                        .foregroundStyle(Color(red: 0.45, green: 0.8, blue: 1.0))
                        .clipShape(RoundedRectangle(cornerRadius: 3))
                }
                Text(item.title)
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(.white)
                    .lineLimit(1)
            }

            HStack(spacing: 5) {
                Text(item.sourceApp)
                Text("·")
                if item.contentType == .image, let img = item.image {
                    Text("Imagem \(Int(img.size.width))×\(Int(img.size.height))")
                } else if let text = item.text {
                    Text("\(text.count) carac.")
                }
            }
            .font(.system(size: 10))
            .foregroundStyle(Color(white: 0.55))
            .lineLimit(1)
        }
    }

    private func itemActionsView(item: ClipEntry, isHovered: Bool, isInserted: Bool) -> some View {
        let badgeBg = isInserted
            ? Color.green.opacity(0.85)
            : (isHovered ? Color(red: 0.05, green: 0.65, blue: 0.45) : Color.white.opacity(0.09))

        return HStack(spacing: 4) {
            if isHovered {
                Button {
                    manager.togglePin(item.id)
                } label: {
                    Image(systemName: item.isPinned ? "pin.slash.fill" : "pin")
                        .font(.system(size: 10.5))
                        .foregroundStyle(item.isPinned ? .orange : Color(white: 0.75))
                        .frame(width: 22, height: 22)
                        .background(Color.white.opacity(0.08))
                        .clipShape(RoundedRectangle(cornerRadius: 5))
                }
                .buttonStyle(.plain)
                .help((item.isSample || manager.isStarterSampleItem(item)) && item.isPinned ? "Dispensar amostra inicial" : (item.isPinned ? "Desafixar" : "Fixar no topo"))

                Button {
                    manager.deleteItem(item.id)
                } label: {
                    Image(systemName: "trash")
                        .font(.system(size: 10.5))
                        .foregroundStyle(Color(red: 0.95, green: 0.45, blue: 0.45))
                        .frame(width: 22, height: 22)
                        .background(Color.white.opacity(0.08))
                        .clipShape(RoundedRectangle(cornerRadius: 5))
                }
                .buttonStyle(.plain)
                .help("Remover item")
            }

            Button {
                manager.pasteDirectlyAtCursor(item)
            } label: {
                Text(isInserted ? "Inserido ✓" : "Inserir")
                    .font(.system(size: 10.5, weight: .semibold))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(badgeBg)
                    .foregroundStyle(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 5))
            }
            .buttonStyle(.plain)
            .help("Inserir diretamente no cursor ativo")
        }
    }

    @ViewBuilder
    private var quickTestSection: some View {
        if manager.showQuickTestPad {
            Divider().overlay(Color.white.opacity(0.1))
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text("Área de Teste Rápido de Cursor")
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(Color(red: 0.4, green: 0.92, blue: 0.65))
                    Spacer()
                    Button("Limpar") {
                        manager.testPadText = ""
                    }
                    .font(.system(size: 9.5))
                    .buttonStyle(.plain)
                    .foregroundStyle(Color(white: 0.6))
                }
                TextEditor(text: $manager.testPadText)
                    .font(.system(size: 11, design: .monospaced))
                    .frame(height: 54)
                    .scrollContentBackground(.hidden)
                    .padding(4)
                    .background(Color.black.opacity(0.4))
                    .clipShape(RoundedRectangle(cornerRadius: 6))
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .background(Color(red: 0.05, green: 0.08, blue: 0.14))
        }
    }

    private var footerSection: some View {
        HStack(spacing: 10) {
            Text("\(manager.filteredItems.count) itens · Atalho: ⌥V")
                .font(.system(size: 10))
                .foregroundStyle(Color(white: 0.55))

            Spacer()

            if manager.hasActiveSampleItems {
                Button("Dispensar Amostras") {
                    manager.dismissAllSampleItems()
                }
                .font(.system(size: 10, weight: .medium))
                .buttonStyle(.plain)
                .foregroundStyle(Color.orange)
                .help("Remover os itens iniciais de demonstração do histórico")
            }

            Button(manager.showQuickTestPad ? "Ocultar Teste" : "Testar Aqui") {
                manager.showQuickTestPad.toggle()
            }
            .font(.system(size: 10, weight: .medium))
            .buttonStyle(.plain)
            .foregroundStyle(Color(red: 0.22, green: 0.74, blue: 0.97))

            Button("Limpar") {
                manager.clearUnpinned()
            }
            .font(.system(size: 10, weight: .medium))
            .buttonStyle(.plain)
            .foregroundStyle(Color(white: 0.7))
            .help("Limpar itens não fixados (clique com botão direito para opções)")
            .contextMenu {
                Button("Limpar Itens Não Fixados") {
                    manager.clearUnpinned()
                }
                Button("Limpar Todo o Histórico") {
                    manager.clearAll()
                }
            }

            Button("Fechar") {
                AppDelegate.shared?.hidePopupPanel()
            }
            .font(.system(size: 10, weight: .semibold))
            .buttonStyle(.plain)
            .foregroundStyle(Color(red: 0.22, green: 0.74, blue: 0.97))
            .help("Fechar pop-up (MacClip permanece ativo em segundo plano na barra de menus para responder a ⌥V)")
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 7)
        .background(Color(red: 0.04, green: 0.06, blue: 0.11))
    }

    private func iconName(for type: ClipContentType) -> String {
        switch type {
        case .code: return "chevron.left.forwardslash.chevron.right"
        case .url: return "link"
        case .color: return "paintpalette.fill"
        case .image: return "photo"
        case .text: return "doc.text"
        }
    }

    private func iconColor(for type: ClipContentType) -> Color {
        switch type {
        case .code: return Color(red: 0.22, green: 0.74, blue: 0.97)
        case .url: return Color(red: 0.2, green: 0.85, blue: 0.6)
        case .color: return .orange
        case .image: return .purple
        case .text: return Color(white: 0.75)
        }
    }
}

extension NSColor {
    convenience init?(hexString: String) {
        let hex = hexString.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var int = UInt64()
        guard Scanner(string: hex).scanHexInt64(&int) else { return nil }
        let r, g, b: UInt64
        switch hex.count {
        case 3:
            (r, g, b) = ((int >> 8) * 17, (int >> 4 & 0xF) * 17, (int & 0xF) * 17)
        case 6:
            (r, g, b) = (int >> 16, int >> 8 & 0xFF, int & 0xFF)
        default:
            return nil
        }
        self.init(
            calibratedRed: CGFloat(r) / 255,
            green: CGFloat(g) / 255,
            blue: CGFloat(b) / 255,
            alpha: 1.0
        )
    }
}

// MARK: - AppDelegate (Status Bar Item + Non-Activating Floating Popup + Global HotKey)

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    static weak var shared: AppDelegate?

    private var statusItem: NSStatusItem!
    private var popupPanel: FloatingClipPanel!
    private var hotKeyRefOptionV: EventHotKeyRef?
    private var hotKeyRefCmdShiftV: EventHotKeyRef?
    private var hasPositionedInitially = false
    private var outsideClickGlobalMonitor: Any?
    private var outsideClickLocalMonitor: Any?

    func applicationDidFinishLaunching(_ notification: Notification) {
        Self.shared = self
        NSApp.servicesProvider = self

        // Terminate any older running MacClip instances so stale binaries in RAM never conflict with TCC permissions
        let myPid = ProcessInfo.processInfo.processIdentifier
        for app in NSWorkspace.shared.runningApplications {
            if app.processIdentifier != myPid,
               (app.localizedName == "MacClip" || app.bundleIdentifier == Bundle.main.bundleIdentifier) {
                app.forceTerminate()
            }
        }

        // Run as accessory so clicking inside our non-activating panel never steals focus from the user's active app
        NSApp.setActivationPolicy(.accessory)

        setupStatusBarItem()
        setupFloatingPanel()
        setupGlobalHotKeys()
        setupLaunchAtLogin()

        // Abre o pop-up na inicialização caso não tenha sido disparado em background pelo sistema no boot
        let isBackground = CommandLine.arguments.contains("--background")
        if !isBackground {
            showPopupPanel(nearStatusItem: true)
        }
    }

    @objc func toggleMacClipFromService(_ pboard: NSPasteboard, userData: String, error: AutoreleasingUnsafeMutablePointer<NSString?>) {
        showPopupPanel(nearStatusItem: false)
    }

    private func setupLaunchAtLogin() {
        if #available(macOS 13.0, *) {
            do {
                if SMAppService.mainApp.status != .enabled {
                    try SMAppService.mainApp.register()
                }
            } catch {
                // Fallback to LaunchAgent plist
            }
        }
        setupLaunchAgentFile()
    }

    private func setupLaunchAgentFile() {
        let fm = FileManager.default
        let launchAgentsDir = fm.homeDirectoryForCurrentUser.appendingPathComponent("Library/LaunchAgents")
        let plistURL = launchAgentsDir.appendingPathComponent("com.macclip.clipboard.plist")

        let execPath = "/Applications/MacClip.app/Contents/MacOS/MacClip"
        guard fm.fileExists(atPath: execPath) else { return }

        let plistContent = """
        <?xml version="1.0" encoding="UTF-8"?>
        <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
        <plist version="1.0">
        <dict>
            <key>Label</key>
            <string>com.macclip.clipboard</string>
            <key>ProgramArguments</key>
            <array>
                <string>\(execPath)</string>
                <string>--background</string>
            </array>
            <key>RunAtLoad</key>
            <true/>
            <key>ProcessType</key>
            <string>Interactive</string>
        </dict>
        </plist>
        """

        try? fm.createDirectory(at: launchAgentsDir, withIntermediateDirectories: true)
        if (try? String(contentsOf: plistURL, encoding: .utf8)) != plistContent {
            try? plistContent.write(to: plistURL, atomically: true, encoding: .utf8)
        }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showPopupPanel(nearStatusItem: false)
        return true
    }

    private func setupStatusBarItem() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = statusItem.button {
            let img = NSImage(systemSymbolName: "paperclip", accessibilityDescription: "MacClip")
            img?.isTemplate = true
            button.image = img
            button.imagePosition = .imageLeading
            button.title = "MacClip"
            button.font = NSFont.monospacedDigitSystemFont(ofSize: 11, weight: .medium)
            button.target = self
            button.action = #selector(handleStatusBarClick(_:))
            button.sendAction(on: [.leftMouseUp, .rightMouseUp])
        }
    }

    func updateMenuBarCount(_ count: Int) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self, let button = self.statusItem?.button else { return }
            button.title = " \(count)"
        }
    }

    @objc private func handleStatusBarClick(_ sender: NSStatusBarButton) {
        let event = NSApp.currentEvent
        if event?.type == .rightMouseUp {
            let menu = NSMenu()
            menu.addItem(NSMenuItem(title: "Abrir/Fechar Pop-up (⌥V)", action: #selector(togglePopupFromMenu), keyEquivalent: ""))
            menu.addItem(NSMenuItem.separator())
            let minItem = NSMenuItem(title: "Iniciar Minimizado em Segundo Plano", action: #selector(toggleStartMinimizedFromMenu), keyEquivalent: "")
            minItem.state = PasteboardManager.shared.startMinimized ? .on : .off
            menu.addItem(minItem)
            let keepOpenItem = NSMenuItem(title: "Manter Pop-up Aberto na Tela (Fixo)", action: #selector(toggleKeepOpenFromMenu), keyEquivalent: "")
            keepOpenItem.state = PasteboardManager.shared.keepPopupOpenAfterPaste ? .on : .off
            menu.addItem(keepOpenItem)
            menu.addItem(NSMenuItem.separator())
            menu.addItem(NSMenuItem(title: "Ativar Permissão Auto-Colar...", action: #selector(openAccessibilitySettings), keyEquivalent: ""))
            menu.addItem(NSMenuItem(title: "Limpar Itens Não Fixados", action: #selector(clearUnpinnedFromMenu), keyEquivalent: ""))
            menu.addItem(NSMenuItem(title: "Limpar Todo o Histórico", action: #selector(clearAllFromMenu), keyEquivalent: ""))
            if PasteboardManager.shared.hasActiveSampleItems {
                menu.addItem(NSMenuItem(title: "Dispensar Amostras Iniciais", action: #selector(dismissSamplesFromMenu), keyEquivalent: ""))
            }
            menu.addItem(NSMenuItem.separator())
            menu.addItem(NSMenuItem(title: "Encerrar MacClip (Sair)", action: #selector(quitApp), keyEquivalent: "q"))
            for item in menu.items { item.target = self }
            statusItem.menu = menu
            statusItem.button?.performClick(nil)
            statusItem.menu = nil
        } else {
            togglePopupPanel()
        }
    }

    @objc private func toggleStartMinimizedFromMenu() {
        PasteboardManager.shared.startMinimized.toggle()
    }

    @objc private func toggleKeepOpenFromMenu() {
        PasteboardManager.shared.keepPopupOpenAfterPaste.toggle()
    }

    @objc private func togglePopupFromMenu() {
        togglePopupPanel()
    }

    @objc private func openAccessibilitySettings() {
        PasteboardManager.shared.requestAccessibilityPermission(promptUser: true)
    }

    @objc private func clearUnpinnedFromMenu() {
        PasteboardManager.shared.clearUnpinned()
    }

    @objc private func clearAllFromMenu() {
        PasteboardManager.shared.clearAll()
    }

    @objc private func dismissSamplesFromMenu() {
        PasteboardManager.shared.dismissAllSampleItems()
    }

    @objc private func quitApp() {
        NSApplication.shared.terminate(nil)
    }

    private func setupFloatingPanel() {
        let panelRect = NSRect(x: 0, y: 0, width: 400, height: 510)
        popupPanel = FloatingClipPanel(contentRect: panelRect)
        let rootView = CompactPopupView(manager: PasteboardManager.shared)
        popupPanel.contentView = NSHostingView(rootView: rootView)
        updateMenuBarCount(PasteboardManager.shared.items.count)
    }

    func updatePanelLevel(alwaysOnTop: Bool) {
        popupPanel?.level = alwaysOnTop ? .floating : .normal
    }

    func togglePopupPanel() {
        if popupPanel.isVisible {
            hidePopupPanel()
        } else {
            showPopupPanel(nearStatusItem: true)
        }
    }

    func showPopupPanel(nearStatusItem: Bool) {
        if let front = NSWorkspace.shared.frontmostApplication,
           PasteboardManager.shared.isValidTargetApp(front) {
            PasteboardManager.shared.updateLastActiveApp(front)
        }
        PasteboardManager.shared.checkPasteboard()
        PasteboardManager.shared.isAccessibilityGranted = AXIsProcessTrusted()

        if !hasPositionedInitially || nearStatusItem {
            if let buttonWindow = statusItem.button?.window {
                let buttonFrame = buttonWindow.frame
                let x = max(16, min(buttonFrame.midX - popupPanel.frame.width / 2, (NSScreen.main?.visibleFrame.maxX ?? 1200) - popupPanel.frame.width - 16))
                let y = buttonFrame.minY - popupPanel.frame.height - 6
                popupPanel.setFrameOrigin(NSPoint(x: x, y: y))
                hasPositionedInitially = true
            } else if let screen = NSScreen.main {
                let visible = screen.visibleFrame
                let x = visible.maxX - popupPanel.frame.width - 24
                let y = visible.maxY - popupPanel.frame.height - 16
                popupPanel.setFrameOrigin(NSPoint(x: x, y: y))
                hasPositionedInitially = true
            }
        }
        popupPanel.orderFrontRegardless()
        startOutsideClickMonitoring()
    }

    func hidePopupPanel() {
        stopOutsideClickMonitoring()
        popupPanel.orderOut(nil)
    }

    func startOutsideClickMonitoring() {
        stopOutsideClickMonitoring()

        outsideClickGlobalMonitor = NSEvent.addGlobalMonitorForEvents(
            matching: [.leftMouseDown, .rightMouseDown, .otherMouseDown]
        ) { [weak self] _ in
            guard let self = self, self.popupPanel.isVisible else { return }
            let mouseLoc = NSEvent.mouseLocation
            if self.popupPanel.frame.contains(mouseLoc) {
                return
            }
            if !PasteboardManager.shared.keepPopupOpenAfterPaste {
                DispatchQueue.main.async {
                    self.hidePopupPanel()
                }
            }
        }

        outsideClickLocalMonitor = NSEvent.addLocalMonitorForEvents(
            matching: [.leftMouseDown, .rightMouseDown, .otherMouseDown]
        ) { [weak self] event in
            guard let self = self, self.popupPanel.isVisible else { return event }
            if event.window === self.popupPanel {
                return event
            }
            let mouseLoc = NSEvent.mouseLocation
            if self.popupPanel.frame.contains(mouseLoc) {
                return event
            }
            if let btn = self.statusItem?.button, let win = btn.window {
                if event.window === win || win.frame.contains(mouseLoc) {
                    return event
                }
            }
            if !PasteboardManager.shared.keepPopupOpenAfterPaste {
                DispatchQueue.main.async {
                    self.hidePopupPanel()
                }
            }
            return event
        }
    }

    func stopOutsideClickMonitoring() {
        if let monitor = outsideClickGlobalMonitor {
            NSEvent.removeMonitor(monitor)
            outsideClickGlobalMonitor = nil
        }
        if let monitor = outsideClickLocalMonitor {
            NSEvent.removeMonitor(monitor)
            outsideClickLocalMonitor = nil
        }
    }

    func resignPanelKeyFocus() {
        popupPanel.makeFirstResponder(nil)
        popupPanel.resignKey()
    }

    private func setupGlobalHotKeys() {
        var eventType = EventTypeSpec(
            eventClass: OSType(kEventClassKeyboard),
            eventKind: UInt32(kEventHotKeyPressed)
        )

        let handler: EventHandlerUPP = { _, _, _ in
            DispatchQueue.main.async {
                AppDelegate.shared?.togglePopupPanel()
            }
            return noErr
        }

        InstallEventHandler(
            GetApplicationEventTarget(),
            handler,
            1,
            &eventType,
            nil,
            nil
        )

        // Register Option + V (keyCode 9 = 'v')
        let hotKeyID1 = EventHotKeyID(signature: OSType(0x4D434C50), id: 1)
        RegisterEventHotKey(
            UInt32(kVK_ANSI_V),
            UInt32(optionKey),
            hotKeyID1,
            GetApplicationEventTarget(),
            0,
            &hotKeyRefOptionV
        )

        // Register Command + Shift + V as secondary shortcut
        let hotKeyID2 = EventHotKeyID(signature: OSType(0x4D434C50), id: 2)
        RegisterEventHotKey(
            UInt32(kVK_ANSI_V),
            UInt32(cmdKey | shiftKey),
            hotKeyID2,
            GetApplicationEventTarget(),
            0,
            &hotKeyRefCmdShiftV
        )
    }
}

// MARK: - Application Entry Point

@main
struct MacClipNativeMain {
    static func main() {
        let app = NSApplication.shared
        let delegate = AppDelegate()
        app.delegate = delegate
        app.run()
    }
}
