'use client';

import React, {useState, useEffect, useRef, useMemo, useCallback} from 'react';
import {
  Search,
  Plus,
  Pin,
  Copy,
  Check,
  Trash2,
  Image as ImageIcon,
  Code2,
  FileText,
  Link2,
  ShieldAlert,
  Command,
  RotateCcw,
  Layers,
  Apple,
  X,
  Paperclip,
  MousePointerClick,
  Minimize2,
  Maximize2,
} from 'lucide-react';
import {
  type ClipboardItem,
  type CategoryFilter,
  type ClipboardItemType,
  type ImageMetadata,
  filterAndRankItems,
  upsertClipboardItem,
  formatRelativeTime,
  formatBytes,
  insertTextAtCursor,
} from '@/lib/clipboard-engine';
import {INITIAL_CLIPBOARD_ITEMS, DEFAULT_IGNORED_APPS} from '@/lib/seed-data';
import InspectorPane from '@/components/InspectorPane';
import CaptureModal from '@/components/CaptureModal';
import NativeMacModal from '@/components/NativeMacModal';
import SpotlightOverlay from '@/components/SpotlightOverlay';

const STORAGE_KEY_ITEMS = 'macclip_history_items_v1';
const STORAGE_KEY_IGNORED = 'macclip_ignored_apps_v1';

const DEFAULT_EDITOR_TEXT =
  'Área de Trabalho com Cursor Ativo:\n\nPosicione o cursor em qualquer lugar deste texto e clique em um item de texto ou imagem no MacClip — ele será inserido imediatamente aqui sem precisar usar Command + número!\n\n→ ';

