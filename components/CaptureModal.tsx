'use client';

import React, {useState, useRef} from 'react';
import {X, Upload, Image as ImageIcon, FileText, Sparkles, AlertCircle} from 'lucide-react';
import type {ClipboardItemType, ImageMetadata} from '@/lib/clipboard-engine';

interface CaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (input: {
    content: string;
    title?: string;
    sourceApp?: string;
    type?: ClipboardItemType;
    imageMeta?: ImageMetadata;
    tags?: string[];
  }) => {ignored: boolean};
}

export default function CaptureModal({isOpen, onClose, onCapture}: CaptureModalProps) {
  const [mode, setMode] = useState<'text' | 'image'>('text');
  const [title, setTitle] = useState('');
  const [sourceApp, setSourceApp] = useState('CleanShot X');
  const [textContent, setTextContent] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [imageMeta, setImageMeta] = useState<ImageMetadata | undefined>(undefined);
  const [ocrText, setOcrText] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) return;

      const img = new window.Image();
      img.onload = () => {
        setImageDataUrl(result);
        setImageMeta({
          width: img.naturalWidth || 1280,
          height: img.naturalHeight || 720,
          format: file.type.replace('image/', '').toUpperCase() || 'PNG',
          sizeBytes: file.size || 245000,
          dominantColors: ['#0F172A', '#38BDF8', '#10B981', '#F59E0B'],
          ocrText: ocrText.trim() || file.name,
        });
        if (!title.trim()) {
          setTitle(`Captura de Imagem — ${file.name}`);
        }
        setErrorMessage(null);
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateDiagramImage = () => {
    const label = title.trim() || 'Mockup Retina macOS — Captura de Tela';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" width="800" height="450">
      <rect width="800" height="450" fill="#0B1120"/>
      <rect x="40" y="40" width="720" height="370" rx="14" fill="#1E293B" stroke="#38BDF8" stroke-width="2"/>
      <circle cx="72" cy="70" r="6" fill="#EF4444"/>
      <circle cx="92" cy="70" r="6" fill="#F59E0B"/>
      <circle cx="112" cy="70" r="6" fill="#10B981"/>
      <text x="400" y="215" text-anchor="middle" fill="#F8FAFC" font-family="monospace" font-weight="bold" font-size="22">${label.replace(
        /[<>]/g,
        ''
      )}</text>
      <text x="400" y="255" text-anchor="middle" fill="#38BDF8" font-family="monospace" font-size="15">1600 × 900 px · PNG Retina · NSPasteboard Image</text>
    </svg>`;
    const uri = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    setImageDataUrl(uri);
    setImageMeta({
      width: 1600,
      height: 900,
      format: 'PNG / SVG',
      sizeBytes: 312400,
      dominantColors: ['#0B1120', '#1E293B', '#38BDF8', '#10B981'],
      ocrText: `${label} 1600x900 PNG Retina NSPasteboard`,
    });
    if (!title.trim()) {
      setTitle(label);
    }
    setErrorMessage(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (mode === 'text') {
      if (!textContent.trim()) {
        setErrorMessage('Digite ou cole um conteúdo de texto, código, cor ou URL para salvar.');
        return;
      }
      const res = onCapture({
        content: textContent,
        title: title.trim() || undefined,
        sourceApp: sourceApp.trim() || 'macOS System',
      });
      if (res.ignored) {
        setErrorMessage(
          `O aplicativo "${sourceApp}" está na lista de ignorados por privacidade (tipo Maccy).`
        );
        return;
      }
    } else {
      if (!imageDataUrl.trim()) {
        setErrorMessage('Selecione um arquivo de imagem ou gere um quadro visual primeiro.');
        return;
      }
      const res = onCapture({
        content: imageDataUrl,
        title: title.trim() || 'Imagem Capturada no macOS',
        sourceApp: sourceApp.trim() || 'CleanShot X',
        type: 'image',
        imageMeta: {
          ...(imageMeta || {
            width: 1600,
            height: 900,
            format: 'PNG',
            sizeBytes: 312400,
            dominantColors: ['#0F172A', '#38BDF8', '#10B981'],
          }),
          ocrText: ocrText.trim() || imageMeta?.ocrText || title.trim(),
        },
        tags: ['Imagem', 'Screenshot'],
      });
      if (res.ignored) {
        setErrorMessage(
          `O aplicativo "${sourceApp}" está na lista de ignorados por privacidade.`
        );
        return;
      }
    }

    // Reset and close
    setTitle('');
    setTextContent('');
    setImageDataUrl('');
    setOcrText('');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="capture-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-xl rounded-2xl bg-[#0F172A] border border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <h2 id="capture-modal-title" className="text-base font-semibold text-slate-100">
            Capturar Novo Item na Área de Transferência
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de captura"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Mode Tabs */}
          <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('text');
                setErrorMessage(null);
              }}
              className={`flex-1 py-2 px-3 rounded-md text-xs font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                mode === 'text'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Texto, Código, Link ou Cor Hex</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('image');
                setErrorMessage(null);
              }}
              className={`flex-1 py-2 px-3 rounded-md text-xs font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                mode === 'image'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Imagem / Screenshot (PNG, SVG, JPG)</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="capture-title"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Título Descritivo (opcional)
              </label>
              <input
                id="capture-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Credencial Staging ou Screenshot Header"
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label
                htmlFor="capture-source-app"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Aplicativo macOS de Origem
              </label>
              <select
                id="capture-source-app"
                value={sourceApp}
                onChange={(e) => setSourceApp(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
              >
                <option value="CleanShot X">CleanShot X</option>
                <option value="Figma">Figma</option>
                <option value="Xcode">Xcode</option>
                <option value="Warp">Warp Terminal</option>
                <option value="Safari">Safari</option>
                <option value="TablePlus">TablePlus</option>
                <option value="Linear">Linear</option>
                <option value="1Password">1Password (Testar Bloqueio)</option>
              </select>
            </div>
          </div>

          {mode === 'text' ? (
            <div>
              <label
                htmlFor="capture-content-textarea"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Conteúdo do Recorte (detecta automaticamente Código, URL, Cor Hex ou Texto)
              </label>
              <textarea
                id="capture-content-textarea"
                rows={5}
                value={textContent}
                onChange={(e) => {
                  setTextContent(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Cole ou digite texto, snippet SQL/Swift/TS, URL ou código #HEX..."
                className="w-full p-3 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 border border-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Enviar Imagem do Mac</span>
                </button>

                <button
                  type="button"
                  onClick={handleGenerateDiagramImage}
                  className="px-3.5 py-2 rounded-lg bg-sky-950 hover:bg-sky-900 text-xs font-medium text-sky-300 border border-sky-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Gerar Screenshot Retina de Teste</span>
                </button>
              </div>

              {imageDataUrl && (
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center gap-4">
                  <img
                    src={imageDataUrl}
                    alt="Prévia da imagem capturada"
                    referrerPolicy="no-referrer"
                    className="w-28 h-16 object-cover rounded border border-slate-700 shrink-0"
                  />
                  <div className="text-xs text-slate-300 font-mono tabular-nums space-y-0.5">
                    <div className="font-sans font-medium text-slate-100">
                      Imagem Pronta para o Histórico
                    </div>
                    <div>
                      Resolução: {imageMeta?.width || 1600} × {imageMeta?.height || 900} px
                    </div>
                    <div>Formato: {imageMeta?.format || 'PNG'}</div>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="capture-ocr-input"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Texto Indexável na Imagem (Live Text / OCR para busca rápida)
                </label>
                <input
                  id="capture-ocr-input"
                  type="text"
                  value={ocrText}
                  onChange={(e) => setOcrText(e.target.value)}
                  placeholder="Ex.: Diagrama de Arquitetura Kubernetes Cluster Produção"
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-950/60 border border-rose-800/80 text-xs text-rose-200 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              Salvar no Histórico
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
