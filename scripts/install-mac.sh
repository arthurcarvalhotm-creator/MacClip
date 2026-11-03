#!/usr/bin/env bash
set -e

echo "=========================================================="
echo "  Instalador Nativo MacClip para macOS"
echo "  Pop-up Reduzido Flutuante + Barra de Tarefas + 1-Clique"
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

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
SWIFT_SRC="$PROJECT_ROOT/native/MacClipApp.swift"
STANDALONE_DIR="$(cd "$PROJECT_ROOT/.." && pwd)/MacClip-darwin-x64"

# Mantem apenas UM pacote .app canonico para evitar conflito de CDHash/caminho no TCC (Acessibilidade) do macOS
rm -rf "$PROJECT_ROOT/build"

mkdir -p "$PROJECT_ROOT/build"
TARGET_APP="$PROJECT_ROOT/build/MacClip.app"

BUILD_DIR="$TARGET_APP/Contents"
rm -rf "$TARGET_APP"
mkdir -p "$BUILD_DIR/MacOS"
mkdir -p "$BUILD_DIR/Resources"

cat << 'EOF' > "$BUILD_DIR/Info.plist"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleDevelopmentRegion</key>
    <string>pt-BR</string>
    <key>CFBundleExecutable</key>
    <string>MacClip</string>
    <key>CFBundleIdentifier</key>
    <string>com.macclip.clipboard</string>
    <key>CFBundleInfoDictionaryVersion</key>
    <string>6.0</string>
    <key>CFBundleName</key>
    <string>MacClip</string>
    <key>CFBundleDisplayName</key>
    <string>MacClip</string>
    <key>CFBundleIconFile</key>
    <string>AppIcon</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleShortVersionString</key>
    <string>2.5.2</string>
    <key>CFBundleVersion</key>
    <string>252</string>
    <key>LSMinimumSystemVersion</key>
    <string>13.0</string>
    <key>LSUIElement</key>
    <true/>
    <key>LSMultipleInstancesProhibited</key>
    <true/>
    <key>NSHighResolutionCapable</key>
    <true/>
    <key>NSServices</key>
    <array>
        <dict>
            <key>NSMenuItem</key>
            <dict>
                <key>default</key>
                <string>Abrir MacClip</string>
            </dict>
            <key>NSMessage</key>
            <string>toggleMacClipFromService</string>
            <key>NSPortName</key>
            <string>MacClip</string>
            <key>NSKeyEquivalent</key>
            <dict>
                <key>default</key>
                <string>v</string>
            </dict>
        </dict>
    </array>
</dict>
</plist>
EOF

printf "APPL????" > "$BUILD_DIR/PkgInfo"

if [[ -f "$PROJECT_ROOT/native/AppIcon.icns" ]]; then
  cp "$PROJECT_ROOT/native/AppIcon.icns" "$BUILD_DIR/Resources/AppIcon.icns"
fi

echo "Compilando binario nativo MacClip com swiftc..."
mkdir -p /tmp/swift-module-cache
swiftc \
  -module-cache-path /tmp/swift-module-cache \
  -swift-version 5 \
  -O \
  -parse-as-library \
  "$SWIFT_SRC" \
  -o "$BUILD_DIR/MacOS/MacClip"

chmod +x "$BUILD_DIR/MacOS/MacClip"

if command -v codesign >/dev/null 2>&1; then
  codesign --force --deep --sign - --identifier "com.macclip.clipboard" "$TARGET_APP" >/dev/null 2>&1 || true
fi

LSREGISTER="/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"

TARGET_INSTALL=""
if [[ -w "/Applications" ]]; then
  rm -rf "/Applications/MacClip.app" 2>/dev/null || true
  cp -R "$TARGET_APP" "/Applications/MacClip.app" 2>/dev/null || true
  TARGET_INSTALL="/Applications/MacClip.app"
elif [[ -w "/Applications/MacClip.app" ]]; then
  cp -R "$TARGET_APP/" "/Applications/MacClip.app/" 2>/dev/null || true
  TARGET_INSTALL="/Applications/MacClip.app"
