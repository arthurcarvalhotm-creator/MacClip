'use client';

import React, {useState} from 'react';
import {X, Copy, Check, Download, Terminal, Apple} from 'lucide-react';
import {NATIVE_SWIFT_MACCY_CODE} from '@/lib/seed-data';

interface NativeMacModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function NativeMacModal({isOpen, onClose}: NativeMacModalProps) {
  const [copiedSwift, setCopiedSwift] = useState(false);
  const [copiedCompileCmd, setCopiedCompileCmd] = useState(false);

  if (!isOpen) return null;

  const compileCommand =
    'swiftc -parse-as-library MacClipApp.swift -o MacClip && ./MacClip';

  const handleCopySwift = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(NATIVE_SWIFT_MACCY_CODE).catch(() => {});
    }
    setCopiedSwift(true);
    setTimeout(() => setCopiedSwift(false), 2000);
  };

  const handleDownloadSwift = () => {
    const blob = new Blob([NATIVE_SWIFT_MACCY_CODE], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'MacClipApp.swift';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="native-mac-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-3xl rounded-2xl bg-[#0F172A] border border-slate-800 overflow-hidden flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Apple className="w-5 h-5 text-sky-400" />
            <h2
              id="native-mac-modal-title"
              className="text-base font-semibold text-slate-100"
            >
              Exportar Utilitário Nativo macOS (SwiftUI MenuBarExtra + NSPasteboard)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal de código Swift nativo"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Além de utilizar o <strong>MacClip Web Workspace</strong> diretamente no
            navegador (com suporte a colagem direta via <kbd className="font-mono">⌘V</kbd>
            ), você pode compilar o binário nativo para a barra de menus do macOS Sonoma /
            Sequoia usando o código Swift abaixo, que monitora{' '}
            <code className="font-mono text-sky-300">NSPasteboard.general.changeCount</code>{' '}
            em segundo plano exatamente como o Maccy.
          </p>

          {/* One-line compilation command */}
          <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Terminal className="w-4 h-4 text-emerald-400 shrink-0" />
              <code className="text-xs font-mono text-slate-200 truncate">
                {compileCommand}
              </code>
            </div>
            <button
              type="button"
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  navigator.clipboard.writeText(compileCommand).catch(() => {});
                }
                setCopiedCompileCmd(true);
                setTimeout(() => setCopiedCompileCmd(false), 1800);
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 whitespace-nowrap shrink-0"
            >
              {copiedCompileCmd ? 'Comando Copiado!' : 'Copiar Comando'}
            </button>
          </div>

          {/* Code Header & Actions */}
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-slate-400">
              MacClipApp.swift · AppKit + SwiftUI MenuBarExtra
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopySwift}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {copiedSwift ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Código Swift Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar Código Swift</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadSwift}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar MacClipApp.swift</span>
              </button>
            </div>
          </div>

          <pre className="p-4 rounded-xl bg-[#090D16] border border-slate-800 text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed max-h-[300px] overflow-y-auto">
            {NATIVE_SWIFT_MACCY_CODE}
          </pre>
        </div>
      </div>
    </div>
  );
}
