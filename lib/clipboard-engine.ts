export type ClipboardItemType = 'text' | 'code' | 'image' | 'url' | 'color';

export type CategoryFilter = 'all' | 'pinned' | 'image' | 'code_text' | 'links_colors' | 'rules';

export interface ImageMetadata {
  width: number;
  height: number;
  format: string;
  sizeBytes: number;
  dominantColors: string[];
  ocrText?: string;
}

export interface ClipboardItem {
  id: string;
  type: ClipboardItemType;
  title: string;
  content: string; // Raw text, code, URL, hex color, or image data URI
  sourceApp: string;
  createdAt: number; // Unix timestamp ms
  lastCopiedAt: number; // Unix timestamp ms
  copyCount: number;
  pinned: boolean;
  charCount?: number;
  lineCount?: number;
  language?: string;
  imageMeta?: ImageMetadata;
  tags: string[];
}

export interface FuzzyMatchResult {
  matched: boolean;
  score: number;
}

/**
 * Automatically detects the semantic type of a clipboard text entry.
 */
export function detectContentType(raw: string, explicitImage = false): ClipboardItemType {
  if (explicitImage || raw.startsWith('data:image/')) {
    return 'image';
  }
  const trimmed = raw.trim();

  // Hex, RGB, HSL, or OKLCH single color string
  const colorRegex =
    /^(#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)|hsl\(\s*\d+\s*,\s*\d+%\s*,\s*\d+%\s*\)|oklch\([^)]+\))$/;
  if (colorRegex.test(trimmed)) {
    return 'color';
  }

  // Single URL
  const urlRegex = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;
  if (urlRegex.test(trimmed) && !trimmed.includes('\n')) {
    return 'url';
  }

  // Code heuristics (SQL, JS/TS, Swift, JSON, Bash, HTML/CSS)
  const codeIndicators = [
    /^(import|export|const|let|var|function|interface|type|class|struct|enum)\s+/m,
    /^(SELECT|INSERT|UPDATE|DELETE|CREATE|WITH)\s+.+\s+(FROM|INTO|TABLE|AS)/im,
    /^\s*\{[\s\S]*":\s*[\s\S]*\}\s*$/,
    /(=>|===|!==|\breturn\b|\basync\b|\bawait\b|\bfunc\s+\w+)/,
    /<\/?[a-z][\s\S]*>/i,
  ];
  if (codeIndicators.some((regex) => regex.test(trimmed))) {
    return 'code';
  }

  return 'text';
}

/**
 * Infers programming language for code items.
 */
export function detectCodeLanguage(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (/^(SELECT|INSERT|UPDATE|DELETE|CREATE|WITH)\s+/im.test(trimmed)) return 'SQL';
  if (/(\bimport\s+SwiftUI\b|\bfunc\s+\w+|\bstruct\s+\w+\s*:\s*View)/m.test(trimmed)) return 'Swift';
  if (/^\s*\{[\s\S]*":\s*[\s\S]*\}\s*$/.test(trimmed)) return 'JSON';
  if (/\b(interface|type|const|export|function)\b/.test(trimmed)) return 'TypeScript';
  if (/^(docker|git|npm|brew|curl|ssh)\s+/m.test(trimmed)) return 'Shell';
  return undefined;
}

/**
 * Fast Maccy-style fuzzy and token matching across title, content, OCR text, sourceApp, and tags.
 */
export function fuzzyScoreText(query: string, target: string): FuzzyMatchResult {
  const cleanQuery = query.trim().toLowerCase();
  if (!cleanQuery) return {matched: true, score: 1};

  const cleanTarget = target.toLowerCase();

  // Direct substring match gets highest priority
  const exactIdx = cleanTarget.indexOf(cleanQuery);
  if (exactIdx !== -1) {
    // Bonus if match starts at beginning or word boundary
    const boundaryBonus = exactIdx === 0 || /[\s/_.-]/.test(cleanTarget[exactIdx - 1]) ? 40 : 0;
    return {
      matched: true,
      score: 100 + boundaryBonus - Math.min(exactIdx, 30),
    };
  }

  // Multi-token check: all space-separated tokens must match either by substring or fuzzy subsequence
  const tokens = cleanQuery.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    let totalScore = 0;
    for (const token of tokens) {
      const sub = fuzzyScoreText(token, cleanTarget);
      if (!sub.matched) return {matched: false, score: 0};
      totalScore += sub.score;
    }
    return {matched: true, score: Math.round(totalScore / tokens.length)};
  }

  // Character-by-character subsequence fuzzy match (Maccy style)
  let qIdx = 0;
  let score = 0;
  let consecutiveBonus = 0;

  for (let tIdx = 0; tIdx < cleanTarget.length && qIdx < cleanQuery.length; tIdx++) {
    if (cleanTarget[tIdx] === cleanQuery[qIdx]) {
      score += 10 + consecutiveBonus;
      consecutiveBonus = Math.min(consecutiveBonus + 5, 25);
      qIdx++;
    } else {
      consecutiveBonus = 0;
    }
  }

  if (qIdx === cleanQuery.length) {
    // Penalize overly spread-out subsequence matches on long texts
    const densityRatio = cleanQuery.length / Math.max(cleanTarget.length, 1);
    return {
      matched: true,
      score: Math.max(10, Math.round(score * (0.5 + densityRatio))),
    };
  }

  return {matched: false, score: 0};
}

/**
 * Filters and ranks clipboard items by category, search query, and pinned status.
 */
export function filterAndRankItems(
  items: ClipboardItem[],
  query: string,
  category: CategoryFilter
): ClipboardItem[] {
  // 1. Category filter
  const categoryFiltered = items.filter((item) => {
    if (category === 'all' || category === 'rules') return true;
    if (category === 'pinned') return item.pinned;
    if (category === 'image') return item.type === 'image';
    if (category === 'code_text') return item.type === 'code' || item.type === 'text';
    if (category === 'links_colors') return item.type === 'url' || item.type === 'color';
    return true;
  });

  const cleanQuery = query.trim();
  if (!cleanQuery) {
    // Sort: Pinned items first, then by lastCopiedAt descending
    return [...categoryFiltered].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.lastCopiedAt - a.lastCopiedAt;
    });
  }

  // 2. Fuzzy search across title, content (excluding huge base64/svg payload noise), sourceApp, tags, and OCR text
  const scored: {item: ClipboardItem; score: number}[] = [];

  for (const item of categoryFiltered) {
    const searchableContent =
      item.type === 'image'
        ? `${item.title} ${item.imageMeta?.ocrText || ''} ${item.imageMeta?.format || ''} ${item.imageMeta?.width || ''}x${item.imageMeta?.height || ''}`
        : `${item.title} ${item.content}`;

    const titleMatch = fuzzyScoreText(cleanQuery, item.title);
    const contentMatch = fuzzyScoreText(cleanQuery, searchableContent);
    const appMatch = fuzzyScoreText(cleanQuery, item.sourceApp);
    const tagMatch = fuzzyScoreText(cleanQuery, item.tags.join(' '));

    const bestScore = Math.max(
      titleMatch.matched ? titleMatch.score * 1.25 : 0,
      contentMatch.matched ? contentMatch.score : 0,
      appMatch.matched ? appMatch.score * 0.9 : 0,
      tagMatch.matched ? tagMatch.score * 1.1 : 0
    );

    if (bestScore > 0) {
      scored.push({
        item,
        score: bestScore + (item.pinned ? 15 : 0),
      });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || b.item.lastCopiedAt - a.item.lastCopiedAt)
    .map((entry) => entry.item);
}

/**
 * Deduplicates and inserts or promotes a clipboard item (Maccy behavior).
 * If an item with identical content already exists, updates its lastCopiedAt and increments copyCount.
 */
export function upsertClipboardItem(
  existingItems: ClipboardItem[],
  newItemInput: {
    content: string;
    title?: string;
    sourceApp?: string;
    type?: ClipboardItemType;
    imageMeta?: ImageMetadata;
    tags?: string[];
  },
  ignoredApps: string[] = [],
  nowMs: number = Date.now()
): {items: ClipboardItem[]; upsertedItem: ClipboardItem | null; ignored: boolean} {
  const sourceApp = (newItemInput.sourceApp || 'macOS System').trim();

  // Check if sourceApp is in ignored apps list
  if (
    ignoredApps.some(
      (ignored) => ignored.trim().toLowerCase() === sourceApp.toLowerCase()
    )
  ) {
    return {items: existingItems, upsertedItem: null, ignored: true};
  }

  const trimmedContent = newItemInput.content.trim();
  if (!trimmedContent) {
    return {items: existingItems, upsertedItem: null, ignored: false};
  }

  const duplicateIndex = existingItems.findIndex(
    (item) => item.content.trim() === trimmedContent
  );

  if (duplicateIndex !== -1) {
    const existing = existingItems[duplicateIndex];
    const updated: ClipboardItem = {
      ...existing,
      lastCopiedAt: nowMs,
      copyCount: existing.copyCount + 1,
      sourceApp: newItemInput.sourceApp || existing.sourceApp,
    };
    const remaining = existingItems.filter((_, idx) => idx !== duplicateIndex);
    return {
      items: [updated, ...remaining],
      upsertedItem: updated,
      ignored: false,
    };
  }

  const detectedType = newItemInput.type || detectContentType(trimmedContent);
  const autoTitle =
    newItemInput.title?.trim() ||
    (detectedType === 'image'
      ? 'Imagem Capturada da Área de Transferência'
      : trimmedContent.split('\n')[0].slice(0, 72));

  const created: ClipboardItem = {
    id: `clip_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
    type: detectedType,
    title: autoTitle,
    content: trimmedContent,
    sourceApp,
    createdAt: nowMs,
    lastCopiedAt: nowMs,
    copyCount: 1,
    pinned: false,
    charCount: detectedType === 'image' ? undefined : trimmedContent.length,
    lineCount: detectedType === 'image' ? undefined : trimmedContent.split('\n').length,
    language: detectedType === 'code' ? detectCodeLanguage(trimmedContent) : undefined,
    imageMeta: newItemInput.imageMeta,
    tags:
      newItemInput.tags && newItemInput.tags.length > 0
        ? newItemInput.tags
        : [detectedType.toUpperCase()],
  };

  return {
    items: [created, ...existingItems],
    upsertedItem: created,
    ignored: false,
  };
}

/**
 * Pure text transformation utilities for quick clipboard actions.
 */
export function transformClipboardText(
  content: string,
  mode: 'trim_normalize' | 'uppercase' | 'lowercase' | 'json_pretty' | 'slugify'
): string {
  switch (mode) {
    case 'trim_normalize':
      return content
        .replace(/\r\n/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    case 'uppercase':
      return content.toUpperCase();
    case 'lowercase':
      return content.toLowerCase();
    case 'json_pretty': {
      try {
        const parsed = JSON.parse(content);
        return JSON.stringify(parsed, null, 2);
      } catch {
        return content;
      }
    }
    case 'slugify':
      return content
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
  }
}

/**
 * Formats byte size into human-readable tabular string.
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export const INITIAL_REFERENCE_NOW = 1792938120000;

export interface TextStats {
  charCount: number;
  charCountNoSpaces: number;
  wordCount: number;
  lineCount: number;
  readingTimeSeconds: number;
  readingTimeLabel: string;
  isLongText: boolean;
  progressPercent: number;
}

/**
 * Calculates character count, word count, line count, and estimated reading time (at 200 WPM).
 */
export function calculateTextStats(content: string, wordsPerMinute = 200): TextStats {
  const charCount = content.length;
  const charCountNoSpaces = content.replace(/\s/g, '').length;
  const trimmed = content.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const lineCount = content ? content.split(/\r?\n/).length : 0;

  if (wordCount === 0) {
    return {
      charCount,
      charCountNoSpaces,
      wordCount: 0,
      lineCount,
      readingTimeSeconds: 0,
      readingTimeLabel: '0 s',
      isLongText: false,
      progressPercent: 0,
    };
  }

  const readingTimeSeconds = Math.max(1, Math.ceil((wordCount / wordsPerMinute) * 60));
  const isLongText = wordCount >= 40 || charCount >= 240;

  let readingTimeLabel: string;
  if (readingTimeSeconds < 60) {
    readingTimeLabel = `~${readingTimeSeconds} s`;
  } else {
    const mins = Math.floor(readingTimeSeconds / 60);
    const secs = readingTimeSeconds % 60;
    readingTimeLabel = secs > 0 ? `${mins} min ${secs} s` : `${mins} min`;
  }

  // Visual scale relative to a 250-word long clipboard article/note
  const progressPercent = Math.min(100, Math.max(6, Math.round((wordCount / 250) * 100)));

  return {
    charCount,
    charCountNoSpaces,
    wordCount,
    lineCount,
    readingTimeSeconds,
    readingTimeLabel,
    isLongText,
    progressPercent,
  };
}

/**
 * Formats relative time in concise Portuguese for macOS utility display.
 */
export function formatRelativeTime(
  timestampMs: number,
  nowMs: number = INITIAL_REFERENCE_NOW
): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return 'agora mesmo';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `há ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  return `há ${diffDays} d`;
}

/**
 * Inserts or replaces text at a specific cursor position / selection range.
 */
export function insertTextAtCursor(
  originalText: string,
  textToInsert: string,
  cursorStart: number,
  cursorEnd: number
): {result: string; newCursorPos: number} {
  const safeStart = Math.max(0, Math.min(cursorStart, originalText.length));
  const safeEnd = Math.max(safeStart, Math.min(cursorEnd, originalText.length));
  const before = originalText.slice(0, safeStart);
  const after = originalText.slice(safeEnd);
  const result = before + textToInsert + after;
  const newCursorPos = safeStart + textToInsert.length;
  return {result, newCursorPos};
}

