import type { Metadata } from "next"
import type { ReactNode } from "react"

import { ThemeScript } from "@/components/layout/theme-script"
import { Toaster } from "@/components/ui/sonner"
import { fontVariables } from "@/lib/fonts"

import "@/app/globals.css"

export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" className={fontVariables} suppressHydrationWarning>
      {/* Boutons `sm` à 14 px dans tout l'admin, portails compris (le body les accueille) : la
          variante du registry (0.8rem) reste intacte pour le site public. DESIGN.md § Typographie. */}
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased [&_[data-slot=button][data-size=sm]]:text-sm">
        <ThemeScript />
        {children}
        <Toaster />
      </body>
    </html>
  )
}