export default function MacClipPage() {
  const [items, setItems] = useState<ClipboardItem[]>(INITIAL_CLIPBOARD_ITEMS);
  const [ignoredApps, setIgnoredApps] = useState<string[]>(DEFAULT_IGNORED_APPS);
  const [newIgnoredApp, setNewIgnoredApp] = useState('');
  const [ignoredAppError, setIgnoredAppError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(
    INITIAL_CLIPBOARD_ITEMS[0]?.id || null
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toastNotice, setToastNotice] = useState<string | null>(null);
  const [isCaptureOpen, setIsCaptureOpen] = useState(false);
  const [isNativeMacOpen, setIsNativeMacOpen] = useState(false);
  const [isSpotlightOpen, setIsSpotlightOpen] = useState(false);
  const [autoPasteAtCursor, setAutoPasteAtCursor] = useState(true);
  const [isCursorPadOpen, setIsCursorPadOpen] = useState(true);
  // Default to compact pop-up view as requested ("abra em pop-up reduzido ou via barra de tarefas")
  const [viewMode, setViewMode] = useState<'compact' | 'workspace'>('compact');

  // Active Document / Cursor Target Pad state
  const [testDocumentText, setTestDocumentText] = useState(DEFAULT_EDITOR_TEXT);
  const [testDocumentImages, setTestDocumentImages] = useState<
    Array<{
      id: string;
      title: string;
      content: string;
      format: string;
      width: number;
      height: number;
    }>
  >([]);

  const initialCursorIndex = DEFAULT_EDITOR_TEXT.length;
  const [cursorPos, setCursorPos] = useState({
    start: initialCursorIndex,
    end: initialCursorIndex,
  });
  const cursorPosRef = useRef({
    start: initialCursorIndex,
    end: initialCursorIndex,
  });
  const docTextRef = useRef(DEFAULT_EDITOR_TEXT);
  const targetEditorRef = useRef<HTMLTextAreaElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const lastSyncedMacClipboardRef = useRef<string>('');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    docTextRef.current = testDocumentText;
  }, [testDocumentText]);

  const updateCursorPosition = useCallback((start: number, end: number) => {
    cursorPosRef.current = {start, end};
    setCursorPos({start, end});
  }, []);

  // Hydrate from localStorage on client mount
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY_ITEMS);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            setItems(parsed);
            if (parsed.length > 0) {
              setSelectedId(parsed[0].id);
            }
          }
        }
        const savedIgnored = window.localStorage.getItem(STORAGE_KEY_IGNORED);
        if (savedIgnored) {
          const parsedIgnored = JSON.parse(savedIgnored);
          if (Array.isArray(parsedIgnored)) {
            setIgnoredApps(parsedIgnored);
          }
        }
      } catch {
        // Ignore storage read errors
      }
    }, 0);

    return () => clearTimeout(timer);
  }, []);

  // Persist items & ignoredApps to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_ITEMS, JSON.stringify(items));
    } catch {
      // Ignore quota errors
    }
  }, [items]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_IGNORED, JSON.stringify(ignoredApps));
    } catch {
      // Ignore quota errors
    }
  }, [ignoredApps]);

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastNotice(message);
    toastTimerRef.current = setTimeout(() => {
      setToastNotice(null);
    }, 2400);
  }, []);

  // Filtered and ranked list
  const visibleItems = useMemo(
    () => filterAndRankItems(items, searchQuery, activeCategory),
    [items, searchQuery, activeCategory]
  );

  // Selected item resolution
  const selectedItem = useMemo(() => {
    if (visibleItems.length === 0) return null;
    const found = visibleItems.find((i) => i.id === selectedId);
    return found || visibleItems[0];
  }, [visibleItems, selectedId]);

  const selectedIndex = useMemo(() => {
    if (!selectedItem) return -1;
    return visibleItems.findIndex((i) => i.id === selectedItem.id);
  }, [visibleItems, selectedItem]);

  // Sync with native macOS clipboard via API bridge
  const syncToMacOSClipboard = useCallback(
    (content: string, type: ClipboardItemType, autoPaste: boolean) => {
      lastSyncedMacClipboardRef.current = content.trim();
      if (typeof navigator !== 'undefined' && navigator.clipboard && type !== 'image') {
        navigator.clipboard.writeText(content).catch(() => {});
      }
      fetch('/api/macos', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({content, type, autoPaste}),
      }).catch(() => {});
    },
    []
  );

  // Poll macOS system clipboard every 1.5s to automatically capture Cmd+C from any Mac app
  useEffect(() => {
    let active = true;
    const checkMacClipboard = async () => {
      try {
        const res = await fetch('/api/macos', {cache: 'no-store'});
        if (!res.ok || !active) return;
        const data = await res.json();
        const rawText = typeof data.text === 'string' ? data.text.trim() : '';
        if (!rawText || rawText === lastSyncedMacClipboardRef.current) return;
        lastSyncedMacClipboardRef.current = rawText;

        setItems((prev) => {
          if (prev.some((i) => i.content.trim() === rawText)) {
            return prev;
          }
          const upserted = upsertClipboardItem(
            prev,
            {content: rawText, sourceApp: 'macOS Clipboard (Cmd+C)'},
            ignoredApps,
            Date.now()
          );
          return upserted.items;
        });
      } catch {
        // Ignore offline/non-macOS errors
      }
    };

    checkMacClipboard();
    const interval = setInterval(checkMacClipboard, 1600);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [ignoredApps]);

  // Copy without reordering the list on click so items never jump away under the mouse
  const handleCopyItem = useCallback(
    (item: ClipboardItem, customText?: string, silentToast = false) => {
      const payload = customText || item.content;
      syncToMacOSClipboard(payload, customText ? 'text' : item.type, false);

      setItems((prev) =>
        prev.map((entry) =>
          entry.id === item.id
            ? {...entry, copyCount: entry.copyCount + 1}
            : entry
        )
      );
      setCopiedId(item.id);
      if (!silentToast) {
        showToast(
          customText
            ? 'Texto da imagem copiado para a área de transferência'
            : `"${item.title.slice(0, 36)}" copiado para a área de transferência`
        );
      }
      setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev));
      }, 1400);
    },
    [showToast, syncToMacOSClipboard]
  );

  // 1-Click Direct Insertion at Cursor (supports both text/code/url/color and images)
  const handleInsertAtCursor = useCallback(
    (item: ClipboardItem, customText?: string) => {
      const payload = customText || item.content;
      syncToMacOSClipboard(payload, customText ? 'text' : item.type, true);

      setItems((prev) =>
        prev.map((entry) =>
          entry.id === item.id
            ? {...entry, copyCount: entry.copyCount + 1}
            : entry
        )
      );
      setCopiedId(item.id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev));
      }, 1400);

      // Ensure editor pad is visible so user sees immediate insertion
      setIsCursorPadOpen(true);

      const editor = targetEditorRef.current;
      const currentDoc = docTextRef.current;
      const start =
        editor && document.activeElement === editor
          ? editor.selectionStart
          : cursorPosRef.current.start;
      const end =
        editor && document.activeElement === editor
          ? editor.selectionEnd
          : cursorPosRef.current.end;

      if (item.type === 'image' && !customText) {
        const newImg = {
          id: `doc_img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          title: item.title,
          content: item.content,
          format: item.imageMeta?.format || 'PNG',
          width: item.imageMeta?.width || 1280,
          height: item.imageMeta?.height || 720,
        };
        setTestDocumentImages((prev) => [newImg, ...prev]);

        const marker = `[🖼 Imagem: ${item.title}] `;
        const {result, newCursorPos} = insertTextAtCursor(currentDoc, marker, start, end);
        docTextRef.current = result;
        setTestDocumentText(result);
        updateCursorPosition(newCursorPos, newCursorPos);

        requestAnimationFrame(() => {
          if (targetEditorRef.current) {
            targetEditorRef.current.focus();
            targetEditorRef.current.setSelectionRange(newCursorPos, newCursorPos);
          }
        });

        showToast(`✓ Imagem "${item.title.slice(0, 28)}" inserida diretamente no cursor!`);
      } else {
        const textToInsert = customText || item.content;
        const {result, newCursorPos} = insertTextAtCursor(
          currentDoc,
          textToInsert,
          start,
          end
        );
        docTextRef.current = result;
        setTestDocumentText(result);
        updateCursorPosition(newCursorPos, newCursorPos);

        requestAnimationFrame(() => {
          if (targetEditorRef.current) {
            targetEditorRef.current.focus();
            targetEditorRef.current.setSelectionRange(newCursorPos, newCursorPos);
          }
        });

        showToast('✓ Inserido automaticamente na posição do cursor!');
      }
    },
    [syncToMacOSClipboard, updateCursorPosition, showToast]
  );

  const handleTogglePin = useCallback(
    (id: string) => {
      setItems((prev) => {
        const target = prev.find((entry) => entry.id === id);
        const isSeedSample = target && (target.id.startsWith('clip_seed_') || target.sourceApp === 'MacClip' || target.sourceApp === 'MacClip Preview');
        if (target && isSeedSample && target.pinned) {
          showToast('Amostra inicial dispensada');
          try {
            window.localStorage.setItem('macclip_samples_dismissed', 'true');
          } catch {}
          return prev.filter((entry) => entry.id !== id);
        }
        return prev.map((entry) => {
          if (entry.id !== id) return entry;
          const nextPinned = !entry.pinned;
          showToast(
            nextPinned
              ? '📌 Item fixado no topo do histórico'
              : 'Item desafixado do topo'
          );
          return {...entry, pinned: nextPinned};
        });
      });
    },
    [showToast]
  );

  const handleDeleteItem = useCallback(
    (id: string) => {
      setItems((prev) => prev.filter((entry) => entry.id !== id));
      showToast('Recorte removido do histórico');
    },
    [showToast]
  );

  const handleUpdateContent = useCallback(
    (id: string, newContent: string) => {
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === id
            ? {
                ...entry,
                content: newContent,
                charCount: newContent.length,
                lineCount: newContent.split('\n').length,
              }
            : entry
        )
      );
      showToast('Transformação de texto aplicada ao recorte');
    },
    [showToast]
  );

  const handleCaptureNewItem = useCallback(
    (input: {
      content: string;
      title?: string;
      sourceApp?: string;
      type?: ClipboardItemType;
      imageMeta?: ImageMetadata;
      tags?: string[];
    }) => {
      const result = upsertClipboardItem(items, input, ignoredApps, Date.now());
      if (result.ignored) {
        return {ignored: true};
      }
      if (result.upsertedItem) {
        setItems(result.items);
        setSelectedId(result.upsertedItem.id);
        if (activeCategory === 'rules') {
          setActiveCategory('all');
        }
        showToast(`Novo recorte capturado (${result.upsertedItem.sourceApp})`);
      }
      return {ignored: false};
    },
    [items, ignoredApps, activeCategory, showToast]
  );

  const handleClearUnpinned = () => {
    const pinnedOnly = items.filter((i) => i.pinned);
    setItems(pinnedOnly);
    setSelectedId(pinnedOnly[0]?.id || null);
    showToast('Itens não fixados foram limpos do histórico');
  };

  const handleRestoreDefaults = () => {
    setItems(INITIAL_CLIPBOARD_ITEMS);
    setSearchQuery('');
    setActiveCategory('all');
    setSelectedId(INITIAL_CLIPBOARD_ITEMS[0]?.id || null);
    showToast('Histórico de demonstração restaurado');
  };

  // Global Paste Event Listener (captures real text and images when user presses ⌘V outside inputs)
  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const clipboardItems = e.clipboardData?.items;
      if (!clipboardItems) return;

      for (let i = 0; i < clipboardItems.length; i++) {
        const clipItem = clipboardItems[i];
        if (clipItem.type.startsWith('image/')) {
          const blob = clipItem.getAsFile();
          if (blob) {
            const reader = new FileReader();
            reader.onload = () => {
              const dataUrl = typeof reader.result === 'string' ? reader.result : '';
              if (!dataUrl) return;
              const img = new window.Image();
              img.onload = () => {
                handleCaptureNewItem({
                  content: dataUrl,
                  title: `Imagem Colada (${img.naturalWidth || 1280}×${
                    img.naturalHeight || 720
                  })`,
                  sourceApp: 'macOS Pasteboard',
                  type: 'image',
                  imageMeta: {
                    width: img.naturalWidth || 1280,
                    height: img.naturalHeight || 720,
                    format: blob.type.replace('image/', '').toUpperCase() || 'PNG',
                    sizeBytes: blob.size || 180000,
                    dominantColors: ['#0F172A', '#38BDF8', '#10B981'],
                    ocrText: 'Imagem capturada diretamente da área de transferência',
                  },
                  tags: ['Imagem'],
                });
              };
              img.src = dataUrl;
            };
            reader.readAsDataURL(blob);
            e.preventDefault();
            return;
          }
        }
      }

      const pastedText = e.clipboardData?.getData('text/plain');
      if (pastedText && pastedText.trim()) {
        handleCaptureNewItem({
          content: pastedText,
          sourceApp: 'macOS Pasteboard',
        });
        e.preventDefault();
      }
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [handleCaptureNewItem]);

  // Global Keyboard Shortcuts (↑, ↓, Enter, ⌘K, ⌥V, ⌘F, ⌘P)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        setIsSpotlightOpen(false);
        setIsCaptureOpen(false);
        setIsNativeMacOpen(false);
        return;
      }

      // Option + V or Cmd + K toggles floating popup
      if (
        (e.altKey && e.key.toLowerCase() === 'v') ||
        ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')
      ) {
        e.preventDefault();
        setIsSpotlightOpen((prev) => !prev);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (inInput && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') {
        return;
      }

      if (e.key === 'ArrowDown' && visibleItems.length > 0) {
        e.preventDefault();
        const nextIdx = Math.min(visibleItems.length - 1, Math.max(0, selectedIndex + 1));
        setSelectedId(visibleItems[nextIdx].id);
      } else if (e.key === 'ArrowUp' && visibleItems.length > 0) {
        e.preventDefault();
        const prevIdx = Math.max(0, selectedIndex - 1);
        setSelectedId(visibleItems[prevIdx].id);
      } else if (e.key === 'Enter' && !inInput && selectedItem) {
        e.preventDefault();
        handleInsertAtCursor(selectedItem);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'p' && selectedItem) {
        e.preventDefault();
        handleTogglePin(selectedItem.id);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visibleItems, selectedIndex, selectedItem, handleInsertAtCursor, handleTogglePin]);

  const counts = useMemo(() => {
    return {
      all: items.length,
      pinned: items.filter((i) => i.pinned).length,
      image: items.filter((i) => i.type === 'image').length,
      code_text: items.filter((i) => i.type === 'code' || i.type === 'text').length,
      links_colors: items.filter((i) => i.type === 'url' || i.type === 'color').length,
    };
  }, [items]);

  const categoryLabels: Record<CategoryFilter, string> = {
    all: 'Todos os Recortes',
    pinned: 'Fixados (Pins)',
    image: 'Imagens & Screenshots',
    code_text: 'Textos & Snippets de Código',
    links_colors: 'Links & Amostras de Cor',
    rules: 'Privacidade & Apps Ignorados',
  };

  const handleAddIgnoredApp = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newIgnoredApp.trim();
    if (!trimmed) {
      setIgnoredAppError('Informe o nome do aplicativo macOS que deseja ignorar.');
      return;
    }
    if (ignoredApps.some((a) => a.toLowerCase() === trimmed.toLowerCase())) {
      setIgnoredAppError('Este aplicativo já está na lista de bloqueio.');
      return;
    }
    setIgnoredApps((prev) => [...prev, trimmed]);
    setNewIgnoredApp('');
    setIgnoredAppError(null);
    showToast(`Aplicativo "${trimmed}" adicionado à lista de exclusão`);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0F172A] text-slate-100">
      {/* macOS Top Menu Bar / Barra de Tarefas */}
      <div className="w-full bg-slate-950/95 backdrop-blur-md border-b border-slate-800 px-4 py-1.5 flex items-center justify-between text-xs text-slate-300 select-none z-30">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 font-semibold text-slate-100">
            <Apple className="w-3.5 h-3.5 text-slate-200" />
            <span className="text-xs font-bold tracking-tight">MacClip</span>
          </div>

          <div className="h-3.5 w-px bg-slate-800" />

          {/* Switch between Compact Popup Mode and Full Workspace Mode */}
          <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => setViewMode('compact')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                viewMode === 'compact'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Minimize2 className="w-3 h-3" />
              <span>Pop-up Reduzido</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('workspace')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                viewMode === 'workspace'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Maximize2 className="w-3 h-3" />
              <span>Workspace Completo</span>
            </button>
          </div>
        </div>

        {/* Menu Bar Right Controls (Barra de Tarefas) */}
        <div className="flex items-center gap-2.5 text-[11px]">
          <button
            type="button"
            onClick={() => {
              setAutoPasteAtCursor((prev) => !prev);
              showToast(
                !autoPasteAtCursor
                  ? 'Inserção com 1 clique no cursor ATIVADA'
                  : 'Modo apenas copiar ativado'
              );
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
              autoPasteAtCursor
                ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40'
                : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
            }`}
            title="Quando ativo, basta 1 clique no texto ou imagem para inserir diretamente no cursor"
          >
            <MousePointerClick className="w-3 h-3 text-emerald-400 shrink-0" />
            <span className="hidden sm:inline">1 Clique = Inserir no Cursor:</span>
            <span className="font-bold">{autoPasteAtCursor ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsSpotlightOpen((prev) => !prev)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-sky-950/70 hover:bg-sky-900/80 text-sky-300 border border-sky-500/40 transition-colors cursor-pointer"
            title="Abrir Pop-up Flutuante da Barra de Tarefas (Atalho Option + V)"
          >
            <Paperclip className="w-3 h-3 text-sky-400" />
            <span className="font-medium">Popup Barra de Tarefas</span>
            <span className="text-[10px] bg-sky-800/60 px-1 rounded font-mono">⌥V</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCaptureOpen(true)}
            className="px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-semibold flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span className="hidden sm:inline">Novo Item</span>
          </button>
        </div>
      </div>

      {/* Toast Feedback Banner */}
      {toastNotice && (
        <div
          role="status"
          aria-live="polite"
          className="px-4 py-2 bg-emerald-950/95 border-b border-emerald-700/70 text-xs text-emerald-200 flex items-center justify-between z-20"
        >
          <span className="font-medium">{toastNotice}</span>
          <button
            type="button"
            onClick={() => setToastNotice(null)}
            aria-label="Fechar aviso"
            className="text-emerald-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* COMPACT POP-UP MODE (Default: sleek reduced pop-up + active cursor editor side by side) */}
      {viewMode === 'compact' ? (
        <div className="flex-1 flex flex-col lg:flex-row items-stretch justify-center gap-6 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          {/* Left: Compact Floating MacClip Pop-up Window (Barra de Tarefas Style) */}
          <div className="w-full lg:w-[420px] shrink-0 rounded-2xl bg-[#0B1120] border border-slate-700/80 shadow-2xl flex flex-col overflow-hidden h-[620px]">
            {/* Compact Pop-up Titlebar */}
            <div className="px-4 py-3 bg-[#080D1A] border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500/80" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
                </div>
                <span className="text-xs font-bold text-slate-100 ml-1.5 flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5 text-sky-400" />
                  <span>MacClip Pop-up</span>
                </span>
              </div>
              <span className="text-[10px] font-mono text-emerald-300 bg-emerald-950/80 border border-emerald-500/30 px-2 py-0.5 rounded">
                Clique = Inserir no Cursor
              </span>
            </div>

            {/* Search & Category Tabs */}
            <div className="p-3 bg-[#111A2E] border-b border-slate-800 space-y-2.5">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar texto, código ou imagem..."
                  className="w-full pl-8 pr-14 py-2 rounded-lg bg-[#090D16] border border-slate-700/80 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-300 hover:text-white"
                  >
                    Limpar
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1 flex-wrap">
                  {(
                    [
                      {id: 'all', label: `Todos (${counts.all})`},
                      {id: 'pinned', label: `Fixados (${counts.pinned})`},
                      {id: 'code_text', label: 'Textos'},
                      {id: 'image', label: `Imagens (${counts.image})`},
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveCategory(tab.id)}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                        activeCategory === tab.id
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Compact Scrollable List (1-Click inserts directly at cursor without losing focus) */}
            <div
              role="listbox"
              aria-label="Itens do histórico no pop-up reduzido"
              className="flex-1 overflow-y-auto divide-y divide-slate-800/60"
            >
              {visibleItems.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <p className="text-xs text-slate-400">Nenhum recorte encontrado.</p>
                  <button
                    type="button"
                    onClick={handleRestoreDefaults}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 text-xs font-semibold text-white cursor-pointer"
                  >
                    Restaurar Exemplos
                  </button>
                </div>
              ) : (
                visibleItems.map((item) => {
                  const isSelected = selectedItem?.id === item.id;
                  const isCopied = copiedId === item.id;

                  return (
                    <div
                      key={item.id}
                      role="option"
                      aria-selected={isSelected}
                      onMouseDown={(e) => {
                        // Prevent blurring the active textarea cursor when clicking an item
                        e.preventDefault();
                      }}
                      onClick={() => {
                        setSelectedId(item.id);
                        if (autoPasteAtCursor) {
                          handleInsertAtCursor(item);
                        } else {
                          handleCopyItem(item);
                        }
                      }}
                      className={`group flex items-center justify-between gap-2.5 px-3.5 py-2.5 cursor-pointer transition-colors ${
                        isCopied
                          ? 'bg-emerald-500/20 text-white'
                          : isSelected
                          ? 'bg-sky-500/15 text-white'
                          : 'hover:bg-slate-800/60 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {item.type === 'image' ? (
                          <div className="w-11 h-8 rounded overflow-hidden border border-slate-700 bg-slate-950 shrink-0">
                            <img
                              src={item.content}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ) : item.type === 'color' ? (
                          <div
                            className="w-7 h-7 rounded-md border border-white/20 shrink-0"
                            style={{backgroundColor: item.content}}
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-md bg-slate-800/90 border border-slate-700/80 flex items-center justify-center shrink-0">
                            {item.type === 'code' ? (
                              <Code2 className="w-3.5 h-3.5 text-sky-400" />
                            ) : item.type === 'url' ? (
                              <Link2 className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <FileText className="w-3.5 h-3.5 text-slate-400" />
                            )}
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1">
                            {item.pinned && (
                              <Pin className="w-3 h-3 text-amber-400 shrink-0" />
                            )}
                            <span className="text-xs font-medium text-slate-100 truncate">
                              {item.title}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono truncate">
                            {item.sourceApp} ·{' '}
                            {item.type === 'image'
                              ? `Imagem ${item.imageMeta?.width || 1280}×${
                                  item.imageMeta?.height || 720
                                }`
                              : `${item.charCount || item.content.length} carac.`}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTogglePin(item.id);
                          }}
                          title={item.pinned ? 'Desafixar' : 'Fixar no topo'}
                          className={`p-1.5 rounded border transition-colors cursor-pointer ${
                            item.pinned
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                              : 'opacity-0 group-hover:opacity-100 bg-slate-800 text-slate-400 border-slate-700 hover:text-amber-300'
                          }`}
                        >
                          <Pin className="w-3 h-3" />
                        </button>

                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteItem(item.id);
                          }}
                          title="Excluir recorte"
                          className="opacity-0 group-hover:opacity-100 p-1.5 rounded bg-slate-800 text-slate-400 border border-slate-700 hover:text-rose-400 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>

                        <span
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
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

            {/* Compact Pop-up Footer */}
            <div className="px-3.5 py-2.5 bg-[#080D1A] border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
              <span>{visibleItems.length} itens prontos para colar</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleClearUnpinned}
                  className="hover:text-rose-300 transition-colors cursor-pointer"
                >
                  Limpar Não Fixados
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('workspace')}
                  className="text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
                >
                  Expandir Inspetor →
                </button>
              </div>
            </div>
          </div>

          {/* Right: Active Cursor Target Editor (Immediately receives clicked texts & images) */}
          <div className="flex-1 rounded-2xl bg-[#0B1120] border border-slate-800 p-5 flex flex-col justify-between gap-4 shadow-xl">
            <div className="space-y-3 flex-1 flex flex-col">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <MousePointerClick className="w-4 h-4 text-emerald-400" />
                  <h2 className="text-sm font-semibold text-slate-100">
                    Área de Trabalho — Inserção Automática no Cursor
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-slate-400">
                    Posição do cursor:{' '}
                    <strong className="text-emerald-400">{cursorPos.start}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const clean = '';
                      docTextRef.current = clean;
                      setTestDocumentText(clean);
                      setTestDocumentImages([]);
                      updateCursorPosition(0, 0);
                      targetEditorRef.current?.focus();
                    }}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 cursor-pointer"
                  >
                    Limpar Texto
                  </button>
                </div>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">
                Clique em qualquer ponto do editor abaixo para posicionar o cursor e depois{' '}
                <strong className="text-emerald-300">
                  clique em qualquer texto ou imagem no pop-up ao lado
                </strong>
                . O conteúdo entra imediatamente onde está o cursor, sem precisar digitar{' '}
                <code className="text-slate-300">Command + número</code> nem{' '}
                <code className="text-slate-300">Command + V</code>.
              </p>

              <textarea
                ref={targetEditorRef}
                value={testDocumentText}
                onChange={(e) => {
                  docTextRef.current = e.target.value;
                  setTestDocumentText(e.target.value);
                  updateCursorPosition(e.target.selectionStart, e.target.selectionEnd);
                }}
                onSelect={(e) => {
                  const t = e.target as HTMLTextAreaElement;
                  updateCursorPosition(t.selectionStart, t.selectionEnd);
                }}
                onClick={(e) => {
                  const t = e.target as HTMLTextAreaElement;
                  updateCursorPosition(t.selectionStart, t.selectionEnd);
                }}
                onKeyUp={(e) => {
                  const t = e.target as HTMLTextAreaElement;
                  updateCursorPosition(t.selectionStart, t.selectionEnd);
                }}
                className="w-full flex-1 min-h-[260px] p-4 rounded-xl bg-[#070B12] border border-slate-700/80 text-xs sm:text-sm text-slate-100 font-mono leading-relaxed focus:outline-none focus:border-emerald-500 transition-colors resize-none"
                placeholder="Clique aqui para posicionar o cursor e clique em qualquer item do MacClip ao lado..."
              />

              {testDocumentImages.length > 0 && (
                <div className="p-3 rounded-xl bg-[#070B12] border border-emerald-500/30 space-y-2">
                  <div className="flex items-center justify-between text-xs text-emerald-300 font-medium">
                    <span>
                      Imagens inseridas no documento ({testDocumentImages.length}):
                    </span>
                    <button
                      type="button"
                      onClick={() => setTestDocumentImages([])}
                      className="text-[11px] text-slate-400 hover:text-rose-300 cursor-pointer"
                    >
                      Remover Imagens
                    </button>
                  </div>
                  <div className="flex items-center gap-3 overflow-x-auto pb-1">
                    {testDocumentImages.map((img) => (
                      <div
                        key={img.id}
                        className="relative group shrink-0 w-32 h-20 rounded-lg overflow-hidden border border-emerald-500/50 bg-slate-900"
                      >
                        <img
                          src={img.content}
                          alt={img.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity p-1.5 text-[10px] text-slate-200 flex flex-col justify-end truncate">
                          <span className="truncate">{img.title}</span>
                          <span className="font-mono text-[9px] text-emerald-300">
                            {img.width}×{img.height}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Selected Item Quick Preview Card */}
            {selectedItem && (
              <div className="p-3.5 rounded-xl bg-[#080D1A] border border-slate-800 flex items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] text-slate-400 font-mono">
                    Selecionado: {selectedItem.sourceApp} ·{' '}
                    {formatRelativeTime(selectedItem.lastCopiedAt)}
                  </div>
                  <div className="text-xs font-semibold text-slate-200 truncate mt-0.5">
                    {selectedItem.title}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleInsertAtCursor(selectedItem)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
                  >
                    Inserir no Cursor
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsNativeMacOpen(true)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 cursor-pointer"
                  >
                    App Nativo macOS
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* FULL 3-COLUMN WORKSPACE MODE */
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-[calc(100vh-45px)]">
          {/* Left Sidebar Navigation (2 cols on lg) */}
          <aside
            aria-label="Categorias do histórico"
            className="lg:col-span-2 bg-[#0B1120] border-b lg:border-b-0 lg:border-r border-slate-800 p-4 flex flex-col justify-between gap-6"
          >
            <div className="space-y-5">
              <div>
                <div className="px-2.5 text-xs font-semibold text-slate-400 mb-2">
                  Coleções da Área de Transferência
                </div>
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => setActiveCategory('all')}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      activeCategory === 'all'
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span>Todos os Itens</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {counts.all}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveCategory('pinned')}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      activeCategory === 'pinned'
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Pin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>Fixados</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {counts.pinned}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveCategory('image')}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      activeCategory === 'image'
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <ImageIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Imagens</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {counts.image}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveCategory('code_text')}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      activeCategory === 'code_text'
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Code2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span>Textos & Código</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {counts.code_text}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveCategory('links_colors')}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      activeCategory === 'links_colors'
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Link2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>Links & Cores</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {counts.links_colors}
                    </span>
                  </button>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800/80">
                <div className="px-2.5 text-xs font-semibold text-slate-400 mb-2">
                  Modos & macOS
                </div>
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => setViewMode('compact')}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-sky-300 hover:bg-slate-900 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Minimize2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span>Pop-up Reduzido</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsSpotlightOpen(true)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-900 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Command className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span>Popup Flutuante</span>
                    </span>
                    <span className="font-mono text-slate-500">⌥V</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveCategory('rules')}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      activeCategory === 'rules'
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      <span>Apps Ignorados</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {ignoredApps.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsNativeMacOpen(true)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-900 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Apple className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                      <span>Código Swift</span>
                    </span>
                    <span className="font-mono text-slate-500">macOS</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-800/80 space-y-2">
              <button
                type="button"
                onClick={handleClearUnpinned}
                className="w-full px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-rose-300 hover:bg-rose-950/30 border border-slate-800/80 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpar Não Fixados</span>
              </button>
              <button
                type="button"
                onClick={handleRestoreDefaults}
                className="w-full px-3 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-900 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar Exemplos</span>
              </button>
            </div>
          </aside>

          {/* Center Column: Search Bar + Cursor Target Pad + Clipboard List (5 cols on lg) */}
          <main className="lg:col-span-5 flex flex-col bg-[#0F172A] border-r border-slate-800 h-full overflow-hidden">
            <div className="p-4 border-b border-slate-800 space-y-3 bg-[#111A2E]">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-slate-400 font-medium">
                  <span>Histórico</span>
                  <span className="mx-1.5" aria-hidden="true">
                    /
                  </span>
                  <span className="text-slate-200">{categoryLabels[activeCategory]}</span>
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-400">
                  {visibleItems.length}{' '}
                  {visibleItems.length === 1 ? 'registro' : 'registros'}
                </div>
              </div>

              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (activeCategory === 'rules') {
                      setActiveCategory('all');
                    }
                  }}
                  placeholder="Buscar por texto, OCR da imagem, app ou cor hex..."
                  className="w-full pl-9 pr-16 py-2.5 rounded-xl bg-[#090D16] border border-slate-700/80 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500 transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 px-2 py-0.5 rounded bg-slate-800 text-xs text-slate-300 hover:text-white"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>

            {/* Active Cursor Target Workspace */}
            <div className="bg-[#0D1424] border-b border-slate-800 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MousePointerClick className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-xs font-semibold text-slate-200">
                    Editor com Cursor Ativo (1 Clique = Inserir)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCursorPadOpen((prev) => !prev)}
                  className="text-[11px] text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                >
                  {isCursorPadOpen ? 'Ocultar' : 'Expandir'}
                </button>
              </div>

              {isCursorPadOpen && (
                <div className="space-y-2">
                  <textarea
                    ref={targetEditorRef}
                    value={testDocumentText}
                    onChange={(e) => {
                      docTextRef.current = e.target.value;
                      setTestDocumentText(e.target.value);
                      updateCursorPosition(
                        e.target.selectionStart,
                        e.target.selectionEnd
                      );
                    }}
                    onSelect={(e) => {
                      const t = e.target as HTMLTextAreaElement;
                      updateCursorPosition(t.selectionStart, t.selectionEnd);
                    }}
                    onClick={(e) => {
                      const t = e.target as HTMLTextAreaElement;
                      updateCursorPosition(t.selectionStart, t.selectionEnd);
                    }}
                    onKeyUp={(e) => {
                      const t = e.target as HTMLTextAreaElement;
                      updateCursorPosition(t.selectionStart, t.selectionEnd);
                    }}
                    rows={3}
                    className="w-full p-2.5 rounded-lg bg-[#080C14] border border-slate-700/80 text-xs text-slate-200 font-mono focus:outline-none focus:border-emerald-500 transition-colors resize-y"
                    placeholder="Clique aqui para posicionar o cursor..."
                  />
                  <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono px-1">
                    <span>
                      Cursor no caractere:{' '}
                      <strong className="text-emerald-400">{cursorPos.start}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        docTextRef.current = '';
                        setTestDocumentText('');
                        setTestDocumentImages([]);
                        updateCursorPosition(0, 0);
                      }}
                      className="text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
                    >
                      Limpar Editor
                    </button>
                  </div>

                  {testDocumentImages.length > 0 && (
                    <div className="p-2 rounded-lg bg-[#080C14] border border-emerald-500/30 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-emerald-300 font-medium">
                        <span>
                          Imagens inseridas no cursor ({testDocumentImages.length}):
                        </span>
                        <button
                          type="button"
                          onClick={() => setTestDocumentImages([])}
                          className="text-[10px] text-slate-400 hover:text-rose-300"
                        >
                          Limpar Imagens
                        </button>
                      </div>
                      <div className="flex items-center gap-2 overflow-x-auto pb-1">
                        {testDocumentImages.map((img) => (
                          <div
                            key={img.id}
                            className="relative group shrink-0 w-24 h-16 rounded-md overflow-hidden border border-emerald-500/50 bg-slate-900"
                          >
                            <img
                              src={img.content}
                              alt={img.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {activeCategory === 'rules' ? (
              <div className="p-5 space-y-5 overflow-y-auto flex-1">
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Filtro de Privacidade por Aplicativo (Ignore Rules)
                  </h2>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Recortes originados nos aplicativos abaixo são automaticamente
                    descartados para proteger senhas e chaves privadas no macOS.
                  </p>
                </div>

                <form onSubmit={handleAddIgnoredApp} className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newIgnoredApp}
                      onChange={(e) => {
                        setNewIgnoredApp(e.target.value);
                        if (ignoredAppError) setIgnoredAppError(null);
                      }}
                      placeholder="Ex.: Terminal, Authy, 1Password..."
                      className="flex-1 px-3 py-2 rounded-lg bg-[#090D16] border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Bloquear App
                    </button>
                  </div>
                  {ignoredAppError && (
                    <p role="alert" className="text-xs text-rose-400">
                      {ignoredAppError}
                    </p>
                  )}
                </form>

                <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-[#090D16]">
                  {ignoredApps.map((app) => (
                    <div
                      key={app}
                      className="flex items-center justify-between px-4 py-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                        <span className="font-medium text-slate-200">{app}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setIgnoredApps((prev) => prev.filter((item) => item !== app))
                        }
                        className="text-xs text-slate-400 hover:text-rose-400"
                      >
                        Remover
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <FileText className="w-10 h-10 text-slate-600 mb-3" />
                <h2 className="text-base font-semibold text-slate-200">
                  Nenhum recorte encontrado
                </h2>
                <div className="flex items-center gap-2 mt-4">
                  <button
                    type="button"
                    onClick={
                      searchQuery ? () => setSearchQuery('') : handleRestoreDefaults
                    }
                    className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white"
                  >
                    {searchQuery ? 'Limpar Busca' : 'Restaurar Dados de Exemplo'}
                  </button>
                </div>
              </div>
            ) : (
              <div
                role="listbox"
                aria-label="Itens do histórico da área de transferência"
                className="flex-1 overflow-y-auto divide-y divide-slate-800/70 relative"
              >
                {visibleItems.map((item) => {
                  const isSelected = selectedItem?.id === item.id;
                  const isCopied = copiedId === item.id;

                  return (
                    <div
                      key={item.id}
                      role="option"
                      aria-selected={isSelected}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setSelectedId(item.id);
                        if (autoPasteAtCursor) {
                          handleInsertAtCursor(item);
                        } else {
                          handleCopyItem(item);
                        }
                      }}
                      className={`group flex items-center justify-between gap-3 px-4 py-3 cursor-pointer transition-colors ${
                        isCopied
                          ? 'bg-emerald-500/20 text-white'
                          : isSelected
                          ? 'bg-sky-500/15 text-white'
                          : 'hover:bg-slate-800/50 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {item.type === 'image' ? (
                          <div className="relative w-14 h-10 rounded-md overflow-hidden border border-slate-700 bg-[#090D16] shrink-0">
                            <img
                              src={item.content}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ) : item.type === 'color' ? (
                          <div
                            className="w-8 h-8 rounded-lg border border-white/20 shrink-0"
                            style={{backgroundColor: item.content}}
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-lg bg-slate-800/90 border border-slate-700/80 flex items-center justify-center shrink-0">
                            {item.type === 'code' ? (
                              <Code2 className="w-4 h-4 text-sky-400" />
                            ) : item.type === 'url' ? (
                              <Link2 className="w-4 h-4 text-emerald-400" />
                            ) : (
                              <FileText className="w-4 h-4 text-slate-400" />
                            )}
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            {item.pinned && (
                              <Pin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            )}
                            <span className="text-xs sm:text-sm font-medium text-slate-100 truncate">
                              {item.title}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono tabular-nums truncate mt-0.5">
                            <span>{item.sourceApp}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatRelativeTime(item.lastCopiedAt)}</span>
                            <span aria-hidden="true">·</span>
                            {item.type === 'image' ? (
                              <span>
                                {item.imageMeta?.width || 1920}×
                                {item.imageMeta?.height || 1080} ·{' '}
                                {formatBytes(item.imageMeta?.sizeBytes || 320000)}
                              </span>
                            ) : item.type === 'code' ? (
                              <span>{item.language || 'Code'}</span>
                            ) : (
                              <span>{item.charCount || item.content.length} carac.</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTogglePin(item.id);
                          }}
                          className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                            item.pinned
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                              : 'opacity-0 group-hover:opacity-100 bg-slate-800/80 text-slate-400 border-slate-700 hover:text-amber-300'
                          }`}
                        >
                          <Pin className="w-3 h-3" />
                        </button>

                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteItem(item.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1.5 rounded-md bg-slate-800/80 text-slate-400 border border-slate-700 hover:text-rose-400 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>

                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleInsertAtCursor(item);
                          }}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            isCopied
                              ? 'bg-emerald-600 text-white border-emerald-500'
                              : 'bg-sky-600/90 text-white border-sky-500 hover:bg-emerald-600 hover:border-emerald-500'
                          }`}
                        >
                          {isCopied ? (
                            <span className="flex items-center gap-1">
                              <Check className="w-3 h-3" />
                              <span>Inserido</span>
                            </span>
                          ) : (
                            'Inserir no Cursor'
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </main>

          {/* Right Column: Live Inspector (5 cols on lg) */}
          <div className="lg:col-span-5 h-full overflow-hidden">
            <InspectorPane
              item={selectedItem}
              shortcutIndex={
                selectedIndex >= 0 && selectedIndex < 9 ? selectedIndex + 1 : null
              }
              copiedId={copiedId}
              onCopy={handleCopyItem}
              onTogglePin={handleTogglePin}
              onDelete={handleDeleteItem}
              onUpdateContent={handleUpdateContent}
              onInsertAtCursor={handleInsertAtCursor}
            />
          </div>
        </div>
      )}

      {/* Modals & Overlays */}
      <CaptureModal
        isOpen={isCaptureOpen}
        onClose={() => setIsCaptureOpen(false)}
        onCapture={handleCaptureNewItem}
      />

      <NativeMacModal
        isOpen={isNativeMacOpen}
        onClose={() => setIsNativeMacOpen(false)}
      />

      <SpotlightOverlay
        isOpen={isSpotlightOpen}
        onClose={() => setIsSpotlightOpen(false)}
        items={visibleItems}
        selectedId={selectedItem?.id || null}
        onSelect={(id) => setSelectedId(id)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        copiedId={copiedId}
        onCopy={handleCopyItem}
        onTogglePin={handleTogglePin}
        onDelete={handleDeleteItem}
        onInsertAtCursor={handleInsertAtCursor}
        autoPasteAtCursor={autoPasteAtCursor}
        activeCategory={activeCategory}
        onCategoryChange={setActiveCategory}
      />
    </div>
  );
}
