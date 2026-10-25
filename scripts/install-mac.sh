#!/usr/bin/env bash
set -e

echo "=========================================================="
echo "  Instalador Nativo MacClip para macOS (MenuBarExtra)"
echo "  Inspirado no Windows + V e no Maccy"
echo "=========================================================="

if [[ "$(uname)" != "Darwin" ]]; then
  echo "Aviso: Este script de compilacao Swift requer o sistema operacional macOS (Darwin)."
  exit 1
fi

if ! command -v swiftc >/dev/null 2>&1; then
  echo "Erro: 'swiftc' nao encontrado. Instale o Xcode Command Line Tools executando:"
  echo "  xcode-select --install"
  exit 1
fi

BUILD_DIR="build/MacClip.app/Contents"
mkdir -p "$BUILD_DIR/MacOS"
mkdir -p "$BUILD_DIR/Resources"

cat << 'EOF' > /tmp/MacClipApp.swift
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
    private var lastChangeCount = NSPasteboard.general.changeCount
    private var timer: Timer?

    init() {
        timer = Timer.scheduledTimer(withTimeInterval: 0.45, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.checkPasteboard() }
        }
    }

    var filteredItems: [ClipEntry] {
        let sorted = items.sorted {
            if $0.isPinned != $1.isPinned { return $0.isPinned && !$1.isPinned }
            return $0.timestamp > $1.timestamp
        }
        guard !searchQuery.trimmingCharacters(in: .whitespaces).isEmpty else {
            return sorted
        }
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
        } else if let text = entry.text {
            pb.setString(text, forType: .string)
        }
        lastChangeCount = pb.changeCount
    }
}

@main
struct MacClipNativeApp: App {
    @StateObject private var manager = PasteboardManager()

    var body: some Scene {
        MenuBarExtra("MacClip", systemImage: "paperclip") {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text("MacClip — Histórico (Estilo Win+V / Maccy)")
                        .font(.headline)
                    Spacer()
                    Text("\(manager.items.count) itens")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                TextField("Buscar no histórico (Cmd+F)...", text: $manager.searchQuery)
                    .textFieldStyle(.roundedBorder)
                Divider()
                if manager.filteredItems.isEmpty {
                    Text("Copie qualquer texto ou imagem (Cmd+C) para iniciar.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .padding(.vertical, 8)
                } else {
                    ForEach(Array(manager.filteredItems.prefix(9).enumerated()), id: \.element.id) { index, item in
                        HStack {
                            Button {
                                manager.copyToPasteboard(item)
                            } label: {
                                HStack {
                                    if let img = item.image {
                                        Image(nsImage: img)
                                            .resizable()
                                            .scaledToFit()
                                            .frame(width: 28, height: 20)
                                    }
                                    Text(item.text ?? "Imagem (\(Int(item.image?.size.width ?? 0))×\(Int(item.image?.size.height ?? 0)))")
                                        .lineLimit(1)
                                    Spacer()
                                    Text("⌘\(index + 1)")
                                        .font(.caption.monospacedDigit())
                                        .foregroundStyle(.secondary)
                                }
                            }
                            .buttonStyle(.plain)
                            .keyboardShortcut(KeyEquivalent(Character("\(index + 1)")), modifiers: .command)
                        }
                    }
                }
                Divider()
                HStack {
                    Button("Limpar Não Fixados") {
                        manager.items.removeAll { !$0.isPinned }
                    }
                    Spacer()
                    Button("Sair") {
                        NSApplication.shared.terminate(nil)
                    }
                }
            }
            .padding(12)
            .frame(width: 400)
        }
        .menuBarExtraStyle(.window)
    }
}
EOF

cat << 'EOF' > "$BUILD_DIR/Info.plist"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleExecutable</key>
    <string>MacClip</string>
    <key>CFBundleIdentifier</key>
    <string>com.macclip.clipboard</string>
    <key>CFBundleName</key>
    <string>MacClip</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleShortVersionString</key>
    <string>2.4</string>
    <key>LSMinimumSystemVersion</key>
    <string>13.0</string>
    <key>LSUIElement</key>
    <true/>
</dict>
</plist>
EOF

echo "Compilando binario nativo MacClip com swiftc..."
swiftc -parse-as-library /tmp/MacClipApp.swift -o "$BUILD_DIR/MacOS/MacClip"

if [[ -w "/Applications" ]]; then
  rm -rf "/Applications/MacClip.app"
  cp -R "build/MacClip.app" "/Applications/MacClip.app"
  echo "✅ MacClip.app instalado com sucesso em /Applications/MacClip.app!"
  echo "Abra pelo Spotlight (Cmd + Espaco -> MacClip) ou execute: open /Applications/MacClip.app"
else
  echo "✅ Pacote gerado em: $(pwd)/build/MacClip.app"
  echo "Arraste build/MacClip.app para a sua pasta /Applications."
fi
