'use client';

import React, {useState} from 'react';
import {
  Search,
  Pin,
  Copy,
  Check,
  X,
  Code2,
  FileText,
  Link2,
  MousePointerClick,
  Trash2,
} from 'lucide-react';
import {
  type ClipboardItem,
  type CategoryFilter,
  formatBytes,
  formatRelativeTime,
} from '@/lib/clipboard-engine';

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
  onDelete?: (id: string) => void;
  onInsertAtCursor?: (item: ClipboardItem) => void;
  autoPasteAtCursor?: boolean;
  activeCategory?: CategoryFilter;
  onCategoryChange?: (category: CategoryFilter) => void;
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
  onDelete,
  onInsertAtCursor,
  activeCategory = 'all',
  onCategoryChange,
}: SpotlightOverlayProps) {
  const [closeOnInsert, setCloseOnInsert] = useState(false);

  if (!isOpen) return null;

  const selectedItem = items.find((i) => i.id === selectedId) || items[0] || null;

  const handleDirectInsert = (item: ClipboardItem) => {
    onSelect(item.id);
    if (onInsertAtCursor) {
      onInsertAtCursor(item);
    } else {
      onCopy(item);
    }
    if (closeOnInsert) {
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pop-up Reduzido MacClip (Barra de Tarefas)"
      className="fixed inset-0 z-50 flex items-start justify-center pt-10 px-4 bg-black/70 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl bg-[#0F172A] border border-slate-700/90 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Top Header Bar */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800 bg-[#0B1120]">
          <div className="flex items-center gap-2">
            <MousePointerClick className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="text-xs font-bold text-slate-100">
              MacClip — Pop-up Reduzido (Barra de Tarefas)
            </span>
            <span className="text-[10px] font-mono text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded border border-emerald-500/30">
              1 Clique = Inserir no Cursor
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCloseOnInsert((prev) => !prev)}
              className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                closeOnInsert
                  ? 'bg-slate-800 text-slate-300 border-slate-700'
                  : 'bg-sky-950/80 text-sky-300 border-sky-500/40'
              }`}
              title="Escolha se o pop-up deve fechar automaticamente após clicar em um item ou continuar aberto"
            >
              {closeOnInsert ? 'Auto-Fechar: ON' : 'Manter Aberto: ON'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar pop-up MacClip"
              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Input + Quick Filter Bar */}
        <div className="px-4 py-2.5 border-b border-slate-800 bg-[#131D33] space-y-2">
          <div className="flex items-center gap-2.5">
            <Search className="w-4 h-4 text-sky-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar texto, código ou imagem (clique no item para inserir direto no cursor)..."
              aria-label="Buscar no modo pop-up reduzido"
              autoFocus
              className="flex-1 bg-transparent text-xs sm:text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="text-xs text-slate-400 hover:text-white px-1.5 py-0.5 rounded bg-slate-800"
              >
                Limpar
              </button>
            )}
          </div>

          {onCategoryChange && (
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    {id: 'all', label: 'Todos'},
                    {id: 'pinned', label: 'Fixados'},
                    {id: 'code_text', label: 'Textos & Código'},
                    {id: 'image', label: 'Imagens'},
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onCategoryChange(tab.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      activeCategory === tab.id
                        ? 'bg-sky-600 text-white'
                        : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                {items.length} itens
              </span>
            </div>
          )}
        </div>

        {/* Split Compact List + Side-by-Side Quick Preview */}
        <div className="grid grid-cols-1 md:grid-cols-12 h-[420px]">
          <div className="md:col-span-7 overflow-y-auto divide-y divide-slate-800/70 h-full">
            {items.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Nenhum item encontrado para &ldquo;{searchQuery}&rdquo;.
              </div>
            ) : (
              items.map((item) => {
                const isSelected = selectedItem?.id === item.id;
                const isCopied = copiedId === item.id;

                return (
                  <div
                    key={item.id}
                    onClick={() => handleDirectInsert(item)}
                    onMouseEnter={() => onSelect(item.id)}
                    className={`group flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                      isCopied
                        ? 'bg-emerald-600/20 text-white'
                        : isSelected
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
                          className="w-10 h-7 rounded object-cover border border-slate-700 shrink-0"
                        />
                      ) : item.type === 'color' ? (
                        <span
                          className="w-5 h-5 rounded border border-white/20 shrink-0"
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
                        <div className="flex items-center gap-1.5">
                          {item.pinned && (
                            <Pin className="w-3 h-3 text-amber-400 shrink-0" />
                          )}
                          <span className="text-xs font-medium truncate">
                            {item.title}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 truncate font-mono tabular-nums">
                          {item.sourceApp} · {formatRelativeTime(item.lastCopiedAt)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onTogglePin(item.id);
                        }}
                        title={item.pinned ? 'Desafixar' : 'Fixar no topo'}
                        className={`p-1 rounded border transition-colors cursor-pointer ${
                          item.pinned
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                            : 'opacity-0 group-hover:opacity-100 bg-slate-800 text-slate-400 border-slate-700 hover:text-amber-300'
                        }`}
                      >
                        <Pin className="w-3 h-3" />
                      </button>

                      {onDelete && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDelete(item.id);
                          }}
                          title="Remover item"
                          className="opacity-0 group-hover:opacity-100 p-1 rounded bg-slate-800 text-slate-400 border border-slate-700 hover:text-rose-400 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}

                      <span
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          isCopied
                            ? 'bg-emerald-600 text-white'
                            : 'bg-sky-600/90 group-hover:bg-emerald-600 text-white'
                        }`}
                      >
                        {isCopied ? 'Inserido ✓' : 'Inserir'}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Right Mini Preview inside Compact Popup */}
          <div className="hidden md:flex md:col-span-5 flex-col justify-between p-4 bg-[#090D16] border-l border-slate-800 h-full overflow-y-auto">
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
                      className="w-full h-48 object-contain rounded-lg border border-slate-800 bg-slate-950 p-1.5"
                    />
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {selectedItem.imageMeta?.width || 1920}×
                      {selectedItem.imageMeta?.height || 1080} px ·{' '}
                      {formatBytes(selectedItem.imageMeta?.sizeBytes || 320000)}
                    </div>
                  </div>
                ) : (
                  <pre className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap break-words max-h-56 overflow-y-auto p-3 rounded-lg bg-slate-900 border border-slate-800">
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
                  className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <Pin className="w-3 h-3" />
                  <span>{selectedItem.pinned ? 'Desafixar' : 'Fixar'}</span>
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleDirectInsert(selectedItem)}
                    className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>Inserir no Cursor</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCopy(selectedItem)}
                    className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copiar</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
