import SwiftUI
import AppKit
import Carbon
import ApplicationServices
import ServiceManagement
@preconcurrency import Vision
import ImageIO
import UniformTypeIdentifiers

// MARK: - Data Models

enum ClipContentType: String, Codable, Sendable {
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
    var imageFileName: String?
    var imageWidth: Int?
    var imageHeight: Int?
    var thumbnail: NSImage?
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
        imageFileName: String? = nil,
        imageWidth: Int? = nil,
        imageHeight: Int? = nil,
        thumbnail: NSImage? = nil,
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
        self.imageFileName = imageFileName
        self.imageWidth = imageWidth
        self.imageHeight = imageHeight
        self.thumbnail = thumbnail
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
        lhs.imageFileName == rhs.imageFileName &&
        lhs.imageWidth == rhs.imageWidth &&
        lhs.imageHeight == rhs.imageHeight &&
        lhs.isPinned == rhs.isPinned &&
        lhs.copyCount == rhs.copyCount &&
        lhs.timestamp == rhs.timestamp &&
        lhs.isSample == rhs.isSample &&
        lhs.ocrText == rhs.ocrText &&
        lhs.dominantColors == rhs.dominantColors
    }
}

struct PersistedClipEntry: Codable, Sendable {
    let id: UUID
    let title: String
    let text: String?
    var pngBase64: String? = nil // Legacy decode-only; always written as nil going forward
    let contentType: ClipContentType
    let sourceApp: String
    let timestamp: Date
    let isPinned: Bool
    let copyCount: Int
    var isSample: Bool? = false
    var ocrText: String? = nil
    var dominantColors: [String]? = nil
    var imageFileName: String? = nil
    var imageWidth: Int? = nil
    var imageHeight: Int? = nil
}

// MARK: - ImageIO & Lazy Pasteboard Helpers (File Scope / Non-MainActor)

private let jpegPasteboardType = NSPasteboard.PasteboardType("public.jpeg")

private struct ImagePayload {
    let data: Data
    let ext: String
    let width: Int
    let height: Int
    let thumbnail: NSImage
}

private enum ImageExtractionResult {
    case none
    case oversized
    case captured(ImagePayload)
}

private func imageDimensions(from source: CGImageSource) -> (width: Int, height: Int)? {
    guard let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
          let rawWidth = (props[kCGImagePropertyPixelWidth] as? NSNumber)?.intValue,
          let rawHeight = (props[kCGImagePropertyPixelHeight] as? NSNumber)?.intValue else {
        return nil
    }
    let orientation = (props[kCGImagePropertyOrientation] as? NSNumber)?.intValue ?? 1
    if (5...8).contains(orientation) {
        return (rawHeight, rawWidth)
    }
    return (rawWidth, rawHeight)
}

private func makeThumbnailAndDimensions(from source: CGImageSource, maxPixelSize: Int = 84) -> (thumbnail: NSImage, width: Int, height: Int)? {
    let options: [CFString: Any] = [
        kCGImageSourceThumbnailMaxPixelSize: maxPixelSize,
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceShouldCacheImmediately: true
    ]
    guard let cgThumb = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
        return nil
    }
    let dims = imageDimensions(from: source) ?? (width: cgThumb.width, height: cgThumb.height)
    guard dims.width > 1 && dims.height > 1 else {
        return nil
    }
    let thumb = NSImage(cgImage: cgThumb, size: NSSize(width: cgThumb.width, height: cgThumb.height))
    return (thumb, dims.width, dims.height)
}

private func makeThumbnailAndDimensions(from data: Data, maxPixelSize: Int = 84) -> (thumbnail: NSImage, width: Int, height: Int)? {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
    return makeThumbnailAndDimensions(from: source, maxPixelSize: maxPixelSize)
}

private func makeThumbnailAndDimensions(from url: URL, maxPixelSize: Int = 84) -> (thumbnail: NSImage, width: Int, height: Int)? {
    let options: [CFString: Any] = [kCGImageSourceShouldCache: false]
    guard let source = CGImageSourceCreateWithURL(url as CFURL, options as CFDictionary) else { return nil }
    return makeThumbnailAndDimensions(from: source, maxPixelSize: maxPixelSize)
}

private func encodeCGImage(_ cgImage: CGImage, to type: UTType, jpegQuality: CGFloat = 0.85, orientation: NSNumber? = nil) -> Data? {
    let outData = NSMutableData()
    guard let dest = CGImageDestinationCreateWithData(outData, type.identifier as CFString, 1, nil) else {
        return nil
    }
    var props: [CFString: Any] = [:]
    if type == .jpeg {
        props[kCGImageDestinationLossyCompressionQuality] = jpegQuality
    }
    if let orientation = orientation {
        props[kCGImagePropertyOrientation] = orientation
    }
    CGImageDestinationAddImage(dest, cgImage, props.isEmpty ? nil : (props as CFDictionary))
    guard CGImageDestinationFinalize(dest) else {
        return nil
    }
    return outData as Data
}

private func transcodeImageData(_ rawData: Data, to type: UTType, jpegQuality: CGFloat = 0.85) -> Data? {
    guard let source = CGImageSourceCreateWithData(rawData as CFData, nil),
          let cgImage = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
        return nil
    }
    let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
    let orientation = props?[kCGImagePropertyOrientation] as? NSNumber
    return encodeCGImage(cgImage, to: type, jpegQuality: jpegQuality, orientation: orientation)
}

private func writePersistedSnapshot(_ snapshot: [PersistedClipEntry], to url: URL) {
    if let data = try? JSONEncoder().encode(snapshot) {
        try? data.write(to: url, options: .atomic)
    }
}

final class LazyImagePasteboardProvider: NSObject, NSPasteboardItemDataProvider, @unchecked Sendable {
    let imageData: Data
    let isJPEG: Bool
    private let onFinished: @MainActor (LazyImagePasteboardProvider) -> Void

