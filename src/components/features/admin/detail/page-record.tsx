"use client"

import { createContext, useContext, useMemo, useState, type ReactNode } from "react"
import { usePathname } from "next/navigation"

interface PageRecord {
  readonly pathname: string
  readonly id: string | null
}

interface PageRecordPublisher {
  readonly publish: (id: string) => void
  // N'oublie que la fiche nommée : une autre table de la page peut en avoir publié une plus récente
  readonly clear: (id: string) => void
}

// Deux contextes : la table qui publie ne se re-rend pas quand la fiche consultée change
const PublishPageRecordContext = createContext<PageRecordPublisher | null>(null)
const PageRecordIdContext = createContext<{ readonly id: string | null } | null>(null)

/**
 * Fiche dont la vue détail a été ouverte en dernier sur la page : elle reste consultée après la fermeture de la
 * modale, une autre fiche ouverte la remplace, un changement de page l'oublie.
 */
export function PageRecordProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const [record, setRecord] = useState<PageRecord>({ pathname, id: null })

  // Remise à zéro au rendu, avant les effets de la nouvelle page qui publient une vue détail ouverte par `?detail=`
  if (record.pathname !== pathname) setRecord({ pathname, id: null })

  const publisher = useMemo<PageRecordPublisher>(
    () => ({
      publish: (id) => {
        setRecord((current) => ({ ...current, id }))
      },
      clear: (id) => {
        setRecord((current) => (current.id === id ? { ...current, id: null } : current))
      },
    }),
    [],
  )

  const id = record.pathname === pathname ? record.id : null
  const current = useMemo(() => ({ id }), [id])

  return (
    <PublishPageRecordContext value={publisher}>
      <PageRecordIdContext value={current}>{children}</PageRecordIdContext>
    </PublishPageRecordContext>
  )
}

export function usePublishPageRecord(): PageRecordPublisher {
  const publisher = useContext(PublishPageRecordContext)
  if (!publisher) throw new Error("usePublishPageRecord must be used within a PageRecordProvider.")
  return publisher
}

/** Id de la fiche consultée sur la page, `null` si aucune vue détail n'y a été ouverte. */
export function usePageRecordId(): string | null {
  const current = useContext(PageRecordIdContext)
  if (!current) throw new Error("usePageRecordId must be used within a PageRecordProvider.")
  return current.id
}
