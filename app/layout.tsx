import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Seintje – jouw favorieten op het juiste moment',
  description: 'Kies je vaste boodschappen. Seintje laat het weten als ze in de aanbieding zijn.',
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#fbfcf6' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nl">
      <body>{children}</body>
    </html>
  )
}
