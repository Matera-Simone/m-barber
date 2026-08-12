import './globals.css';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Inter, JetBrains_Mono, Zilla_Slab } from 'next/font/google';
import RegisterServiceWorker from './components/RegisterServiceWorker';
import SplashScreen from './components/SplashScreen';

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

// appleWebApp e icons.apple generano i meta/link tag che iOS legge per
// l'installazione da home screen (non guarda il web manifest come
// Android): senza questi, l'icona installata su iPhone si comporta male
// (apre in una scheda Safari invece che a schermo intero, o usa
// un'icona generica).
export const metadata: Metadata = {
  title: 'AI Receptionist',
  description: 'Prototipo — assistente di prenotazione via WhatsApp',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Receptionist',
    statusBarStyle: 'default',
  },
  icons: {
    apple: '/icon-192.png',
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="it" className={`${zillaSlab.variable} ${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="bg-paper font-sans text-ink antialiased">
        <SplashScreen />
        <RegisterServiceWorker />
        {children}
      </body>
    </html>
  );
}
