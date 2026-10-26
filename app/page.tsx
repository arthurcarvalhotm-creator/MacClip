'use client';

import React, {useState, useEffect, useRef, useMemo, useCallback} from 'react';
import {motion, AnimatePresence} from 'motion/react';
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
  Sparkles,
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

  // Active Document / Cursor Target Pad state
  const [testDocumentText, setTestDocumentText] = useState(
    'Alvo do Cursor no macOS (Simulador de Notas / Editor):\n\nClique em qualquer posição deste texto para posicionar o cursor. Ao clicar em qualquer recorte de texto ou imagem à esquerda, ele será inserido diretamente aqui!'
  );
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
  const [cursorPos, setCursorPos] = useState({start: 220, end: 220});
  const targetEditorRef = useRef<HTMLTextAreaElement | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Hydrate from localStorage on client mount
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY_ITEMS);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setItems(parsed);
            setSelectedId(parsed[0].id);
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
    setToastNotice(message);
    setTimeout(() => {
      setToastNotice((prev) => (prev === message ? null : prev));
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

  // Handlers
  const handleCopyItem = useCallback(
    (item: ClipboardItem, customText?: string) => {
      const textToCopy = customText || item.content;
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        navigator.clipboard.writeText(textToCopy).catch(() => {});
      }
      const now = Date.now();
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === item.id
            ? {...entry, lastCopiedAt: now, copyCount: entry.copyCount + 1}
            : entry
        )
      );
      setCopiedId(item.id);
      showToast(
        customText
          ? 'Texto extraído da imagem copiado para a área de transferência'
          : `"${item.title.slice(0, 38)}" copiado para a área de transferência`
      );
      setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev));
      }, 1600);
    },
    [showToast]
  );

  const handleInsertAtCursor = useCallback(
    (item: ClipboardItem, customText?: string) => {
      // 1. Copia para o clipboard do sistema
      handleCopyItem(item, customText);

      // 2. Insere diretamente na posição do cursor do documento/editor de teste
      if (item.type === 'image') {
        const newImg = {
          id: `doc_img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          title: item.title,
          content: item.content,
          format: item.imageMeta?.format || 'PNG',
          width: item.imageMeta?.width || 1280,
          height: item.imageMeta?.height || 720,
        };
        setTestDocumentImages((prev) => [newImg, ...prev]);
        showToast(`Imagem "${item.title.slice(0, 32)}" inserida diretamente no cursor!`);
      } else {
        const textToInsert = customText || item.content;
        setTestDocumentText((prev) => {
          const {start, end} = cursorPos;
          const {result, newCursorPos} = insertTextAtCursor(prev, textToInsert, start, end);
          setCursorPos({start: newCursorPos, end: newCursorPos});

          // Restaura foco e seleção após a inserção
          setTimeout(() => {
            if (targetEditorRef.current) {
              targetEditorRef.current.focus();
              targetEditorRef.current.setSelectionRange(newCursorPos, newCursorPos);
            }
          }, 50);

          return result;
        });
        showToast('Texto inserido diretamente na posição do cursor!');
      }
    },
    [handleCopyItem, cursorPos, showToast]
  );

  const handleTogglePin = useCallback(
    (id: string) => {
      setItems((prev) =>
        prev.map((entry) => {
          if (entry.id !== id) return entry;
          const nextPinned = !entry.pinned;
          showToast(
            nextPinned
              ? 'Item fixado no topo do histórico (Maccy Pin)'
              : 'Item desafixado do topo'
          );
          return {...entry, pinned: nextPinned};
        })
      );
    },
    [showToast]
  );

  const handleDeleteItem = useCallback(
    (id: string) => {
      setItems((prev) => {
        const next = prev.filter((entry) => entry.id !== id);
        return next;
      });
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
                  title: `Imagem Colada via ⌘V (${img.naturalWidth || 1280}×${
                    img.naturalHeight || 720
                  })`,
                  sourceApp: 'macOS Pasteboard (⌘V)',
                  type: 'image',
                  imageMeta: {
                    width: img.naturalWidth || 1280,
                    height: img.naturalHeight || 720,
                    format: blob.type.replace('image/', '').toUpperCase() || 'PNG',
                    sizeBytes: blob.size || 180000,
                    dominantColors: ['#0F172A', '#38BDF8', '#10B981'],
                    ocrText: 'Imagem capturada diretamente da área de transferência',
                  },
                  tags: ['Imagem', '⌘V'],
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
          sourceApp: 'macOS Pasteboard (⌘V)',
        });
        e.preventDefault();
      }
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [handleCaptureNewItem]);

  // Global Maccy Keyboard Shortcuts (↑, ↓, Enter, ⌘K, ⌘P, ⌘1..⌘9)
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

      // Cmd+K or Cmd+F focuses search bar
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSpotlightOpen((prev) => !prev);
        return;
      }

      // ⌘1 .. ⌘9 quick copy
      if ((e.metaKey || e.ctrlKey) && /^[1-9]$/.test(e.key)) {
        const idx = parseInt(e.key, 10) - 1;
        if (visibleItems[idx]) {
          e.preventDefault();
          setSelectedId(visibleItems[idx].id);
          handleCopyItem(visibleItems[idx]);
        }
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
        handleCopyItem(selectedItem);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'p' && selectedItem) {
        e.preventDefault();
        handleTogglePin(selectedItem.id);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visibleItems, selectedIndex, selectedItem, handleCopyItem, handleTogglePin]);

  // Counts per category for sidebar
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
    pinned: 'Fixados (Maccy Pins)',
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
      {/* macOS Native Top Menu Bar Simulation */}
      <div className="w-full bg-slate-950/90 backdrop-blur-md border-b border-slate-800/80 px-4 py-1.5 flex items-center justify-between text-xs text-slate-300 select-none z-30">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5 font-semibold text-slate-100">
            <Apple className="w-3.5 h-3.5 text-slate-200" />
            <span className="text-xs font-bold tracking-tight">MacClip</span>
          </div>
          <div className="hidden sm:flex items-center gap-3 text-[11px] text-slate-400">
            <span className="hover:text-slate-200 cursor-default">Arquivo</span>
            <span className="hover:text-slate-200 cursor-default">Editar</span>
            <span className="hover:text-slate-200 cursor-default">Histórico</span>
            <span className="hover:text-slate-200 cursor-default">Janela</span>
            <span className="hover:text-slate-200 cursor-default">Ajuda</span>
          </div>
        </div>

        {/* Menu Bar Status Items & Quick Launchers (MenuBarExtra) */}
        <div className="flex items-center gap-3 text-[11px]">
          {/* Quick toggle for single-click direct cursor insertion */}
          <button
            type="button"
            onClick={() => {
              setAutoPasteAtCursor((prev) => !prev);
              showToast(
                !autoPasteAtCursor
                  ? 'Inserção com 1 clique no cursor ATIVADA'
                  : 'Inserção com 1 clique no cursor DESATIVADA'
              );
            }}
            className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
              autoPasteAtCursor
                ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40'
                : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
            }`}
            title="Ao clicar em qualquer recorte, ele é colado/inserido diretamente onde o cursor do mouse/teclado está"
          >
            <MousePointerClick className="w-3 h-3 text-emerald-400 shrink-0" />
            <span className="hidden sm:inline">1 Clique = Colar no Cursor:</span>
            <span className="font-semibold">{autoPasteAtCursor ? 'ON' : 'OFF'}</span>
          </button>

          {/* Menu Bar Extra Launcher: Open Floating Module from Menu Bar */}
          <button
            type="button"
            onClick={() => setIsSpotlightOpen(true)}
            className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-sky-950/60 hover:bg-sky-900/80 text-sky-300 border border-sky-500/40 transition-colors cursor-pointer"
            title="Barra de Tarefas / Menu Bar do macOS: Abrir Módulo Flutuante Global"
          >
            <Paperclip className="w-3 h-3 text-sky-400" />
            <span className="font-medium">Barra de Tarefas</span>
            <span className="text-[10px] bg-sky-800/60 px-1 py-0.2 rounded font-mono">⌥V</span>
          </button>

          {/* macOS clock simulation */}
          <div className="hidden md:flex items-center gap-2 text-slate-400 font-mono text-[11px] tabular-nums pl-1 border-l border-slate-800">
            <span>Seg 10:42</span>
          </div>
        </div>
      </div>

      {/* Top Bar Contract: Zone 1 Brand Wordmark — Zone 2 Navigation Links — Zone 3 Primary Action */}
      <header className="flex items-center justify-between gap-8 px-6 py-3.5 border-b border-slate-800 bg-[#0B1120]">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveCategory('all');
          }}
          className="text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
        >
          MacClip
        </a>

        {/* Zone 2: 4–5 clean single-line text navigation links */}
        <nav
          aria-label="Navegação principal"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400"
        >
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeCategory === 'all' ? 'text-white underline underline-offset-8 decoration-sky-400' : ''
            }`}
          >
            Histórico Geral
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('image')}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeCategory === 'image' ? 'text-white underline underline-offset-8 decoration-sky-400' : ''
            }`}
          >
            Imagens ({counts.image})
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('pinned')}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeCategory === 'pinned' ? 'text-white underline underline-offset-8 decoration-sky-400' : ''
            }`}
          >
            Fixados ({counts.pinned})
          </button>
          <button
            type="button"
            onClick={() => setIsSpotlightOpen(true)}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Modo Flutuante (Cmd+K)
          </button>
          <button
            type="button"
            onClick={() => setIsNativeMacOpen(true)}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            App Nativo Swift
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setIsCaptureOpen(true)}
            className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Capturar Item</span>
          </button>
        </div>
      </header>

      {/* Main 3-Column macOS Workspace Layout */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-[calc(100vh-57px)]">
        {/* Left Sidebar Navigation (240px–280px equivalent -> 2 cols on lg) */}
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
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    activeCategory === 'all'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span>Todos os Itens</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-400">{counts.all}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveCategory('pinned')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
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
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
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
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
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
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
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
                Preferências macOS
              </div>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setActiveCategory('rules')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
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
                  onClick={() => setIsSpotlightOpen(true)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-900 transition-colors whitespace-nowrap"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Command className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span>Popup Maccy</span>
                  </span>
                  <span className="font-mono text-slate-500">Cmd+K</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsNativeMacOpen(true)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-900 transition-colors whitespace-nowrap"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Apple className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                    <span>Código Swift</span>
                  </span>
                  <span className="font-mono text-slate-500">Xcode</span>
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Storage & Maintenance Actions */}
          <div className="pt-4 border-t border-slate-800/80 space-y-2">
            <button
              type="button"
              onClick={handleClearUnpinned}
              className="w-full px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-rose-300 hover:bg-rose-950/30 border border-slate-800/80 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpar Não Fixados</span>
            </button>
            <button
              type="button"
              onClick={handleRestoreDefaults}
              className="w-full px-3 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-900 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar Exemplos</span>
            </button>
          </div>
        </aside>

        {/* Center Column: Search Bar + High-Density Maccy Clipboard History List (5 cols on lg) */}
        <main className="lg:col-span-5 flex flex-col bg-[#0F172A] border-r border-slate-800 h-full overflow-hidden">
          {/* Search & Breadcrumb Toolbar */}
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
                {visibleItems.length} {visibleItems.length === 1 ? 'registro' : 'registros'}
              </div>
            </div>

            {/* Instant Fuzzy Search Input */}
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
              <label htmlFor="maccy-search-input" className="sr-only">
                Buscar no histórico da área de transferência
              </label>
              <input
                ref={searchInputRef}
                id="maccy-search-input"
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (activeCategory === 'rules') {
                    setActiveCategory('all');
                  }
                }}
                placeholder="Buscar por texto, OCR da imagem, app ou cor hex (Cmd+F)..."
                className="w-full pl-9 pr-16 py-2.5 rounded-xl bg-[#090D16] border border-slate-700/80 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500 transition-colors"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpar busca"
                  className="absolute right-2.5 px-2 py-0.5 rounded bg-slate-800 text-xs text-slate-300 hover:text-white"
                >
                  Limpar
                </button>
              ) : (
                <kbd className="absolute right-3 text-[11px] font-mono text-slate-500 pointer-events-none">
                  Cmd+F
                </kbd>
              )}
            </div>
          </div>

          {/* Toast Feedback Banner when action occurs */}
          {toastNotice && (
            <div
              role="status"
              aria-live="polite"
              className="px-4 py-2 bg-sky-950/90 border-b border-sky-800/80 text-xs text-sky-200 flex items-center justify-between"
            >
              <span>{toastNotice}</span>
              <button
                type="button"
                onClick={() => setToastNotice(null)}
                aria-label="Fechar aviso"
                className="text-sky-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Active Cursor Target Workspace (Simulates the active app / document on macOS) */}
          <div className="bg-[#0D1424] border-b border-slate-800 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MousePointerClick className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-xs font-semibold text-slate-200">
                  Alvo Ativo do Cursor (Simulador de Editor no macOS)
                </span>
                <span className="text-[10px] bg-emerald-950/80 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.5 rounded font-mono">
                  1 Clique = Inserir no Cursor
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCursorPadOpen((prev) => !prev)}
                  className="text-[11px] text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                >
                  {isCursorPadOpen ? 'Ocultar' : 'Expandir'}
                </button>
              </div>
            </div>

            {isCursorPadOpen && (
              <div className="space-y-2.5">
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Posicione o cursor onde desejar no texto abaixo. Ao clicar em qualquer recorte de texto ou imagem no histórico, ele será inserido imediatamente onde está o cursor, dispensando atalhos de números ou novo copiar e colar!
                </p>

                <div className="relative">
                  <textarea
                    ref={targetEditorRef}
                    value={testDocumentText}
                    onChange={(e) => {
                      setTestDocumentText(e.target.value);
                      setCursorPos({
                        start: e.target.selectionStart,
                        end: e.target.selectionEnd,
                      });
                    }}
                    onSelect={(e) => {
                      const target = e.target as HTMLTextAreaElement;
                      setCursorPos({
                        start: target.selectionStart,
                        end: target.selectionEnd,
                      });
                    }}
                    onClick={(e) => {
                      const target = e.target as HTMLTextAreaElement;
                      setCursorPos({
                        start: target.selectionStart,
                        end: target.selectionEnd,
                      });
                    }}
                    onKeyUp={(e) => {
                      const target = e.target as HTMLTextAreaElement;
                      setCursorPos({
                        start: target.selectionStart,
                        end: target.selectionEnd,
                      });
                    }}
                    rows={3}
                    className="w-full p-2.5 rounded-lg bg-[#080C14] border border-slate-700/80 text-xs text-slate-200 font-mono focus:outline-none focus:border-emerald-500 transition-colors resize-y"
                    placeholder="Clique aqui para posicionar o cursor..."
                  />
                  <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono mt-1 px-1">
                    <span>
                      Cursor no caractere: <strong className="text-emerald-400">{cursorPos.start}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setTestDocumentText('Texto limpo. Posicione o cursor aqui e clique em qualquer recorte: ');
                        setTestDocumentImages([]);
                        setCursorPos({start: 62, end: 62});
                      }}
                      className="text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
                    >
                      Limpar Editor
                    </button>
                  </div>
                </div>

                {/* Inserted Images stream at cursor */}
                {testDocumentImages.length > 0 && (
                  <div className="p-2 rounded-lg bg-[#080C14] border border-emerald-500/30 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-emerald-300 font-medium">
                      <span>Imagens inseridas no cursor ({testDocumentImages.length}):</span>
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
                          <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity p-1 text-[9px] text-slate-200 flex flex-col justify-end truncate">
                            <span className="truncate">{img.title}</span>
                            <span className="font-mono text-[8px] text-emerald-300">
                              {img.width}×{img.height}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Privacy & Ignored Apps View vs Clipboard List View */}
          {activeCategory === 'rules' ? (
            <div className="p-5 space-y-5 overflow-y-auto flex-1">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Filtro de Privacidade por Aplicativo (Maccy Ignore Rules)
                </h2>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Recortes originados nos aplicativos abaixo são automaticamente descartados
                  para proteger senhas, chaves privadas e credenciais sensíveis no macOS.
                </p>
              </div>

              <form onSubmit={handleAddIgnoredApp} className="space-y-2">
                <label
                  htmlFor="ignore-app-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  Adicionar Aplicativo macOS à Lista de Bloqueio
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="ignore-app-input"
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
                      aria-label={`Remover ${app} da lista de bloqueio`}
                      className="text-xs text-slate-400 hover:text-rose-400"
                    >
                      Remover
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : visibleItems.length === 0 ? (
            /* Empty State */
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <FileText className="w-10 h-10 text-slate-600 mb-3" />
              <h2 className="text-base font-semibold text-slate-200">
                Nenhum recorte encontrado
              </h2>
              <p className="text-xs text-slate-400 max-w-xs mt-1 leading-relaxed">
                {searchQuery
                  ? `Nenhum item corresponde à busca "${searchQuery}". Tente outro termo ou limpe o filtro.`
                  : 'Sua lista nesta categoria está vazia. Capture um novo item ou restaure os dados de exemplo.'}
              </p>
              <div className="flex items-center gap-2 mt-4">
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    Limpar Filtro de Busca
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleRestoreDefaults}
                    className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    Restaurar Dados de Exemplo
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* High-Density Maccy Item Rows with Smooth Pin Reordering & Delete Exit Animations */
            <div
              role="listbox"
              aria-label="Itens do histórico da área de transferência"
              className="flex-1 overflow-y-auto divide-y divide-slate-800/70 relative"
            >
              <AnimatePresence initial={false} mode="popLayout">
                {visibleItems.map((item, idx) => {
                  const isSelected = selectedItem?.id === item.id;
                  const isCopied = copiedId === item.id;
                  const shortcutNum = idx < 9 ? idx + 1 : null;

                  return (
                    <motion.div
                      key={item.id}
                      layout="position"
                      initial={{opacity: 0, y: -8, scale: 0.99}}
                      animate={{opacity: 1, y: 0, scale: 1}}
                      exit={{opacity: 0, x: -24, scale: 0.97}}
                      transition={{
                        duration: 0.18,
                        ease: [0.16, 1, 0.3, 1],
                        layout: {duration: 0.2, ease: [0.16, 1, 0.3, 1]},
                      }}
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        setSelectedId(item.id);
                        if (autoPasteAtCursor) {
                          handleInsertAtCursor(item);
                        }
                      }}
                      onDoubleClick={() => handleCopyItem(item)}
                      className={`group flex items-center justify-between gap-3 px-4 py-3 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-sky-500/15 text-white'
                          : 'hover:bg-slate-800/50 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {/* Visual Thumbnail or Semantic Icon */}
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

                        {/* Title + Unboxed Metadata Line */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <AnimatePresence initial={false}>
                              {item.pinned && (
                                <motion.span
                                  key="pin-badge"
                                  initial={{opacity: 0, scale: 0.5, rotate: -35}}
                                  animate={{opacity: 1, scale: 1, rotate: 0}}
                                  exit={{opacity: 0, scale: 0.5, rotate: 35}}
                                  transition={{duration: 0.16, ease: [0.16, 1, 0.3, 1]}}
                                  className="inline-flex shrink-0"
                                >
                                  <Pin
                                    aria-label="Fixado"
                                    className="w-3.5 h-3.5 text-amber-400"
                                  />
                                </motion.span>
                              )}
                            </AnimatePresence>
                            <span className="text-xs sm:text-sm font-medium text-slate-100 truncate">
                              {item.title}
                            </span>
                          </div>

                          {/* Zero-Pill Unboxed Metadata with · separators */}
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

                      {/* Right Quick Actions (Direct Insert at Cursor, Pin, Delete & Copy Shortcut) */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleInsertAtCursor(item);
                          }}
                          aria-label={`Inserir ${item.title} no cursor`}
                          title="Inserir diretamente onde está o cursor (sem Cmd+V)"
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-md bg-emerald-950/80 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-900 transition-colors cursor-pointer"
                        >
                          <MousePointerClick className="w-3 h-3" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTogglePin(item.id);
                          }}
                          aria-label={
                            item.pinned
                              ? `Desafixar item ${item.title}`
                              : `Fixar item ${item.title}`
                          }
                          className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                            item.pinned
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                              : 'opacity-0 group-hover:opacity-100 focus:opacity-100 bg-slate-800/80 text-slate-400 border-slate-700 hover:text-amber-300'
                          }`}
                        >
                          <Pin className="w-3 h-3" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteItem(item.id);
                          }}
                          aria-label={`Excluir item ${item.title}`}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-md bg-slate-800/80 text-slate-400 border border-slate-700 hover:text-rose-400 hover:border-rose-500/40 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopyItem(item);
                          }}
                          aria-label={`Copiar ${item.title}`}
                          className={`px-2.5 py-1 rounded-md text-xs font-mono tabular-nums border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            isCopied
                              ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                              : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-sky-600 hover:text-white hover:border-sky-500'
                          }`}
                        >
                          {isCopied ? (
                            <span className="flex items-center gap-1">
                              <Check className="w-3 h-3" />
                              <span>Copiado</span>
                            </span>
                          ) : shortcutNum ? (
                            `Cmd+${shortcutNum}`
                          ) : (
                            'Copiar'
                          )}
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </main>

        {/* Right Column: Live Inspector & Image/Code Tools (5 cols on lg) */}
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
        onInsertAtCursor={handleInsertAtCursor}
        autoPasteAtCursor={autoPasteAtCursor}
      />
    </div>
  );
}