    init(
        imageData: Data,
        isJPEG: Bool,
        onFinished: @escaping @MainActor (LazyImagePasteboardProvider) -> Void
    ) {
        self.imageData = imageData
        self.isJPEG = isJPEG
        self.onFinished = onFinished
        super.init()
    }

    func pasteboard(_ pasteboard: NSPasteboard?, item: NSPasteboardItem, provideDataForType type: NSPasteboard.PasteboardType) {
        if type == .png {
            if !isJPEG {
                item.setData(imageData, forType: type)
            } else if let png = transcodeImageData(imageData, to: .png) {
                item.setData(png, forType: type)
            }
        } else if type == jpegPasteboardType {
            if isJPEG {
                item.setData(imageData, forType: type)
            } else if let jpg = transcodeImageData(imageData, to: .jpeg, jpegQuality: 0.85) {
                item.setData(jpg, forType: type)
            }
        } else if type == .tiff {
            if let tiff = transcodeImageData(imageData, to: .tiff) {
                item.setData(tiff, forType: type)
            }
        }
    }

    func pasteboardFinishedWithDataProvider(_ pasteboard: NSPasteboard) {
        let callback = onFinished
        if Thread.isMainThread {
            MainActor.assumeIsolated {
                callback(self)
            }
        } else {
            DispatchQueue.main.async {
                MainActor.assumeIsolated {
                    callback(self)
                }
            }
        }
    }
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
        PasteboardManager.shared.setPanelVisible(false)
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

    private static let activePollInterval: TimeInterval = 0.5
    private static let activePollTolerance: TimeInterval = 0.15
    private static let idlePollInterval: TimeInterval = 1.75
    private static let idlePollTolerance: TimeInterval = 0.5
    private static let idleBackoffDelay: TimeInterval = 30.0
    private static let maxImageBytes: Int = 15 * 1024 * 1024
    private static let maxReadableImageFileBytes: Int = 50 * 1024 * 1024
    private static let maxTextBytes: Int = 2 * 1024 * 1024

    private var isPanelVisible = false
    private var isFilterCacheDirty = true
    private var lastMenuBarCount: Int = -1
    private var displayedTargetAppPid: pid_t? = nil
    private var appIconCache: [String: NSImage] = [:]

    private(set) var items: [ClipEntry] = [] {
        didSet {
            handleItemsChanged()
        }
    }
    @Published private(set) var filteredItems: [ClipEntry] = []
    @Published private(set) var hasActiveSampleItems: Bool = false
    @Published var searchQuery: String = "" {
        didSet {
            if searchQuery != oldValue {
                if isPanelVisible {
                    recomputeFilteredItems()
                } else {
                    isFilterCacheDirty = true
                }
            }
        }
    }
    @Published var activeFilter: PopupFilter = .all {
        didSet {
            if activeFilter != oldValue {
                if isPanelVisible {
                    recomputeFilteredItems()
                } else {
                    isFilterCacheDirty = true
                }
            }
        }
    }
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
            AppDelegate.shared?.syncOutsideClickMonitoring()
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
    var alwaysOnTop: Bool = true {
        didSet {
            AppDelegate.shared?.updatePanelLevel(alwaysOnTop: alwaysOnTop)
        }
    }
    private let ocrEnabledKey = "macclip_ocr_enabled"
    var isOCREnabled: Bool = UserDefaults.standard.bool(forKey: "macclip_ocr_enabled") {
        didSet {
            UserDefaults.standard.set(isOCREnabled, forKey: ocrEnabledKey)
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

    var blockedApps: [String] = {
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
    var showBlockedAppsSheet: Bool = false
    var expandedItemId: UUID? = nil

    private var lastChangeCount: Int = NSPasteboard.general.changeCount
    private var ignoredInternalChangeCount: Int? = nil
    private var pendingRetryChangeCount: Int? = nil
    private var pendingRetryAttempts: Int = 0
    private var lastActiveApp: NSRunningApplication? = nil
    private var clipboardTimer: Timer?
    private var currentPollInterval: TimeInterval = 0
    private var lastActivityTime: Date = Date()
    private var isSystemSleeping: Bool = false
    private var isScreenSleeping: Bool = false
    private var activePasteboardProvider: LazyImagePasteboardProvider? = nil
    private let storageURL: URL
    private let imagesDirURL: URL
    private let persistenceQueue = DispatchQueue(label: "com.macclip.persistence", qos: .utility)
    private var saveWorkItem: DispatchWorkItem? = nil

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

    // MARK: - Apple Vision OCR (Opt-In)

    nonisolated private static func performVisionOCR(onImageData data: Data) -> String? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil),
              let cgImage = CGImageSourceCreateImageAtIndex(src, 0, nil) else {
            return nil
        }
        var recognizedText: String? = nil
        let request = VNRecognizeTextRequest { req, err in
            guard err == nil, let observations = req.results as? [VNRecognizedTextObservation] else {
                return
            }
            let recognizedStrings = observations.compactMap { $0.topCandidates(1).first?.string }
            let text = recognizedStrings.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
            if !text.isEmpty {
                recognizedText = text
            }
        }
        request.recognitionLevel = .fast
        request.usesLanguageCorrection = false
        if #available(macOS 13.0, *) {
            request.recognitionLanguages = ["pt-BR", "en-US"]
        }

        let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
        do {
            try handler.perform([request])
        } catch {
            return nil
        }
        return recognizedText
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
            scheduleSaveHistory()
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

    func currentHasActiveSampleItems() -> Bool {
        items.contains(where: { isStarterSampleItem($0) })
    }

    init() {
        let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        let folder = appSupport.appendingPathComponent("MacClip", isDirectory: true)
        let imagesFolder = folder.appendingPathComponent("images", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? FileManager.default.createDirectory(at: imagesFolder, withIntermediateDirectories: true)
        self.storageURL = folder.appendingPathComponent("history_v2.json")
        self.imagesDirURL = imagesFolder

        syncTCCForCurrentBinaryIfNeeded()
        loadHistory()

        let hasSeededBefore = UserDefaults.standard.bool(forKey: "macclip_starter_seeded_v1")
        let samplesDismissed = UserDefaults.standard.bool(forKey: "macclip_samples_dismissed")

        if samplesDismissed {
            let removedFiles = items.filter { isStarterSampleItem($0) }.compactMap(\.imageFileName)
            if !removedFiles.isEmpty || items.contains(where: { isStarterSampleItem($0) }) {
                items.removeAll { isStarterSampleItem($0) }
                deleteImageFiles(removedFiles)
                scheduleSaveHistory()
            }
        } else if items.isEmpty && !hasSeededBefore {
            seedStarterItems()
        }

        let activeFiles = Set(items.compactMap(\.imageFileName))
        let dirURL = imagesDirURL
        persistenceQueue.async {
            let fm = FileManager.default
            guard let contents = try? fm.contentsOfDirectory(at: dirURL, includingPropertiesForKeys: nil) else { return }
            for fileURL in contents {
                if !activeFiles.contains(fileURL.lastPathComponent) {
                    try? fm.removeItem(at: fileURL)
                }
            }
        }

        hasActiveSampleItems = currentHasActiveSampleItems()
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
            lastActiveApp = front
        }

        NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.didActivateApplicationNotification,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            let app = notification.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
            MainActor.assumeIsolated {
                guard let self = self else { return }
                if let app = app, self.isValidTargetApp(app) {
                    self.lastActiveApp = app
                    if self.isPanelVisible {
                        self.refreshVisibleTargetAppUI()
                    }
                }
                self.recordUserActivity()
                self.checkPasteboard()
                self.rescheduleTimerIfNeeded()
            }
        }
    }

