import type {ClipboardItem} from './clipboard-engine';

function encodeSvgDataUri(svgString: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svgString.trim())}`;
}

export const SAMPLE_IMAGE_WIREFRAME = encodeSvgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540">
  <defs>
    <linearGradient id="bg1" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0B1120"/>
      <stop offset="100%" stop-color="#1E293B"/>
    </linearGradient>
    <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#334155" stroke-width="0.6" stroke-opacity="0.5"/>
    </pattern>
  </defs>
  <rect width="960" height="540" fill="url(#bg1)"/>
  <rect width="960" height="540" fill="url(#grid)"/>
  <!-- macOS Window Frame -->
  <rect x="70" y="48" width="820" height="444" rx="14" fill="#0F172A" stroke="#38BDF8" stroke-opacity="0.45" stroke-width="1.5"/>
  <rect x="70" y="48" width="820" height="38" rx="14" fill="#1E293B"/>
  <circle cx="96" cy="67" r="6" fill="#EF4444"/>
  <circle cx="116" cy="67" r="6" fill="#F59E0B"/>
  <circle cx="136" cy="67" r="6" fill="#10B981"/>
  <text x="480" y="72" text-anchor="middle" fill="#94A3B8" font-family="monospace" font-size="13">DesignSystem_macOS_Sequoia_v2.fig</text>
  <!-- Sidebar -->
  <rect x="70" y="86" width="190" height="406" fill="#111827" stroke="#1E293B" stroke-width="1"/>
  <rect x="90" y="112" width="140" height="16" rx="4" fill="#38BDF8" fill-opacity="0.2"/>
  <rect x="90" y="144" width="110" height="12" rx="3" fill="#334155"/>
  <rect x="90" y="170" width="125" height="12" rx="3" fill="#334155"/>
  <rect x="90" y="196" width="95" height="12" rx="3" fill="#334155"/>
  <!-- Main Analytics Cards -->
  <rect x="288" y="112" width="270" height="150" rx="10" fill="#1E293B" stroke="#334155"/>
  <text x="310" y="144" fill="#94A3B8" font-family="sans-serif" font-size="12">LATÊNCIA P99 CLUSTER</text>
  <text x="310" y="186" fill="#F8FAFC" font-family="monospace" font-weight="bold" font-size="32">14.2 ms</text>
  <polyline points="310,235 350,218 390,224 430,198 470,205 510,175 535,168" fill="none" stroke="#38BDF8" stroke-width="3" stroke-linecap="round"/>
  <rect x="582" y="112" width="280" height="150" rx="10" fill="#1E293B" stroke="#334155"/>
  <text x="604" y="144" fill="#94A3B8" font-family="sans-serif" font-size="12">TAXA DE CACHE HIT</text>
  <text x="604" y="186" fill="#34D399" font-family="monospace" font-weight="bold" font-size="32">99.42%</text>
  <rect x="604" y="218" width="236" height="10" rx="5" fill="#0F172A"/>
  <rect x="604" y="218" width="222" height="10" rx="5" fill="#10B981"/>
  <!-- Bottom Timeline -->
  <rect x="288" y="284" width="574" height="178" rx="10" fill="#1E293B" stroke="#334155"/>
  <text x="312" y="318" fill="#E2E8F0" font-family="monospace" font-size="14">NSPasteboard.general.changeCount — Monitoramento Ativo</text>
  <rect x="312" y="340" width="520" height="18" rx="4" fill="#0F172A"/>
  <rect x="312" y="340" width="380" height="18" rx="4" fill="#0284C7"/>
  <rect x="312" y="374" width="520" height="18" rx="4" fill="#0F172A"/>
  <rect x="312" y="374" width="445" height="18" rx="4" fill="#6366F1"/>
  <rect x="312" y="408" width="520" height="18" rx="4" fill="#0F172A"/>
  <rect x="312" y="408" width="290" height="18" rx="4" fill="#14B8A6"/>
</svg>
`);

