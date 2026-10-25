import type {Metadata} from 'next';
import {Plus_Jakarta_Sans, JetBrains_Mono} from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'MacClip — Gerenciador de Clipboard macOS',
  description:
    'Gerenciador de histórico da área de transferência inspirado no Maccy para macOS, com busca rápida fuzzy, suporte avançado a imagens, fixação de itens e atalhos de teclado.',
  openGraph: {
    title: 'MacClip — Gerenciador de Clipboard macOS',
    description:
      'Gerenciador de histórico da área de transferência inspirado no Maccy para macOS, com busca rápida fuzzy, suporte avançado a imagens, fixação de itens e atalhos de teclado.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'MacClip — Gerenciador de Clipboard macOS',
    description:
      'Gerenciador de histórico da área de transferência inspirado no Maccy para macOS, com busca rápida fuzzy, suporte avançado a imagens, fixação de itens e atalhos de teclado.',
  },
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html lang="pt-BR" className={`${plusJakarta.variable} ${jetbrainsMono.variable} dark`}>
      <body
        suppressHydrationWarning
        className="bg-[#0F172A] text-slate-100 antialiased selection:bg-sky-500/30 selection:text-sky-100"
        style={{fontFamily: 'var(--font-sans), sans-serif'}}
      >
        {children}
      </body>
    </html>
  );
}