    private func recordUserActivity() {
        lastActivityTime = Date()
    }

    private func refreshVisibleTargetAppUI() {
        guard isPanelVisible, let app = lastActiveApp, isValidTargetApp(app) else { return }
        let newName = app.localizedName ?? "Aplicativo Ativo"
        if newName != targetAppName {
            targetAppName = newName
        }
        let pid = app.processIdentifier
        if pid != displayedTargetAppPid {
            displayedTargetAppPid = pid
            if let bundleId = app.bundleIdentifier {
                if let cached = appIconCache[bundleId] {
                    targetAppIcon = cached
                } else if let icon = app.icon {
                    appIconCache[bundleId] = icon
                    targetAppIcon = icon
                } else {
                    targetAppIcon = nil
                }
            } else {
                targetAppIcon = app.icon
            }
        }
    }

    func setPanelVisible(_ visible: Bool) {
        if visible {
            isPanelVisible = true
            recordUserActivity()
            checkPasteboard()
            let trusted = AXIsProcessTrusted()
            if trusted != isAccessibilityGranted {
                isAccessibilityGranted = trusted
            }
            if let front = NSWorkspace.shared.frontmostApplication, isValidTargetApp(front) {
                lastActiveApp = front
            }
            refreshVisibleTargetAppUI()
            if isFilterCacheDirty {
                recomputeFilteredItems()
            }
            rescheduleTimerIfNeeded()
        } else {
            guard isPanelVisible else { return }
            isPanelVisible = false
            if statusBanner != nil {
                statusBanner = nil
            }
            rescheduleTimerIfNeeded()
        }
    }