export const SAMPLE_IMAGE_ARCHITECTURE = encodeSvgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1E293B"/>
      <stop offset="60%" stop-color="#334155"/>
      <stop offset="100%" stop-color="#D97706"/>
    </linearGradient>
  </defs>
  <rect width="800" height="600" fill="url(#sky)"/>
  <circle cx="580" cy="190" r="74" fill="#F59E0B" fill-opacity="0.85"/>
  <!-- Brutalist Concrete Pavilion Geometry -->
  <polygon points="80,520 80,220 460,160 460,520" fill="#1E293B"/>
  <polygon points="460,160 710,240 710,520 460,520" fill="#0F172A"/>
  <!-- Recessed Windows -->
  <rect x="130" y="250" width="85" height="190" fill="#F59E0B" fill-opacity="0.35"/>
  <rect x="245" y="235" width="85" height="205" fill="#F59E0B" fill-opacity="0.5"/>
  <rect x="360" y="220" width="70" height="220" fill="#38BDF8" fill-opacity="0.4"/>
  <!-- Cantilevered Roof Slab -->
  <polygon points="40,210 475,135 750,225 460,175" fill="#475569"/>
  <rect x="0" y="510" width="800" height="90" fill="#090D16"/>
  <text x="48" y="562" fill="#94A3B8" font-family="monospace" font-size="14">PAVILHÃO CONCRETO BRUTALISTA — ESTUDO DE LUZ SOLAR 17H40</text>
</svg>
`);

export const SAMPLE_IMAGE_COLOR_PALETTE = encodeSvgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 480" width="720" height="480">
  <rect width="720" height="480" fill="#090D16"/>
  <rect x="36" y="36" width="150" height="340" rx="12" fill="#0F172A" stroke="#334155"/>
  <text x="54" y="346" fill="#F8FAFC" font-family="monospace" font-size="15">#0F172A</text>
  <rect x="202" y="36" width="150" height="340" rx="12" fill="#1E293B" stroke="#475569"/>
  <text x="220" y="346" fill="#F8FAFC" font-family="monospace" font-size="15">#1E293B</text>
  <rect x="368" y="36" width="150" height="340" rx="12" fill="#0284C7"/>
  <text x="386" y="346" fill="#F8FAFC" font-family="monospace" font-size="15">#0284C7</text>
  <rect x="534" y="36" width="150" height="340" rx="12" fill="#10B981"/>
  <text x="552" y="346" fill="#090D16" font-family="monospace" font-weight="bold" font-size="15">#10B981</text>
  <text x="36" y="430" fill="#94A3B8" font-family="monospace" font-size="16">PALETA DE TOKENS — SISTEMA DE DESIGN MACOS DARK</text>
</svg>
`);

const BASE_TIME = 1792938000000;

