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

BUILD_APP="$PROJECT_ROOT/build/MacClip.app"
BUILD_DIR="$BUILD_APP/Contents"
STANDALONE_DIR="$(cd "$PROJECT_ROOT/.." && pwd)/MacClip-darwin-x64"
STANDALONE_APP="$STANDALONE_DIR/MacClip.app"

rm -rf "$BUILD_APP"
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
    <string>2.5.0</string>
    <key>CFBundleVersion</key>
    <string>250</string>
    <key>LSMinimumSystemVersion</key>
    <string>13.0</string>
    <key>LSUIElement</key>
    <true/>
    <key>NSHighResolutionCapable</key>
    <true/>
    <key>NSAppleEventsUsageDescription</key>
    <string>O MacClip precisa enviar o comando de colagem automática para inserir textos e imagens diretamente na posição do cursor.</string>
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
  codesign --force --deep --sign - --identifier "com.macclip.clipboard" "$BUILD_APP" >/dev/null 2>&1 || true
fi

# Atualiza tambem a pasta standalone MacClip-darwin-x64 se existir no diretorio pai
if [[ -d "$STANDALONE_DIR" ]]; then
  rm -rf "$STANDALONE_APP"
  cp -R "$BUILD_APP" "$STANDALONE_APP"
  if command -v codesign >/dev/null 2>&1; then
    codesign --force --deep --sign - --identifier "com.macclip.clipboard" "$STANDALONE_APP" >/dev/null 2>&1 || true
  fi
  echo "✅ Pacote standalone atualizado em: $STANDALONE_APP"
fi

if [[ -w "/Applications" ]]; then
  rm -rf "/Applications/MacClip.app"
  cp -R "$BUILD_APP" "/Applications/MacClip.app"
  echo "✅ MacClip.app instalado com sucesso em /Applications/MacClip.app!"
else
  echo "✅ Pacote gerado em: $BUILD_APP"
fi

echo ""
echo "Pronto! Para abrir o MacClip:"
echo "  open \"$STANDALONE_APP\""
echo "ou:"
echo "  open \"$BUILD_APP\""