    private func startMonitoring() {
        rescheduleTimerIfNeeded()

        let wsCenter = NSWorkspace.shared.notificationCenter
        wsCenter.addObserver(
            forName: NSWorkspace.willSleepNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self = self else { return }
                self.isSystemSleeping = true
                self.rescheduleTimerIfNeeded()
            }
        }
        wsCenter.addObserver(
            forName: NSWorkspace.didWakeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self = self else { return }
                self.isSystemSleeping = false
                self.resumeAfterWakeIfReady()
            }
        }
        wsCenter.addObserver(
            forName: NSWorkspace.screensDidSleepNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self = self else { return }
                self.isScreenSleeping = true
                self.rescheduleTimerIfNeeded()
            }
        }
        wsCenter.addObserver(
            forName: NSWorkspace.screensDidWakeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self = self else { return }
                self.isScreenSleeping = false
                self.resumeAfterWakeIfReady()
            }
        }
    }

    private func resumeAfterWakeIfReady() {
        guard !isSystemSleeping && !isScreenSleeping else { return }
        recordUserActivity()
        checkPasteboard()
        rescheduleTimerIfNeeded()
    }

    private func rescheduleTimerIfNeeded() {
        if isSystemSleeping || isScreenSleeping {
            if clipboardTimer != nil {
                clipboardTimer?.invalidate()
                clipboardTimer = nil
                currentPollInterval = 0
            }
            return
        }

        let isActive = isPanelVisible
            || pendingRetryChangeCount != nil
            || Date().timeIntervalSince(lastActivityTime) < Self.idleBackoffDelay
        let desiredInterval = isActive ? Self.activePollInterval : Self.idlePollInterval
        let desiredTolerance = isActive ? Self.activePollTolerance : Self.idlePollTolerance

        guard desiredInterval != currentPollInterval || clipboardTimer == nil else { return }

        clipboardTimer?.invalidate()
        currentPollInterval = desiredInterval
        let timer = Timer(timeInterval: desiredInterval, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated {
                self?.onMonitoringTimerTick()
            }
        }
        timer.tolerance = desiredTolerance
        RunLoop.main.add(timer, forMode: .default)
        self.clipboardTimer = timer
    }

    private func onMonitoringTimerTick() {
        checkPasteboard()
        rescheduleTimerIfNeeded()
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
        flushPendingSave()
        // Relaunch app cleanly so macOS WindowServer attaches the new Accessibility token to the fresh process
        let bundlePath = Bundle.main.bundlePath
        let task = Process()
        task.executableURL = URL(fileURLWithPath: "/bin/sh")
        task.arguments = ["-c", "sleep 0.25 && open \"\(bundlePath)\""]
        try? task.run()
        NSApplication.shared.terminate(nil)
    }

    private func handleItemsChanged() {
        let count = items.count
        if count != lastMenuBarCount {
            lastMenuBarCount = count
            AppDelegate.shared?.updateMenuBarCount(count)
        }
        isFilterCacheDirty = true
        if isPanelVisible {
            recomputeFilteredItems()
        }
    }

    private func recomputeFilteredItems() {
        isFilterCacheDirty = false
        let newHasSamples = currentHasActiveSampleItems()
        if newHasSamples != hasActiveSampleItems {
            hasActiveSampleItems = newHasSamples
        }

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
        let result: [ClipEntry]
        if query.isEmpty {
            result = sorted
        } else {
            result = sorted.filter { entry in
                if entry.title.localizedCaseInsensitiveContains(query) { return true }
                if let text = entry.text, text.localizedCaseInsensitiveContains(query) { return true }
                if entry.sourceApp.localizedCaseInsensitiveContains(query) { return true }
                if let ocr = entry.ocrText, ocr.localizedCaseInsensitiveContains(query) { return true }
                if let colors = entry.dominantColors, colors.contains(where: { $0.localizedCaseInsensitiveContains(query) }) { return true }
                return false
            }
        }

        if result != filteredItems {
            filteredItems = result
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
           !str.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
           str.utf8.count <= Self.maxTextBytes {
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
                scheduleSaveHistory()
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

        if isNewChange {
            recordUserActivity()
        }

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

        if pendingRetryAttempts >= 3 {
            lastChangeCount = currentCount
            pendingRetryChangeCount = nil
            pendingRetryAttempts = 0
        }
    }

    private func prepareBoundedImagePayload(rawData: Data, preferredExt: String) -> ImageExtractionResult {
        guard !rawData.isEmpty else { return .none }
        guard let source = CGImageSourceCreateWithData(rawData as CFData, nil),
              let dims = imageDimensions(from: source),
              dims.width > 1 && dims.height > 1 else {
            return .none
        }

        let normalizedExt = preferredExt.lowercased() == "jpeg" ? "jpg" : preferredExt.lowercased()
        let finalData: Data
        let finalExt: String

        if normalizedExt == "png" || normalizedExt == "jpg" {
            if rawData.count <= Self.maxImageBytes {
                finalData = rawData
                finalExt = normalizedExt
            } else {
                guard let jpeg = transcodeImageData(rawData, to: .jpeg, jpegQuality: 0.85),
                      jpeg.count <= Self.maxImageBytes else {
                    return .oversized
                }
                finalData = jpeg
                finalExt = "jpg"
            }
        } else if rawData.count > Self.maxImageBytes {
            guard let jpeg = transcodeImageData(rawData, to: .jpeg, jpegQuality: 0.85),
                  jpeg.count <= Self.maxImageBytes else {
                return .oversized
            }
            finalData = jpeg
            finalExt = "jpg"
        } else if let png = transcodeImageData(rawData, to: .png), png.count <= Self.maxImageBytes {
            finalData = png
            finalExt = "png"
        } else if let jpeg = transcodeImageData(rawData, to: .jpeg, jpegQuality: 0.85),
                  jpeg.count <= Self.maxImageBytes {
            finalData = jpeg
            finalExt = "jpg"
        } else {
            return .oversized
        }

        guard finalData.count <= Self.maxImageBytes else {
            return .oversized
        }
        guard let info = makeThumbnailAndDimensions(from: finalData, maxPixelSize: 84) else {
            return .none
        }

        return .captured(ImagePayload(
            data: finalData,
            ext: finalExt,
            width: info.width,
            height: info.height,
            thumbnail: info.thumbnail
        ))
    }

    private func loadBoundedImagePayload(fromFileURL fileURL: URL, preferredExt: String) -> ImageExtractionResult {
        if let fileSize = try? fileURL.resourceValues(forKeys: [.fileSizeKey]).fileSize,
           fileSize > Self.maxReadableImageFileBytes {
            return .oversized
        }
        guard let rawData = try? Data(contentsOf: fileURL) else {
            return .none
        }
        return prepareBoundedImagePayload(rawData: rawData, preferredExt: preferredExt)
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
                    switch loadBoundedImagePayload(fromFileURL: fileURL, preferredExt: ext) {
                    case .captured(let payload):
                        saveCapturedImage(payload, sourceName: sourceName, customTitle: fileURL.lastPathComponent)
                        return true
                    case .oversized:
                        return true
                    case .none:
                        break
                    }
                    switch extractImage(from: pb) {
                    case .captured(let payload):
                        saveCapturedImage(payload, sourceName: sourceName, customTitle: fileURL.lastPathComponent)
                        return true
                    case .oversized:
                        return true
                    case .none:
                        break
                    }
                } else if isTempFile {
                    switch extractImage(from: pb) {
                    case .captured(let payload):
                        saveCapturedImage(payload, sourceName: sourceName, customTitle: fileURL.lastPathComponent)
                        return true
                    case .oversized:
                        return true
                    case .none:
                        break
                    }
                    switch loadBoundedImagePayload(fromFileURL: fileURL, preferredExt: ext) {
                    case .captured(let payload):
                        saveCapturedImage(payload, sourceName: sourceName, customTitle: fileURL.lastPathComponent)
                        return true
                    case .oversized:
                        return true
                    case .none:
                        break
                    }
                }
            }

            // Para arquivos não-imagem ou múltiplos arquivos, salva o texto real (ou caminhos completos)
            let joinedPaths = fileURLs.map { $0.path }.joined(separator: "\n")
            if let text = extractText(from: pb), !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                let candidate = (text == fileURLs.first?.lastPathComponent) ? joinedPaths : text
                if candidate.utf8.count <= Self.maxTextBytes {
                    upsertTextItem(candidate, sourceApp: sourceName)
                }
                return true
            } else if !joinedPaths.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                if joinedPaths.utf8.count <= Self.maxTextBytes {
                    upsertTextItem(joinedPaths, sourceApp: sourceName)
                }
                return true
            }
        }

        // 2. Extrai texto primeiro; só extrai imagem se não houver texto ou se for cópia de imagem
        let extractedText = extractText(from: pb)
        let hasText = extractedText != nil && !(extractedText!.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)

        if let text = extractedText, hasText {
            if isProbablyImageOnlyCopy(pb: pb, text: text) {
                switch extractImage(from: pb) {
                case .captured(let payload):
                    saveCapturedImage(payload, sourceName: sourceName)
                    return true
                case .oversized:
                    return true
                case .none:
                    break
                }
            }
            if text.utf8.count <= Self.maxTextBytes {
                upsertTextItem(text, sourceApp: sourceName)
            }
            return true
        }

        switch extractImage(from: pb) {
        case .captured(let payload):
            saveCapturedImage(payload, sourceName: sourceName)
            return true
        case .oversized:
            return true
        case .none:
            return false
        }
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
           rtfData.count <= Self.maxTextBytes,
           let attr = try? NSAttributedString(data: rtfData, options: [.documentType: NSAttributedString.DocumentType.rtf], documentAttributes: nil) {
            let plain = attr.string
            if !plain.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                return plain
            }
        }

        if let rtfdData = pb.data(forType: .rtfd),
           rtfdData.count <= Self.maxTextBytes,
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

    private static let orderedImagePasteboardTypes: [(NSPasteboard.PasteboardType, String)] = [
        (.png, "png"),
        (jpegPasteboardType, "jpg"),
        (NSPasteboard.PasteboardType("public.heic"), "heic"),
        (NSPasteboard.PasteboardType("public.heif"), "heif"),
        (NSPasteboard.PasteboardType("org.webp.webp"), "webp"),
        (NSPasteboard.PasteboardType("com.compuserve.gif"), "gif"),
        (.tiff, "tiff"),
        (NSPasteboard.PasteboardType("com.microsoft.bmp"), "bmp")
    ]

    private static let knownImagePasteboardTypes: Set<NSPasteboard.PasteboardType> = Set(
        orderedImagePasteboardTypes.map(\.0) + [NSPasteboard.PasteboardType("public.image")]
    )

    private func extractImage(from pb: NSPasteboard) -> ImageExtractionResult {
        let availableTypes = Set(pb.types ?? [])
        for (type, ext) in Self.orderedImagePasteboardTypes where availableTypes.contains(type) {
            if let data = pb.data(forType: type), !data.isEmpty {
                let result = prepareBoundedImagePayload(rawData: data, preferredExt: ext)
                switch result {
                case .captured, .oversized:
                    return result
                case .none:
                    continue
                }
            }
        }

        guard !availableTypes.isDisjoint(with: Self.knownImagePasteboardTypes),
              let img = NSImage(pasteboard: pb),
              let cgImg = img.cgImage(forProposedRect: nil, context: nil, hints: nil),
              let pngData = encodeCGImage(cgImg, to: .png) else {
            return .none
        }

        return prepareBoundedImagePayload(rawData: pngData, preferredExt: "png")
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
        _ payload: ImagePayload,
        sourceName: String,
        customTitle: String? = nil
    ) {
        let entryId = UUID()
        let fileName = "\(entryId.uuidString).\(payload.ext)"
        let fileURL = imagesDirURL.appendingPathComponent(fileName)
        let dataToWrite = payload.data

        persistenceQueue.async {
            try? dataToWrite.write(to: fileURL, options: .atomic)
        }

        let title = customTitle.map { "\($0) (\(payload.width)×\(payload.height) px)" } ?? "Imagem (\(payload.width)×\(payload.height) px)"
        let entry = ClipEntry(
            id: entryId,
            title: title,
            text: nil,
            imageFileName: fileName,
            imageWidth: payload.width,
            imageHeight: payload.height,
            thumbnail: payload.thumbnail,
            contentType: .image,
            sourceApp: sourceName,
            timestamp: .now,
            dominantColors: nil
        )
        items.insert(entry, at: 0)
        trimAndSave()

        if isOCREnabled {
            let targetId = entryId
            let ocrData = payload.data
            DispatchQueue.global(qos: .background).async { [weak self] in
                guard let ocr = Self.performVisionOCR(onImageData: ocrData), !ocr.isEmpty else { return }
                DispatchQueue.main.async {
                    MainActor.assumeIsolated {
                        guard let self = self,
                              let idx = self.items.firstIndex(where: { $0.id == targetId }) else { return }
                        self.items[idx].ocrText = ocr
                        self.scheduleSaveHistory()
                    }
                }
            }
        }
    }

    private func upsertTextItem(_ rawText: String, sourceApp: String) {
        let trimmed = rawText.trimmingCharacters(in: .newlines)
        guard !trimmed.isEmpty, rawText.utf8.count <= Self.maxTextBytes else { return }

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

    func copyToPasteboard(_ entry: ClipEntry, showNotification: Bool = true) {
        let pb = NSPasteboard.general

        if entry.contentType == .image, let fileName = entry.imageFileName {
            let fileURL = imagesDirURL.appendingPathComponent(fileName)
            persistenceQueue.sync {}
            guard let imageData = try? Data(contentsOf: fileURL), !imageData.isEmpty else {
                return
            }
            let isJPEG = fileName.lowercased().hasSuffix(".jpg") || fileName.lowercased().hasSuffix(".jpeg")
            let provider = LazyImagePasteboardProvider(imageData: imageData, isJPEG: isJPEG) { [weak self] finished in
                guard let self = self else { return }
                if self.activePasteboardProvider === finished {
                    self.activePasteboardProvider = nil
                }
            }
            let pbItem = NSPasteboardItem()
            let providedTypes: [NSPasteboard.PasteboardType] = isJPEG ? [jpegPasteboardType, .png, .tiff] : [.png, .tiff]
            pbItem.setDataProvider(provider, forTypes: providedTypes)
            pb.clearContents()
            activePasteboardProvider = provider
            pb.writeObjects([pbItem])
        } else if let text = entry.text {
            pb.clearContents()
            activePasteboardProvider = nil
            pb.setString(text, forType: .string)
        } else {
            return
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
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.01) {
            vUp.post(tap: .cghidEventTap)
            cmdUp.post(tap: .cghidEventTap)
        }
    }

    func togglePin(_ id: UUID) {
        guard let idx = items.firstIndex(where: { $0.id == id }) else { return }
        let entry = items[idx]

        // Se for um item fixado de amostra inicial e o usuário desafixar, dispensa-o definitivamente
        if (entry.isSample || isStarterSampleItem(entry)) && entry.isPinned {
            let removedFile = entry.imageFileName
            items.remove(at: idx)
            if let removedFile = removedFile {
                deleteImageFiles([removedFile])
            }
            if !currentHasActiveSampleItems() {
                UserDefaults.standard.set(true, forKey: "macclip_samples_dismissed")
            }
            showBanner("Amostra inicial dispensada")
            scheduleSaveHistory()
            return
        }

        items[idx].isPinned.toggle()
        let pinned = items[idx].isPinned
        showBanner(pinned ? "📌 Fixado no topo" : "Desafixado")
        scheduleSaveHistory()
    }

    func deleteItem(_ id: UUID) {
        let removedFiles = items.filter { $0.id == id }.compactMap(\.imageFileName)
        items.removeAll { $0.id == id }
        deleteImageFiles(removedFiles)
        if !currentHasActiveSampleItems() {
            UserDefaults.standard.set(true, forKey: "macclip_samples_dismissed")
        }
        scheduleSaveHistory()
    }

    func dismissAllSampleItems() {
        let removedFiles = items.filter { $0.isSample || isStarterSampleItem($0) }.compactMap(\.imageFileName)
        items.removeAll { $0.isSample || isStarterSampleItem($0) }
        deleteImageFiles(removedFiles)
        UserDefaults.standard.set(true, forKey: "macclip_samples_dismissed")
        showBanner("✓ Amostras iniciais dispensadas")
        scheduleSaveHistory()
    }

    func clearUnpinned() {
        let countBefore = items.count
        let removedFiles = items.filter { !$0.isPinned }.compactMap(\.imageFileName)
        items.removeAll { !$0.isPinned }
        deleteImageFiles(removedFiles)
        let removed = countBefore - items.count
        if items.isEmpty {
            showBanner("✓ Histórico limpo (0 itens)")
        } else {
            showBanner("✓ \(removed) itens removidos (\(items.count) fixados)")
        }
        scheduleSaveHistory()
    }

    func clearAll() {
        let removedFiles = items.compactMap(\.imageFileName)
        items.removeAll()
        deleteImageFiles(removedFiles)
        showBanner("✓ Histórico limpo (0 itens)")
        scheduleSaveHistory()
    }

    func showBanner(_ message: String) {
        guard isPanelVisible else { return }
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
            let maxUnpinned = max(0, 120 - pinned.count)
            let allUnpinned = items.filter { !$0.isPinned }
            let keptUnpinned = Array(allUnpinned.prefix(maxUnpinned))
            let evictedFiles = allUnpinned.dropFirst(maxUnpinned).compactMap(\.imageFileName)
            items = pinned + keptUnpinned
            deleteImageFiles(evictedFiles)
        }
        scheduleSaveHistory()
    }

    private func makePersistedSnapshot() -> [PersistedClipEntry] {
        items.prefix(120).map { entry in
            PersistedClipEntry(
                id: entry.id,
                title: entry.title,
                text: entry.text,
                pngBase64: nil,
                contentType: entry.contentType,
                sourceApp: entry.sourceApp,
                timestamp: entry.timestamp,
                isPinned: entry.isPinned,
                copyCount: entry.copyCount,
                isSample: entry.isSample || isStarterSampleItem(entry),
                ocrText: entry.ocrText,
                dominantColors: entry.dominantColors,
                imageFileName: entry.imageFileName,
                imageWidth: entry.imageWidth,
                imageHeight: entry.imageHeight
            )
        }
    }

    private func scheduleSaveHistory(immediate: Bool = false) {
        saveWorkItem?.cancel()
        let snapshot = makePersistedSnapshot()
        let url = storageURL
        let work = DispatchWorkItem {
            writePersistedSnapshot(snapshot, to: url)
        }
        saveWorkItem = work
        if immediate {
            persistenceQueue.async(execute: work)
        } else {
            persistenceQueue.asyncAfter(deadline: .now() + 0.5, execute: work)
        }
    }

    func flushPendingSave() {
        saveWorkItem?.cancel()
        saveWorkItem = nil
        let snapshot = makePersistedSnapshot()
        let url = storageURL
        persistenceQueue.sync {
            writePersistedSnapshot(snapshot, to: url)
        }
    }

    private func deleteImageFiles(_ fileNames: [String]) {
        guard !fileNames.isEmpty else { return }
        let dirURL = imagesDirURL
        persistenceQueue.async {
            let fm = FileManager.default
            for name in fileNames {
                try? fm.removeItem(at: dirURL.appendingPathComponent(name))
            }
        }
    }

    private func loadHistory() {
        guard let data = try? Data(contentsOf: storageURL),
              let decoded = try? JSONDecoder().decode([PersistedClipEntry].self, from: data) else {
            return
        }
        var didMigrate = false
        self.items = decoded.map { p in
            var imageFileName = p.imageFileName
            var imageWidth = p.imageWidth
            var imageHeight = p.imageHeight
            var thumbnail: NSImage? = nil

            if imageFileName == nil, let b64 = p.pngBase64, let raw = Data(base64Encoded: b64) {
                let ext = raw.starts(with: [0xFF, 0xD8]) ? "jpg" : "png"
                let fileName = "\(p.id.uuidString).\(ext)"
                let destURL = imagesDirURL.appendingPathComponent(fileName)
                if (try? raw.write(to: destURL, options: .atomic)) != nil {
                    imageFileName = fileName
                    didMigrate = true
                }
                if let info = makeThumbnailAndDimensions(from: raw, maxPixelSize: 84) {
                    thumbnail = info.thumbnail
                    imageWidth = info.width
                    imageHeight = info.height
                }
            } else if let fileName = imageFileName {
                let fileURL = imagesDirURL.appendingPathComponent(fileName)
                if let info = makeThumbnailAndDimensions(from: fileURL, maxPixelSize: 84) {
                    thumbnail = info.thumbnail
                    if imageWidth == nil { imageWidth = info.width }
                    if imageHeight == nil { imageHeight = info.height }
                }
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
                imageFileName: imageFileName,
                imageWidth: imageWidth,
                imageHeight: imageHeight,
                thumbnail: thumbnail,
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

        if didMigrate {
            scheduleSaveHistory(immediate: true)
        }
    }

    private func seedStarterItems() {
        UserDefaults.standard.set(true, forKey: "macclip_starter_seeded_v1")
        let sampleEntryId = UUID()
        let sampleFileName = "\(sampleEntryId.uuidString).png"
        let sampleImg = Self.createSampleBadgeImage()
        var sampleThumb: NSImage? = nil
        var savedFileName: String? = nil

        if let cgImg = sampleImg.cgImage(forProposedRect: nil, context: nil, hints: nil),
           let samplePng = encodeCGImage(cgImg, to: .png) {
            let destURL = imagesDirURL.appendingPathComponent(sampleFileName)
            if (try? samplePng.write(to: destURL, options: .atomic)) != nil {
                savedFileName = sampleFileName
            }
            sampleThumb = makeThumbnailAndDimensions(from: samplePng, maxPixelSize: 84)?.thumbnail
        }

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
                id: sampleEntryId,
                title: "Imagem Demo MacClip (Clique para colar a imagem direto no cursor)",
                text: nil,
                imageFileName: savedFileName,
                imageWidth: 320,
                imageHeight: 140,
                thumbnail: sampleThumb,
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
        scheduleSaveHistory(immediate: true)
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
                        ClipItemRowView(
                            item: item,
                            isInserted: manager.lastInsertedId == item.id,
                            isSampleItem: item.isSample || manager.isStarterSampleItem(item),
                            onPaste: { manager.pasteDirectlyAtCursor(item) },
                            onTogglePin: { manager.togglePin(item.id) },
                            onDelete: { manager.deleteItem(item.id) }
                        )
                    }
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
            }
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
}

