"use client"

import { createContext, useContext, useMemo, useState, type ReactNode } from "react"
import { usePathname } from "next/navigation"

import type { AssistantEntity } from "@/lib/schemas/assistant"

export interface PageRecordRef {
  readonly id: string
  // `null` : la fiche d'une liste du CRM, dont l'entité se déduit du chemin.
  readonly entity: AssistantEntity | null
}

interface PageRecords {
  readonly pathname: string
  // La fiche que la page présente (la mission choisie) : elle reste tant que la page est ouverte.
  readonly page: PageRecordRef | null
  // La vue détail ouverte par-dessus : à sa fermeture la fiche de la page reprend, à défaut elle reste.
  readonly detail: PageRecordRef | null
}

interface PageRecordPublisher {
  readonly publishPage: (id: string, entity: AssistantEntity) => void
  readonly publish: (id: string, entity?: AssistantEntity) => void
  // Fermeture de la vue détail nommée : la fiche de la page reprend, à défaut la fiche reste consultée jusqu'au changement de page (la vue modale ne laisse pas écrire à l'assistant). Une autre table de la page peut en avoir publié une plus récente : seule la fiche nommée est visée
  readonly clear: (id: string) => void
  // Ligne disparue (supprimée depuis sa vue détail, revalidée) : la page ne la consulte plus
  readonly forget: (id: string) => void
}

// Deux contextes : la table qui publie ne se re-rend pas quand la fiche consultée change
const PublishPageRecordContext = createContext<PageRecordPublisher | null>(null)
const PageRecordContext = createContext<{ readonly record: PageRecordRef | null } | null>(null)

/**
 * Fiche consultée sur la page : la vue détail ouverte, à défaut la fiche de la page. Une autre fiche ouverte la
 * remplace, un changement de page oublie les deux.
 */
export function PageRecordProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const [records, setRecords] = useState<PageRecords>({ pathname, page: null, detail: null })

  // Remise à zéro au rendu, avant les effets de la nouvelle page qui publient une vue détail ouverte par `?detail=`
  if (records.pathname !== pathname) setRecords({ pathname, page: null, detail: null })

  const publisher = useMemo<PageRecordPublisher>(
    () => ({
      publishPage: (id, entity) => {
        setRecords((current) => ({ ...current, page: { id, entity } }))
      },
      publish: (id, entity) => {
        setRecords((current) => ({ ...current, detail: { id, entity: entity ?? null } }))
      },
      clear: (id) => {
        setRecords((current) =>
          current.detail?.id === id && current.page !== null
            ? { ...current, detail: null }
            : current,
        )
      },
      forget: (id) => {
        setRecords((current) =>
          current.detail?.id === id ? { ...current, detail: null } : current,
        )
      },
    }),
    [],
  )

  const sameIdentity = records.pathname === pathname
  const record = sameIdentity ? (records.detail ?? records.page) : null
  const id = record?.id ?? null
  const entity = record?.entity ?? null
  const current = useMemo(() => ({ record: id === null ? null : { id, entity } }), [id, entity])

  return (
    <PublishPageRecordContext value={publisher}>
      <PageRecordContext value={current}>{children}</PageRecordContext>
    </PublishPageRecordContext>
  )
}

export function usePublishPageRecord(): PageRecordPublisher {
  const publisher = useContext(PublishPageRecordContext)
  if (!publisher) throw new Error("usePublishPageRecord must be used within a PageRecordProvider.")
  return publisher
}

/** Fiche consultée sur la page, `null` si aucune vue détail n'est ouverte et que la page n'en présente pas. */
export function usePageRecord(): PageRecordRef | null {
  const current = useContext(PageRecordContext)
  if (!current) throw new Error("usePageRecord must be used within a PageRecordProvider.")
  return current.record
}
