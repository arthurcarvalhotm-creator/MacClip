'use client';

import React, {useState} from 'react';
import {motion, AnimatePresence} from 'motion/react';
import {
  Copy,
  Check,
  Pin,
  Trash2,
  Download,
  ZoomIn,
  ZoomOut,
  Wand2,
  ExternalLink,
  Image as ImageIcon,
  FileText,
  Grid,
  Clock,
  BookOpen,
  AlignLeft,
  Hash,
} from 'lucide-react';
import {
  type ClipboardItem,
  formatBytes,
  formatRelativeTime,
  transformClipboardText,
  calculateTextStats,
} from '@/lib/clipboard-engine';

interface InspectorPaneProps {
  item: ClipboardItem | null;
  shortcutIndex: number | null;
  copiedId: string | null;
  onCopy: (item: ClipboardItem, customText?: string) => void;
  onTogglePin: (id: string) => void;
  onDelete: (id: string) => void;
  onUpdateContent: (id: string, newContent: string) => void;
  onInsertAtCursor?: (item: ClipboardItem, customText?: string) => void;
}

export default function InspectorPane({
  item,
  shortcutIndex,
  copiedId,
  onCopy,
  onTogglePin,
  onDelete,
  onUpdateContent,
  onInsertAtCursor,
}: InspectorPaneProps) {
  const [imageZoom, setImageZoom] = useState<number>(100);
  const [backdropStyle, setBackdropStyle] = useState<'slate' | 'checker' | 'light'>('slate');
  const [copiedSwatch, setCopiedSwatch] = useState<string | null>(null);
  const [imgError, setImgError] = useState<boolean>(false);

  if (!item) {
    return (
      <aside
        aria-label="Inspetor de item selecionado"
        className="flex flex-col items-center justify-center h-full p-8 text-center bg-[#0F172A] border-l border-slate-800"
      >
        <FileText className="w-10 h-10 text-slate-600 mb-3" />
        <h2 className="text-base font-semibold text-slate-300">
          Nenhum recorte selecionado
        </h2>
        <p className="text-sm text-slate-500 max-w-xs mt-1">
          Selecione qualquer item da lista à esquerda ou pressione{' '}
          <kbd className="font-mono text-slate-300">⌘V</kbd> para capturar da área de
          transferência.
        </p>
      </aside>
    );
  }

  const isCopied = copiedId === item.id;

  const handleSwatchCopy = (hex: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(hex).catch(() => {});
    }
    setCopiedSwatch(hex);
    setTimeout(() => setCopiedSwatch(null), 1500);
  };

  const handleDownloadImage = () => {
    const a = document.createElement('a');
    a.href = item.content;
    const safeName = item.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    a.download = `${safeName || 'clipboard-image'}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleTransform = (
    mode: 'trim_normalize' | 'uppercase' | 'lowercase' | 'json_pretty' | 'slugify'
  ) => {
    const transformed = transformClipboardText(item.content, mode);
    onUpdateContent(item.id, transformed);
  };

  const textSourceForStats =
    item.type === 'image' ? item.imageMeta?.ocrText || '' : item.content;
  const textStats = calculateTextStats(textSourceForStats);

  return (
    <aside
      aria-label="Inspetor de detalhes do recorte"
      className="flex flex-col h-full bg-[#0F172A] border-l border-slate-800 overflow-y-auto"
    >
      {/* Top Inspector Header */}
      <div className="flex items-start justify-between gap-4 p-5 border-b border-slate-800/80">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400 mb-1.5 font-mono tabular-nums">
            <span className="whitespace-nowrap">{item.sourceApp}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{formatRelativeTime(item.lastCopiedAt)}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{item.copyCount}x copiado</span>
            {shortcutIndex !== null && shortcutIndex >= 1 && shortcutIndex <= 9 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-sky-400 font-semibold whitespace-nowrap">
                  Atalho Cmd+{shortcutIndex}
                </span>
              </>
            )}
          </div>
          <h2 className="text-lg font-semibold text-slate-100 leading-snug break-words">
            {item.title}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <motion.button
            type="button"
            whileTap={{scale: 0.95}}
            onClick={() => onTogglePin(item.id)}
            aria-label={item.pinned ? `Desafixar ${item.title}` : `Fixar ${item.title}`}
            className={`px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              item.pinned
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <motion.span
              animate={{rotate: item.pinned ? 0 : -25, scale: item.pinned ? 1.1 : 1}}
              transition={{duration: 0.16, ease: [0.16, 1, 0.3, 1]}}
              className="inline-flex"
            >
              <Pin className="w-3.5 h-3.5" />
            </motion.span>
            <span>{item.pinned ? 'Fixado' : 'Fixar (Cmd+P)'}</span>
          </motion.button>

          <button
            type="button"
            onClick={() => {
              if (onInsertAtCursor) {
                onInsertAtCursor(item);
              } else {
                onCopy(item);
              }
            }}
            aria-label={`Inserir ${item.title} diretamente no cursor`}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Inserir no Cursor</span>
          </button>

          <button
            type="button"
            onClick={() => onCopy(item)}
            aria-label={`Copiar ${item.title} para a área de transferência`}
            className="px-3 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isCopied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Copiado!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copiar</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Preview Container */}
      <div className="p-5 space-y-6 flex-1">
        {item.type === 'image' ? (
          <div className="space-y-4">
            {/* Image Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
              <div className="flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
                <span>
                  {item.imageMeta?.width || 1920} × {item.imageMeta?.height || 1080} px
                </span>
                <span aria-hidden="true">·</span>
                <span>{item.imageMeta?.format || 'PNG'}</span>
                <span aria-hidden="true">·</span>
                <span>{formatBytes(item.imageMeta?.sizeBytes || 350000)}</span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setImageZoom((z) => Math.max(50, z - 25))}
                  aria-label="Reduzir zoom da imagem"
                  className="p-1.5 rounded bg-slate-800 text-slate-300 hover:text-white border border-slate-700"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono tabular-nums text-slate-300 px-1.5">
                  {imageZoom}%
                </span>
                <button
                  type="button"
                  onClick={() => setImageZoom((z) => Math.min(200, z + 25))}
                  aria-label="Aumentar zoom da imagem"
                  className="p-1.5 rounded bg-slate-800 text-slate-300 hover:text-white border border-slate-700"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setBackdropStyle((prev) =>
                      prev === 'slate' ? 'checker' : prev === 'checker' ? 'light' : 'slate'
                    )
                  }
                  aria-label="Alternar fundo de contraste da imagem"
                  className="px-2.5 py-1.5 rounded bg-slate-800 text-xs text-slate-300 hover:text-white border border-slate-700 flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Grid className="w-3.5 h-3.5" />
                  <span>Fundo</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadImage}
                  aria-label="Baixar arquivo de imagem"
                  className="px-2.5 py-1.5 rounded bg-slate-800 text-xs text-slate-200 hover:bg-slate-700 border border-slate-700 flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Baixar</span>
                </button>
              </div>
            </div>

            {/* Resilient Image Viewport with Fallback */}
            <div
              className={`relative rounded-xl border border-slate-800 overflow-auto max-h-[340px] flex items-center justify-center p-4 transition-colors ${
                backdropStyle === 'light'
                  ? 'bg-slate-200'
                  : backdropStyle === 'checker'
                  ? 'bg-[#182235]'
                  : 'bg-[#090D16]'
              }`}
            >
              {!imgError ? (
                <img
                  src={item.content}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  style={{
                    width: `${imageZoom}%`,
                    maxWidth: imageZoom > 100 ? 'none' : '100%',
                  }}
                  className="rounded-lg object-contain transition-transform duration-150"
                />
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                  <ImageIcon className="w-10 h-10 mb-2 text-sky-400" />
                  <p className="text-sm font-medium text-slate-200">{item.title}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Visualização vetorial renderizada ({item.imageMeta?.width || 1280}×
                    {item.imageMeta?.height || 720})
                  </p>
                </div>
              )}
            </div>

            {/* Dominant Color Swatches Extracted from Image */}
            {item.imageMeta?.dominantColors && item.imageMeta.dominantColors.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-400">
                    Paleta Dominante Extraída (clique para copiar o código Hex)
                  </span>
                  {copiedSwatch && (
                    <span className="text-xs font-mono text-emerald-400">
                      {copiedSwatch} copiado!
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {item.imageMeta.dominantColors.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => handleSwatchCopy(hex)}
                      aria-label={`Copiar cor ${hex}`}
                      className="flex items-center gap-2.5 p-2 rounded-lg bg-slate-900/90 border border-slate-800 hover:border-slate-600 transition-colors text-left"
                    >
                      <span
                        className="w-5 h-5 rounded border border-white/15 shrink-0"
                        style={{backgroundColor: hex}}
                      />
                      <span className="text-xs font-mono tabular-nums text-slate-200 truncate">
                        {hex}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Live Text / OCR Recognized Inside Image */}
            {item.imageMeta?.ocrText && (
              <div className="space-y-2 pt-2 border-t border-slate-800/80">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-400">
                    Texto Reconhecido na Imagem (Live Text / OCR Indexado na Busca)
                  </span>
                  <button
                    type="button"
                    onClick={() => onCopy(item, item.imageMeta?.ocrText)}
                    className="text-xs text-sky-400 hover:text-sky-300 font-medium whitespace-nowrap shrink-0"
                  >
                    Copiar apenas texto da imagem
                  </button>
                </div>
                <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 text-xs font-mono text-slate-300 leading-relaxed">
                  {item.imageMeta.ocrText}
                </div>
              </div>
            )}
          </div>
        ) : item.type === 'color' ? (
          <div className="space-y-4">
            <div className="flex items-center gap-4 p-5 rounded-xl bg-slate-900 border border-slate-800">
              <div
                className="w-20 h-20 rounded-xl border border-white/20 shrink-0"
                style={{backgroundColor: item.content}}
              />
              <div className="space-y-1">
                <div className="text-xs text-slate-400">Amostra de Cor Capturada</div>
                <div className="text-2xl font-mono font-bold text-slate-100 tabular-nums">
                  {item.content}
                </div>
                <div className="text-xs text-slate-400">
                  Compatível com NSColor, SwiftUI Color e variáveis CSS
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Quick Text & Code Transformation Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
              <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                <Wand2 className="w-3.5 h-3.5 text-sky-400" />
                <span>Transformações Rápidas (Maccy Actions):</span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleTransform('trim_normalize')}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 whitespace-nowrap shrink-0"
                >
                  Limpar Espaços
                </button>
                <button
                  type="button"
                  onClick={() => handleTransform('uppercase')}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 whitespace-nowrap shrink-0"
                >
                  MAIÚSCULAS
                </button>
                <button
                  type="button"
                  onClick={() => handleTransform('lowercase')}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 whitespace-nowrap shrink-0"
                >
                  minúsculas
                </button>
                <button
                  type="button"
                  onClick={() => handleTransform('slugify')}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 whitespace-nowrap shrink-0"
                >
                  kebab-slug
                </button>
                {item.language === 'JSON' || item.content.trim().startsWith('{') ? (
                  <button
                    type="button"
                    onClick={() => handleTransform('json_pretty')}
                    className="px-2.5 py-1 rounded bg-sky-950 hover:bg-sky-900 text-xs text-sky-300 border border-sky-800 whitespace-nowrap shrink-0"
                  >
                    Formatar JSON
                  </button>
                ) : null}
              </div>
            </div>

            {/* Visual Widget: Reading Time, Word Count & Character Count */}
            <div
              aria-label="Métricas de leitura e contagem de texto"
              className="rounded-xl bg-[#090D16] border border-slate-800 p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                  <BookOpen className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>
                    {textStats.isLongText
                      ? 'Estimativa de Leitura (Texto Longo)'
                      : 'Métricas de Extensão e Leitura'}
                  </span>
                </div>
                <span className="text-xs font-mono tabular-nums text-sky-400 font-semibold">
                  {textStats.readingTimeLabel} de leitura · 200 PPM
                </span>
              </div>

              {/* Visual Reading Density Bar */}
              <div className="w-full h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
                <div
                  className="h-full rounded-full bg-sky-500 transition-transform duration-150 origin-left"
                  style={{
                    width: '100%',
                    transform: `scaleX(${textStats.progressPercent / 100})`,
                  }}
                />
              </div>

              {/* 4-Column Tabular Metrics Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 border-t border-slate-800/80 text-xs">
                <div>
                  <div className="text-slate-500 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>Tempo Estimado</span>
                  </div>
                  <div className="font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
                    {textStats.readingTimeLabel}
                  </div>
                </div>

                <div>
                  <div className="text-slate-500 flex items-center gap-1">
                    <AlignLeft className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>Palavras</span>
                  </div>
                  <div className="font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
                    {textStats.wordCount} {textStats.wordCount === 1 ? 'palavra' : 'palavras'}
                  </div>
                </div>

                <div>
                  <div className="text-slate-500 flex items-center gap-1">
                    <Hash className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>Caracteres</span>
                  </div>
                  <div className="font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
                    {textStats.charCount} total ({textStats.charCountNoSpaces} s/ esp.)
                  </div>
                </div>

                <div>
                  <div className="text-slate-500">Linhas</div>
                  <div className="font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
                    {textStats.lineCount} {textStats.lineCount === 1 ? 'linha' : 'linhas'}
                  </div>
                </div>
              </div>
            </div>

            {/* Code or Text Content Viewer */}
            <div className="relative">
              <pre className="p-4 rounded-xl bg-[#090D16] border border-slate-800 text-xs sm:text-sm font-mono text-slate-200 overflow-x-auto leading-relaxed whitespace-pre-wrap break-words max-h-[340px] overflow-y-auto">
                {item.content}
              </pre>
            </div>

            {item.type === 'url' && (
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-900/80 border border-slate-800">
                <span className="text-xs text-slate-400 truncate max-w-[70%]">
                  URL pronta para colagem ou abertura direta
                </span>
                <a
                  href={item.content}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-medium text-sky-400 hover:text-sky-300 flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <span>Abrir URL</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </div>
        )}

        {/* Unboxed Metadata Specifications Row */}
        <div className="pt-4 border-t border-slate-800/80 space-y-3">
          <h3 className="text-xs font-semibold text-slate-400">
            Especificações e Metadados do Registro
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <div className="text-slate-500">Aplicativo de Origem</div>
              <div className="text-slate-200 font-medium mt-0.5">{item.sourceApp}</div>
            </div>
            <div>
              <div className="text-slate-500">Tipo Detectado</div>
              <div className="text-slate-200 font-medium mt-0.5 capitalize">
                {item.type === 'image'
                  ? 'Imagem (NSPasteboard PNG/SVG)'
                  : item.type === 'code'
                  ? `Código (${item.language || 'Snippet'})`
                  : item.type === 'color'
                  ? 'Amostra de Cor'
                  : item.type === 'url'
                  ? 'Link / URL'
                  : 'Texto Puro'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Dimensão / Volume</div>
              <div className="text-slate-200 font-mono tabular-nums mt-0.5">
                {item.type === 'image'
                  ? `${item.imageMeta?.width || 1920}×${item.imageMeta?.height || 1080} px · ${formatBytes(
                      item.imageMeta?.sizeBytes || 320000
                    )}`
                  : `${item.charCount || item.content.length} caracteres · ${
                      item.lineCount || item.content.split('\n').length
                    } linha(s)`}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-800/60">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>Etiquetas:</span>
              <span className="text-slate-300">
                {item.tags && item.tags.length > 0 ? item.tags.join(' · ') : 'Geral'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onDelete(item.id)}
              aria-label={`Remover ${item.title} do histórico`}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/30 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Excluir Recorte (Del)</span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
