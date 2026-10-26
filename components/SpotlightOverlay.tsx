'use client';

import React from 'react';
import {motion, AnimatePresence} from 'motion/react';
import {
  Search,
  Pin,
  Copy,
  Check,
  X,
  Code2,
  FileText,
  Link2,
} from 'lucide-react';
import {type ClipboardItem, formatBytes, formatRelativeTime} from '@/lib/clipboard-engine';

interface SpotlightOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  items: ClipboardItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  copiedId: string | null;
  onCopy: (item: ClipboardItem) => void;
  onTogglePin: (id: string) => void;
  onInsertAtCursor?: (item: ClipboardItem) => void;
  autoPasteAtCursor?: boolean;
}

export default function SpotlightOverlay({
  isOpen,
  onClose,
  items,
  selectedId,
  onSelect,
  searchQuery,
  onSearchChange,
  copiedId,
  onCopy,
  onTogglePin,
  onInsertAtCursor,
  autoPasteAtCursor = true,
}: SpotlightOverlayProps) {
  if (!isOpen) return null;

  const selectedItem = items.find((i) => i.id === selectedId) || items[0] || null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Janela Flutuante Rápida Maccy (Cmd+Shift+C)"
      className="fixed inset-0 z-50 flex items-start justify-center pt-14 px-4 bg-black/75 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{opacity: 0, scale: 0.97, y: -10}}
        animate={{opacity: 1, scale: 1, y: 0}}
        transition={{duration: 0.16, ease: [0.16, 1, 0.3, 1]}}
        className="w-full max-w-4xl rounded-2xl bg-[#0F172A] border border-slate-700/90 shadow-2xl overflow-hidden"
      >
        {/* Top Spotlight Search Bar */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-800 bg-[#131D33]">
          <Search className="w-4 h-4 text-sky-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Busca rápida Maccy (digite para filtrar e clique para inserir no cursor)..."
            aria-label="Buscar no modo compacto Maccy"
            autoFocus
            className="flex-1 bg-transparent text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20 tabular-nums hidden sm:inline">
            Clique = Inserir no Cursor
          </span>
          <span className="text-xs font-mono text-slate-400 tabular-nums hidden sm:inline">
            {items.length} itens · Esc
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modo compacto Maccy"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Split Compact List + Side-by-Side Quick Preview */}
        <div className="grid grid-cols-12 h-[440px]">
          <div className="col-span-7 overflow-y-auto divide-y divide-slate-800/70 h-full relative">
            {items.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Nenhum item encontrado para &ldquo;{searchQuery}&rdquo;.
              </div>
            ) : (
              <AnimatePresence initial={false} mode="popLayout">
                {items.slice(0, 12).map((item, idx) => {
                  const isSelected = selectedItem?.id === item.id;
                  const isCopied = copiedId === item.id;

                  const handleItemClick = () => {
                    onSelect(item.id);
                    if (onInsertAtCursor) {
                      onInsertAtCursor(item);
                    } else {
                      onCopy(item);
                    }
                  };

                  return (
                    <motion.div
                      key={item.id}
                      layout="position"
                      initial={{opacity: 0, y: -6}}
                      animate={{opacity: 1, y: 0}}
                      exit={{opacity: 0, x: -20}}
                      transition={{duration: 0.16, ease: [0.16, 1, 0.3, 1]}}
                      onClick={handleItemClick}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-sky-600/20 text-white'
                          : 'hover:bg-slate-800/60 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {item.type === 'image' ? (
                          <img
                            src={item.content}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-9 h-6 rounded object-cover border border-slate-700 shrink-0"
                          />
                        ) : item.type === 'color' ? (
                          <span
                            className="w-4 h-4 rounded border border-white/20 shrink-0"
                            style={{backgroundColor: item.content}}
                          />
                        ) : item.type === 'code' ? (
                          <Code2 className="w-4 h-4 text-sky-400 shrink-0" />
                        ) : item.type === 'url' ? (
                          <Link2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium truncate">{item.title}</div>
                          <div className="text-[11px] text-slate-400 truncate font-mono tabular-nums">
                            {item.sourceApp} · {formatRelativeTime(item.lastCopiedAt)}
                            {item.pinned ? ' · Fixado' : ''}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleItemClick();
                          }}
                          aria-label={`Inserir ${item.title} no cursor`}
                          className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-[11px] font-mono tabular-nums text-white transition-colors whitespace-nowrap"
                        >
                          {isCopied ? 'Inserido!' : 'Inserir'}
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            )}
          </div>

          {/* Right Mini Preview inside Spotlight */}
          <div className="col-span-5 flex flex-col justify-between p-4 bg-[#090D16] border-l border-slate-800 h-full overflow-y-auto">
            {selectedItem ? (
              <div className="space-y-3">
                <div className="text-xs font-semibold text-slate-200 line-clamp-2">
                  {selectedItem.title}
                </div>
                {selectedItem.type === 'image' ? (
                  <div className="space-y-2">
                    <img
                      src={selectedItem.content}
                      alt={selectedItem.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-52 object-contain rounded-lg border border-slate-800 bg-slate-950 p-1.5"
                    />
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {selectedItem.imageMeta?.width || 1920}×
                      {selectedItem.imageMeta?.height || 1080} px ·{' '}
                      {formatBytes(selectedItem.imageMeta?.sizeBytes || 320000)}
                    </div>
                  </div>
                ) : (
                  <pre className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap break-words max-h-60 overflow-y-auto p-3 rounded-lg bg-slate-900 border border-slate-800">
                    {selectedItem.content}
                  </pre>
                )}
              </div>
            ) : null}

            {selectedItem && (
              <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onTogglePin(selectedItem.id)}
                  className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 flex items-center gap-1 whitespace-nowrap"
                >
                  <Pin className="w-3 h-3" />
                  <span>{selectedItem.pinned ? 'Desafixar' : 'Fixar'}</span>
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (onInsertAtCursor) {
                        onInsertAtCursor(selectedItem);
                      } else {
                        onCopy(selectedItem);
                      }
                    }}
                    className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1 whitespace-nowrap"
                  >
                    <Check className="w-3 h-3" />
                    <span>Inserir no Cursor</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCopy(selectedItem)}
                    className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1 whitespace-nowrap"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copiar</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
