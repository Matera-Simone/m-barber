import './globals.css';
import type { ReactNode } from 'react';
import { Inter, JetBrains_Mono, Zilla_Slab } from 'next/font/google';

const zillaSlab = Zilla_Slab({
  subsets: ['latin'],
  weight: ['600'],
  variable: '--font-heading',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata = {
  title: 'AI Receptionist',
  description: 'Prototipo — assistente di prenotazione via WhatsApp',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="it" className={`${zillaSlab.variable} ${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="bg-paper font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