elif [[ ! -d "/Applications/MacClip.app" ]] && { [[ -d "$HOME/Applications" && -w "$HOME/Applications" ]] || mkdir -p "$HOME/Applications" 2>/dev/null; } && [[ -w "$HOME/Applications" ]]; then
  rm -rf "$HOME/Applications/MacClip.app" 2>/dev/null || true
  cp -R "$TARGET_APP" "$HOME/Applications/MacClip.app" 2>/dev/null || true
  TARGET_INSTALL="$HOME/Applications/MacClip.app"
fi

if [[ -n "$TARGET_INSTALL" && -d "$TARGET_INSTALL" ]]; then
  if command -v codesign >/dev/null 2>&1; then
    codesign --force --deep --sign - --identifier "com.macclip.clipboard" "$TARGET_INSTALL" >/dev/null 2>&1 || true
  fi
  if [[ -x "$LSREGISTER" ]]; then
    "$LSREGISTER" -u "$TARGET_APP" >/dev/null 2>&1 || true
    "$LSREGISTER" -f "$TARGET_INSTALL" >/dev/null 2>&1 || true
  fi
  echo "✅ Instalado em $TARGET_INSTALL"
else
  if [[ -x "$LSREGISTER" ]]; then
    "$LSREGISTER" -f "$TARGET_APP" >/dev/null 2>&1 || true
  fi
fi

# Mantem pasta standalone externa sincronizada caso esteja presente no ambiente de desenvolvimento
if [[ -d "$STANDALONE_DIR" || -d "$(dirname "$STANDALONE_DIR")" ]]; then
  mkdir -p "$STANDALONE_DIR" 2>/dev/null || true
  rm -rf "$STANDALONE_DIR/MacClip.app" 2>/dev/null || true
  cp -R "$TARGET_APP" "$STANDALONE_DIR/MacClip.app" 2>/dev/null || true
  if command -v codesign >/dev/null 2>&1; then
    codesign --force --deep --sign - --identifier "com.macclip.clipboard" "$STANDALONE_DIR/MacClip.app" >/dev/null 2>&1 || true
  fi
  if [[ -x "$LSREGISTER" && -d "/Applications/MacClip.app" ]]; then
    "$LSREGISTER" -u "$STANDALONE_DIR/MacClip.app" >/dev/null 2>&1 || true
  fi
fi

# Configura inicializacao automatica com o macOS em segundo plano (LaunchAgent)
LAUNCH_AGENTS_DIR="$HOME/Library/LaunchAgents"
PLIST_PATH="$LAUNCH_AGENTS_DIR/com.macclip.clipboard.plist"
FINAL_BIN="${TARGET_INSTALL:-$TARGET_APP}/Contents/MacOS/MacClip"

if [[ -f "$FINAL_BIN" ]] && mkdir -p "$LAUNCH_AGENTS_DIR" 2>/dev/null; then
  cat << EOF_LAUNCH_PLIST > "$PLIST_PATH" 2>/dev/null || true
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.macclip.clipboard</string>
    <key>ProgramArguments</key>
    <array>
        <string>$FINAL_BIN</string>
        <string>--background</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
    <key>ProcessType</key>
    <string>Interactive</string>
</dict>
</plist>
EOF_LAUNCH_PLIST
  if [[ -f "$PLIST_PATH" ]]; then
    launchctl unload "$PLIST_PATH" >/dev/null 2>&1 || true
    launchctl load -w "$PLIST_PATH" >/dev/null 2>&1 || true
  fi
fi

echo "✅ Compilação concluída com sucesso!"
echo "  Build: $TARGET_APP"
if [[ -n "$TARGET_INSTALL" ]]; then
  echo "  Instalação: $TARGET_INSTALL"
fi
echo ""
echo "Para abrir o MacClip:"
if [[ -n "$TARGET_INSTALL" ]]; then
  echo "  open \"$TARGET_INSTALL\""
else
  echo "  open \"$TARGET_APP\""
fi