export const INITIAL_CLIPBOARD_ITEMS: ClipboardItem[] = [
  {
    id: 'clip_seed_1',
    type: 'image',
    title: 'Wireframe Sistema de Design macOS Sequoia (1920×1080)',
    content: SAMPLE_IMAGE_WIREFRAME,
    sourceApp: 'CleanShot X',
    createdAt: BASE_TIME - 120 * 1000,
    lastCopiedAt: BASE_TIME - 120 * 1000,
    copyCount: 4,
    pinned: true,
    imageMeta: {
      width: 1920,
      height: 1080,
      format: 'PNG / Vetor',
      sizeBytes: 428400,
      dominantColors: ['#0F172A', '#1E293B', '#38BDF8', '#10B981'],
      ocrText: 'DesignSystem_macOS_Sequoia_v2.fig LATÊNCIA P99 CLUSTER 14.2 ms TAXA DE CACHE HIT 99.42% NSPasteboard.general.changeCount',
    },
    tags: ['UI', 'Screenshot', 'Figma'],
  },
  {
    id: 'clip_seed_2',
    type: 'code',
    title: 'Monitoramento Nativo NSPasteboard em Swift (macOS MenuBarExtra)',
    content: `import AppKit
import SwiftUI

final class ClipboardMonitor: ObservableObject {
    @Published var history: [String] = []
    private var lastChangeCount = NSPasteboard.general.changeCount

    func pollPasteboard() {
        let board = NSPasteboard.general
        guard board.changeCount != lastChangeCount else { return }
        lastChangeCount = board.changeCount
        if let copiedString = board.string(forType: .string) {
            history.insert(copiedString, at: 0)
        }
    }
}`,
    sourceApp: 'Xcode',
    createdAt: BASE_TIME - 420 * 1000,
    lastCopiedAt: BASE_TIME - 300 * 1000,
    copyCount: 7,
    pinned: true,
    charCount: 472,
    lineCount: 16,
    language: 'Swift',
    tags: ['Swift', 'NSPasteboard', 'macOS'],
  },
  {
    id: 'clip_seed_3',
    type: 'image',
    title: 'Estudo Arquitetônico Pavilhão Brutalista Luz Solar (1600×1200)',
    content: SAMPLE_IMAGE_ARCHITECTURE,
    sourceApp: 'Figma',
    createdAt: BASE_TIME - 960 * 1000,
    lastCopiedAt: BASE_TIME - 840 * 1000,
    copyCount: 2,
    pinned: false,
    imageMeta: {
      width: 1600,
      height: 1200,
      format: 'PNG',
      sizeBytes: 684200,
      dominantColors: ['#1E293B', '#D97706', '#F59E0B', '#38BDF8'],
      ocrText: 'PAVILHÃO CONCRETO BRUTALISTA ESTUDO DE LUZ SOLAR 17H40',
    },
    tags: ['Arquitetura', 'Referência', 'Render'],
  },
  {
    id: 'clip_seed_4',
    type: 'code',
    title: 'Consulta PostgreSQL — Análise de Índices e Bloat de Tabelas',
    content: `SELECT
  schemaname,
  relname AS table_name,
  indexrelname AS index_name,
  idx_scan AS scans_count,
  pg_size_pretty(pg_relation_size(indexrelid)) AS index_size
FROM pg_stat_user_indexes
WHERE schemaname = 'public'
ORDER BY pg_relation_size(indexrelid) DESC
LIMIT 15;`,
    sourceApp: 'TablePlus',
    createdAt: BASE_TIME - 1800 * 1000,
    lastCopiedAt: BASE_TIME - 1500 * 1000,
    copyCount: 5,
    pinned: false,
    charCount: 284,
    lineCount: 10,
    language: 'SQL',
    tags: ['PostgreSQL', 'Performance', 'SQL'],
  },
  {
    id: 'clip_seed_5',
    type: 'image',
    title: 'Guia de Tokens de Cor — Paleta macOS Dark Slate (1440×960)',
    content: SAMPLE_IMAGE_COLOR_PALETTE,
    sourceApp: 'Preview',
    createdAt: BASE_TIME - 2700 * 1000,
    lastCopiedAt: BASE_TIME - 2400 * 1000,
    copyCount: 3,
    pinned: false,
    imageMeta: {
      width: 1440,
      height: 960,
      format: 'SVG / PNG',
      sizeBytes: 194560,
      dominantColors: ['#0F172A', '#1E293B', '#0284C7', '#10B981'],
      ocrText: '#0F172A #1E293B #0284C7 #10B981 PALETA DE TOKENS SISTEMA DE DESIGN MACOS DARK',
    },
    tags: ['Paleta', 'Design Tokens', 'Cores'],
  },
  {
    id: 'clip_seed_6',
    type: 'color',
    title: 'Azul Destaque Primário (Sky 600 — Ações MacClip)',
    content: '#0284C7',
    sourceApp: 'Digital Color Meter',
    createdAt: BASE_TIME - 3600 * 1000,
    lastCopiedAt: BASE_TIME - 3600 * 1000,
    copyCount: 6,
    pinned: false,
    charCount: 7,
    lineCount: 1,
    tags: ['Hex', 'Token', 'UI'],
  },
  {
    id: 'clip_seed_7',
    type: 'url',
    title: 'Documentação Oficial Apple — NSPasteboard AppKit Framework',
    content: 'https://developer.apple.com/documentation/appkit/nspasteboard',
    sourceApp: 'Safari',
    createdAt: BASE_TIME - 5400 * 1000,
    lastCopiedAt: BASE_TIME - 5100 * 1000,
    copyCount: 2,
    pinned: false,
    charCount: 61,
    lineCount: 1,
    tags: ['Apple Docs', 'AppKit', 'URL'],
  },
  {
    id: 'clip_seed_8',
    type: 'text',
    title: 'Notas de Arquitetura v2.4 — Sincronização Local, OCR e Busca Fuzzy no macOS',
    content: `Resumo Executivo da Arquitetura MacClip (Sprint 14 — macOS Sequoia):

1. Motor de Busca Fuzzy Subsequencial:
A latência média de filtragem foi reduzida para menos de 1.8 ms em listas locais com até 2.500 recortes armazenados. O indexador avalia simultaneamente o título do recorte, o aplicativo de origem no macOS, o conteúdo textual bruto e os metadados extraídos de imagens sem bloquear a thread principal da interface.

2. Pipeline de Imagens e Reconhecimento Live Text (OCR):
Todas as capturas provenientes do CleanShot X, Figma e Preview preservam suas dimensões originais em pixels, tamanho em bytes e paleta hexadecimal dominante. O texto contido em diagramas e wireframes permanece indexado para consulta imediata via Cmd+F ou através da janela flutuante compacta Cmd+K.

3. Privacidade e Proteção da Área de Transferência:
Eventos gerados por gerenciadores de senhas como 1Password, Bitwarden e Acesso às Chaves (Keychain Access) são interceptados e descartados automaticamente antes da persistência local, seguindo o padrão de segurança do Maccy no macOS.`,
    sourceApp: 'Linear',
    createdAt: BASE_TIME - 7200 * 1000,
    lastCopiedAt: BASE_TIME - 7000 * 1000,
    copyCount: 3,
    pinned: false,
    charCount: 1034,
    lineCount: 11,
    tags: ['Arquitetura', 'Release', 'Notas'],
  },
  {
    id: 'clip_seed_9',
    type: 'code',
    title: 'Configuração JSON de Atalhos Globais Maccy / MacClip',
    content: `{"hotkeyPopup":"Command+Shift+C","maxHistoryItems":250,"ignoreConfidentialApps":true,"pasteAutomatically":true,"fuzzySearchMode":"subsequence"}`,
    sourceApp: 'Warp',
    createdAt: BASE_TIME - 10800 * 1000,
    lastCopiedAt: BASE_TIME - 10200 * 1000,
    copyCount: 2,
    pinned: false,
    charCount: 144,
    lineCount: 1,
    language: 'JSON',
    tags: ['Config', 'JSON', 'Atalhos'],
  },
];