private final class RowHoverState: ObservableObject {
    @Published var isHovered = false
}

private struct ClipItemRowView: View {
    let item: ClipEntry
    let isInserted: Bool
    let isSampleItem: Bool
    let onPaste: () -> Void
    let onTogglePin: () -> Void
    let onDelete: () -> Void

    @StateObject private var hoverState = RowHoverState()
    private var isHovered: Bool {
        get { hoverState.isHovered }
        nonmutating set { hoverState.isHovered = newValue }
    }

    var body: some View {
        let rowBg = isInserted
            ? Color.green.opacity(0.18)
            : (isHovered ? Color.white.opacity(0.10) : Color.white.opacity(0.03))
        let rowBorder = isInserted
            ? Color.green.opacity(0.5)
            : (isHovered ? Color(red: 0.22, green: 0.74, blue: 0.97).opacity(0.45) : Color.clear)

        HStack(spacing: 9) {
            Button(action: onPaste) {
                HStack(spacing: 9) {
                    thumbnailView
                    textInfoView
                    Spacer(minLength: 4)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            actionsView
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .background(RoundedRectangle(cornerRadius: 8).fill(rowBg))
        .overlay(RoundedRectangle(cornerRadius: 8).stroke(rowBorder, lineWidth: 1))
        .contentShape(Rectangle())
        .onTapGesture(perform: onPaste)
        .onHover { hovering in
            isHovered = hovering
        }
    }

    @ViewBuilder
    private var thumbnailView: some View {
        if item.contentType == .image, let thumb = item.thumbnail {
            Image(nsImage: thumb)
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

    private var textInfoView: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 4) {
                if item.isPinned {
                    Image(systemName: "pin.fill")
                        .font(.system(size: 9))
                        .foregroundStyle(.orange)
                }
                if isSampleItem {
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
                if item.contentType == .image, let w = item.imageWidth, let h = item.imageHeight {
                    Text("Imagem \(w)×\(h)")
                } else if let text = item.text {
                    Text("\(text.count) carac.")
                }
            }
            .font(.system(size: 10))
            .foregroundStyle(Color(white: 0.55))
            .lineLimit(1)
        }
    }

    private var actionsView: some View {
        let badgeBg = isInserted
            ? Color.green.opacity(0.85)
            : (isHovered ? Color(red: 0.05, green: 0.65, blue: 0.45) : Color.white.opacity(0.09))

        return HStack(spacing: 4) {
            if isHovered {
                Button(action: onTogglePin) {
                    Image(systemName: item.isPinned ? "pin.slash.fill" : "pin")
                        .font(.system(size: 10.5))
                        .foregroundStyle(item.isPinned ? .orange : Color(white: 0.75))
                        .frame(width: 22, height: 22)
                        .background(Color.white.opacity(0.08))
                        .clipShape(RoundedRectangle(cornerRadius: 5))
                }
                .buttonStyle(.plain)
                .help(isSampleItem && item.isPinned ? "Dispensar amostra inicial" : (item.isPinned ? "Desafixar" : "Fixar no topo"))

                Button(action: onDelete) {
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

            Button(action: onPaste) {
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
    private var popupPanel: FloatingClipPanel?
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
        let manager = PasteboardManager.shared
        updateMenuBarCount(manager.items.count)
        setupGlobalHotKeys()
        setupLaunchAtLogin()

        // Abre o pop-up na inicialização caso não tenha sido disparado em background nem configurado como minimizado
        let isBackground = CommandLine.arguments.contains("--background")
        if !isBackground && !manager.startMinimized {
            showPopupPanel(nearStatusItem: true)
        }
    }

    func applicationWillTerminate(_ notification: Notification) {
        PasteboardManager.shared.flushPendingSave()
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
                // Keep app running even if SMAppService registration fails in unsigned/dev builds
            }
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
        guard let button = statusItem?.button else { return }
        let newTitle = " \(count)"
        if button.title != newTitle {
            button.title = newTitle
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
            let ocrItem = NSMenuItem(title: "OCR em Imagens (Busca por Texto)", action: #selector(toggleOCRFromMenu), keyEquivalent: "")
            ocrItem.state = PasteboardManager.shared.isOCREnabled ? .on : .off
            menu.addItem(ocrItem)
            menu.addItem(NSMenuItem.separator())
            menu.addItem(NSMenuItem(title: "Ativar Permissão Auto-Colar...", action: #selector(openAccessibilitySettings), keyEquivalent: ""))
            menu.addItem(NSMenuItem(title: "Limpar Itens Não Fixados", action: #selector(clearUnpinnedFromMenu), keyEquivalent: ""))
            menu.addItem(NSMenuItem(title: "Limpar Todo o Histórico", action: #selector(clearAllFromMenu), keyEquivalent: ""))
            if PasteboardManager.shared.currentHasActiveSampleItems() {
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

    @objc private func toggleOCRFromMenu() {
        PasteboardManager.shared.isOCREnabled.toggle()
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

    @discardableResult
    private func ensureFloatingPanelLoaded() -> FloatingClipPanel {
        if let existing = popupPanel {
            return existing
        }
        let panelRect = NSRect(x: 0, y: 0, width: 400, height: 510)
        let panel = FloatingClipPanel(contentRect: panelRect)
        panel.level = PasteboardManager.shared.alwaysOnTop ? .floating : .normal
        let rootView = CompactPopupView(manager: PasteboardManager.shared)
        panel.contentView = NSHostingView(rootView: rootView)
        popupPanel = panel
        return panel
    }

    func updatePanelLevel(alwaysOnTop: Bool) {
        popupPanel?.level = alwaysOnTop ? .floating : .normal
    }

    func togglePopupPanel() {
        if popupPanel?.isVisible == true {
            hidePopupPanel()
        } else {
            showPopupPanel(nearStatusItem: true)
        }
    }

    func showPopupPanel(nearStatusItem: Bool) {
        let panel = ensureFloatingPanelLoaded()
        PasteboardManager.shared.setPanelVisible(true)

        if !hasPositionedInitially || nearStatusItem {
            if let buttonWindow = statusItem.button?.window {
                let buttonFrame = buttonWindow.frame
                let x = max(16, min(buttonFrame.midX - panel.frame.width / 2, (NSScreen.main?.visibleFrame.maxX ?? 1200) - panel.frame.width - 16))
                let y = buttonFrame.minY - panel.frame.height - 6
                panel.setFrameOrigin(NSPoint(x: x, y: y))
                hasPositionedInitially = true
            } else if let screen = NSScreen.main {
                let visible = screen.visibleFrame
                let x = visible.maxX - panel.frame.width - 24
                let y = visible.maxY - panel.frame.height - 16
                panel.setFrameOrigin(NSPoint(x: x, y: y))
                hasPositionedInitially = true
            }
        }
        panel.orderFrontRegardless()
        syncOutsideClickMonitoring()
    }

    func hidePopupPanel() {
        stopOutsideClickMonitoring()
        PasteboardManager.shared.setPanelVisible(false)
        popupPanel?.orderOut(nil)
    }

    func syncOutsideClickMonitoring() {
        if popupPanel?.isVisible == true && !PasteboardManager.shared.keepPopupOpenAfterPaste {
            startOutsideClickMonitoring()
        } else {
            stopOutsideClickMonitoring()
        }
    }

    func startOutsideClickMonitoring() {
        stopOutsideClickMonitoring()

        outsideClickGlobalMonitor = NSEvent.addGlobalMonitorForEvents(
            matching: [.leftMouseDown, .rightMouseDown, .otherMouseDown]
        ) { [weak self] _ in
            guard let self = self, let panel = self.popupPanel, panel.isVisible else { return }
            let mouseLoc = NSEvent.mouseLocation
            if panel.frame.contains(mouseLoc) {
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
            guard let self = self, let panel = self.popupPanel, panel.isVisible else { return event }
            if event.window === panel {
                return event
            }
            let mouseLoc = NSEvent.mouseLocation
            if panel.frame.contains(mouseLoc) {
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
        popupPanel?.makeFirstResponder(nil)
        popupPanel?.resignKey()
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
