import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectContentType,
  detectCodeLanguage,
  fuzzyScoreText,
  filterAndRankItems,
  upsertClipboardItem,
  transformClipboardText,
  formatBytes,
  calculateTextStats,
  insertTextAtCursor,
  type ClipboardItem,
} from './clipboard-engine.ts';

test('detectContentType identifies colors, URLs, code, images, and plain text', () => {
  assert.equal(detectContentType('#0F172A'), 'color');
  assert.equal(detectContentType('rgb(15, 23, 42)'), 'color');
  assert.equal(detectContentType('https://developer.apple.com/documentation/appkit/nspasteboard'), 'url');
  assert.equal(detectContentType('SELECT id, email FROM users WHERE active = true;'), 'code');
  assert.equal(detectContentType('const x = () => 42;'), 'code');
  assert.equal(detectContentType('data:image/svg+xml;utf8,<svg></svg>'), 'image');
  assert.equal(detectContentType('Reunião de alinhamento às 14h30 com equipe de produto'), 'text');
});

test('detectCodeLanguage identifies SQL, Swift, JSON, and TypeScript', () => {
  assert.equal(detectCodeLanguage('SELECT * FROM orders WHERE total > 100'), 'SQL');
  assert.equal(detectCodeLanguage('import SwiftUI\nstruct MaccyView: View {}'), 'Swift');
  assert.equal(detectCodeLanguage('{"app": "MacClip", "version": 2}'), 'JSON');
  assert.equal(detectCodeLanguage('export interface User { id: string }'), 'TypeScript');
});

test('fuzzyScoreText matches exact substrings and character subsequences', () => {
  const exact = fuzzyScoreText('postgres', 'docker run --name postgres-local -p 5432:5432');
  assert.equal(exact.matched, true);
  assert.ok(exact.score >= 100);

  const fuzzy = fuzzyScoreText('mcy', 'Maccy Clipboard Manager');
  assert.equal(fuzzy.matched, true);
  assert.ok(fuzzy.score > 0);

  const noMatch = fuzzyScoreText('kubernetes', 'Reunião de design no Figma');
  assert.equal(noMatch.matched, false);
});

test('upsertClipboardItem deduplicates identical entries and respects ignored source apps', () => {
  const initial: ClipboardItem[] = [];
  const t1 = 1700000000000;

  const first = upsertClipboardItem(
    initial,
    {content: 'brew install --cask maccy', sourceApp: 'Warp'},
    ['1Password', 'Acesso às Chaves'],
    t1
  );
  assert.equal(first.ignored, false);
  assert.equal(first.items.length, 1);
  assert.equal(first.items[0].copyCount, 1);

  // Duplicate copy promotes item and increments copyCount
  const second = upsertClipboardItem(
    first.items,
    {content: 'brew install --cask maccy', sourceApp: 'Terminal'},
    ['1Password'],
    t1 + 5000
  );
  assert.equal(second.items.length, 1);
  assert.equal(second.items[0].copyCount, 2);
  assert.equal(second.items[0].lastCopiedAt, t1 + 5000);

  // Ignored source app is rejected
  const ignoredAttempt = upsertClipboardItem(
    second.items,
    {content: 'super-secret-password-99', sourceApp: '1Password'},
    ['1Password', 'Acesso às Chaves'],
    t1 + 9000
  );
  assert.equal(ignoredAttempt.ignored, true);
  assert.equal(ignoredAttempt.items.length, 1);
});

test('filterAndRankItems filters by category and ranks fuzzy search matches', () => {
  const items: ClipboardItem[] = [
    {
      id: '1',
      type: 'image',
      title: 'Wireframe Dashboard macOS Sonoma',
      content: 'data:image/svg+xml;utf8,<svg></svg>',
      sourceApp: 'CleanShot X',
      createdAt: 1000,
      lastCopiedAt: 2000,
      copyCount: 3,
      pinned: false,
      imageMeta: {
        width: 1920,
        height: 1080,
        format: 'PNG',
        sizeBytes: 420800,
        dominantColors: ['#0F172A', '#38BDF8'],
        ocrText: 'Revenue Analytics Q4 Sonoma',
      },
      tags: ['UI', 'Screenshot'],
    },
    {
      id: '2',
      type: 'code',
      title: 'Query PostgreSQL Índices',
      content: 'SELECT indexname, indexdef FROM pg_indexes WHERE tablename = \'events\';',
      sourceApp: 'TablePlus',
      createdAt: 1500,
      lastCopiedAt: 3000,
      copyCount: 5,
      pinned: true,
      tags: ['SQL', 'Database'],
    },
  ];

  const onlyImages = filterAndRankItems(items, '', 'image');
  assert.equal(onlyImages.length, 1);
  assert.equal(onlyImages[0].id, '1');

  const ocrSearch = filterAndRankItems(items, 'Sonoma', 'all');
  assert.equal(ocrSearch.length, 1);
  assert.equal(ocrSearch[0].id, '1');
});

test('transformClipboardText transforms JSON, slug, and whitespace accurately', () => {
  assert.equal(
    transformClipboardText('{"a":1,"b":2}', 'json_pretty'),
    '{\n  "a": 1,\n  "b": 2\n}'
  );
  assert.equal(
    transformClipboardText('Histórico da Área de Transferência!', 'slugify'),
    'historico-da-area-de-transferencia'
  );
  assert.equal(formatBytes(2048), '2.0 KB');
});

test('calculateTextStats computes characters, words, lines, and reading time accurately', () => {
  const shortStats = calculateTextStats('Olá mundo macOS');
  assert.equal(shortStats.wordCount, 3);
  assert.equal(shortStats.charCount, 15);
  assert.equal(shortStats.charCountNoSpaces, 13);
  assert.equal(shortStats.lineCount, 1);
  assert.equal(shortStats.isLongText, false);
  assert.equal(shortStats.readingTimeSeconds, 1);

  // 250 words -> 75 seconds at 200 WPM -> "1 min 15 s"
  const longText = Array.from({length: 250}, (_, i) => `palavra${i + 1}`).join(' ');
  const longStats = calculateTextStats(longText, 200);
  assert.equal(longStats.wordCount, 250);
  assert.equal(longStats.isLongText, true);
  assert.equal(longStats.readingTimeSeconds, 75);
  assert.equal(longStats.readingTimeLabel, '1 min 15 s');
  assert.equal(longStats.progressPercent, 100);
});

test('insertTextAtCursor inserts or replaces text at cursor position accurately', () => {
  const initial = 'Olá !';
  // Insert 'Mundo' between 'Olá ' (index 4) and '!'
  const res1 = insertTextAtCursor(initial, 'Mundo', 4, 4);
  assert.equal(res1.result, 'Olá Mundo!');
  assert.equal(res1.newCursorPos, 9);

  // Replace selection 'Mundo' (indices 4 to 9) with 'macOS'
  const res2 = insertTextAtCursor(res1.result, 'macOS', 4, 9);
  assert.equal(res2.result, 'Olá macOS!');
  assert.equal(res2.newCursorPos, 9);

  // Appends cleanly when cursor is at end
  const res3 = insertTextAtCursor('Texto', ' Final', 5, 5);
  assert.equal(res3.result, 'Texto Final');
  assert.equal(res3.newCursorPos, 11);
});