export const DEFAULT_IGNORED_APPS = [
  '1Password',
  'Acesso às Chaves (Keychain Access)',
  'Bitwarden',
  'KeePassXC',
];

export const NATIVE_SWIFT_MACCY_CODE = `// MacClipApp.swift — Utilitário Nativo macOS (Swift 6 + MenuBarExtra)
// Colagem direta na posição do cursor do mouse/teclado ao clicar em texto ou imagem
// Compile no macOS com: swiftc -parse-as-library MacClipApp.swift -o MacClip && ./MacClip

import SwiftUI
import AppKit

struct ClipEntry: Identifiable, Equatable {
    let id = UUID()
    let text: String?
    let image: NSImage?
    let timestamp: Date
    var isPinned: Bool = false
}

@MainActor
final class PasteboardManager: ObservableObject {
    @Published var items: [ClipEntry] = []
    @Published var searchQuery: String = ""
    @Published var autoPasteAtCursor: Bool = true
    private var lastChangeCount = NSPasteboard.general.changeCount
    private var timer: Timer?

    init() {
        // Monitora clipboard a cada 0.4s em segundo plano no macOS
        timer = Timer.scheduledTimer(withTimeInterval: 0.4, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.checkPasteboard() }
        }
        setupGlobalShortcut()
    }

    func setupGlobalShortcut() {
        // Monitora atalho global Option + V para focar o MacClip em qualquer aplicativo
        NSEvent.addGlobalMonitorForEvents(matching: .keyDown) { event in
            if event.modifierFlags.contains(.option) && event.keyCode == 9 { // 'v'
                NSApp.activate(ignoringOtherApps: true)
            }
        }
    }

    var filteredItems: [ClipEntry] {
        let sorted = items.sorted {
            if $0.isPinned != $1.isPinned { return $0.isPinned && !$1.isPinned }
            return $0.timestamp > $1.timestamp
        }
        guard !searchQuery.trimmingCharacters(in: .whitespaces).isEmpty else { return sorted }
        return sorted.filter { entry in
            (entry.text ?? "Imagem").localizedCaseInsensitiveContains(searchQuery)
        }
    }

    func checkPasteboard() {
        let pb = NSPasteboard.general
        guard pb.changeCount != lastChangeCount else { return }
        lastChangeCount = pb.changeCount

        if let img = NSImage(pasteboard: pb) {
            items.insert(ClipEntry(text: nil, image: img, timestamp: .now), at: 0)
        } else if let str = pb.string(forType: .string), !str.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            items.removeAll { $0.text == str && !$0.isPinned }
            items.insert(ClipEntry(text: str, image: nil, timestamp: .now), at: 0)
        }
    }

    func copyToPasteboard(_ entry: ClipEntry) {
        let pb = NSPasteboard.general
        pb.clearContents()
        if let img = entry.image {
            pb.writeObjects([img])
            if let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff), let png = rep.representation(using: .png, properties: [:]) {
                pb.setData(png, forType: .png)
            }
        } else if let text = entry.text {
            pb.setString(text, forType: .string)
        }
        lastChangeCount = pb.changeCount
    }

    /// Insere diretamente o item (texto ou imagem) onde está o cursor do mouse/aplicativo ativo
    func pasteDirectlyAtCursor(_ entry: ClipEntry) {
        copyToPasteboard(entry)

        // Se auto-paste estiver ativo, simula Cmd+V imediatamente no aplicativo em foco
        if autoPasteAtCursor {
            // Esconde temporariamente a janela para devolver foco ao app onde o cursor está
            NSApp.hide(nil)

            DispatchQueue.main.asyncAfter(deadline: .now() + 0.08) {
                let src = CGEventSource(stateID: .combinedSessionState)
                let vKey: CGKeyCode = 9 // ANSI 'v'
                let down = CGEvent(keyboardEventSource: src, virtualKey: vKey, keyDown: true)
                down?.flags = .maskCommand
                let up = CGEvent(keyboardEventSource: src, virtualKey: vKey, keyDown: false)
                up?.flags = .maskCommand
                down?.post(tap: .cghidEventTap)
                up?.post(tap: .cghidEventTap)
            }
        }
    }
}

@main
struct MacClipNativeApp: App {
    @StateObject private var manager = PasteboardManager()

    var body: some Scene {
        MenuBarExtra("MacClip", systemImage: "paperclip") {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text("MacClip — Inserção Direta no Cursor")
                        .font(.headline)
                    Spacer()
                    Toggle("Auto-Colar", isOn: $manager.autoPasteAtCursor)
                        .toggleStyle(.switch)
                        .controlSize(.mini)
                }
                Text("Clique em qualquer item (texto ou imagem) para colar diretamente onde está o cursor.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)

                TextField("Buscar no histórico (Cmd+F)...", text: $manager.searchQuery)
                    .textFieldStyle(.roundedBorder)

                Divider()

                if manager.filteredItems.isEmpty {
                    Text("Nenhum item copiado ainda.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .padding(.vertical, 8)
                } else {
                    ForEach(Array(manager.filteredItems.prefix(9).enumerated()), id: \\.element.id) { index, item in
                        Button {
                            // Colagem direta no cursor ao clicar
                            manager.pasteDirectlyAtCursor(item)
                        } label: {
                            HStack {
                                if let img = item.image {
                                    Image(nsImage: img)
                                        .resizable()
                                        .scaledToFit()
                                        .frame(width: 28, height: 20)
                                        .cornerRadius(3)
                                } else {
                                    Image(systemName: "doc.text")
                                        .foregroundStyle(.blue)
                                }
                                Text(item.text ?? "Imagem (\\(Int(item.image?.size.width ?? 0))×\\(Int(item.image?.size.height ?? 0)))")
                                    .lineLimit(1)
                                Spacer()
                                if item.isPinned {
                                    Image(systemName: "pin.fill")
                                        .foregroundStyle(.orange)
                                        .font(.caption2)
                                }
                                Text("⌘\\(index + 1)")
                                    .font(.caption.monospacedDigit())
                                    .foregroundStyle(.secondary)
                            }
                        }
                        .buttonStyle(.plain)
                        .keyboardShortcut(KeyEquivalent(Character("\\(index + 1)")), modifiers: .command)
                    }
                }

                Divider()
                HStack {
                    Button("Limpar Histórico") { manager.items.removeAll { !$0.isPinned } }
                    Spacer()
                    Button("Sair") { NSApplication.shared.terminate(nil) }
                }
            }
            .padding(10)
            .frame(width: 400)
        }
        .menuBarExtraStyle(.window)
    }
}`;

