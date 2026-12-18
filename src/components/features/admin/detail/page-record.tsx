"use client"

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { usePathname } from "next/navigation"

import type { AssistantEntity } from "@/lib/schemas/assistant"

interface PageRecordRef {
  readonly id: string
  // `null` : la fiche d'une liste du CRM, dont l'entité se déduit du chemin.
  readonly entity: AssistantEntity | null
}

export interface PageRecords {
  // La fiche que la page présente (la mission choisie) : elle reste tant que la page est ouverte.
  readonly page: { readonly id: string; readonly entity: AssistantEntity } | null
  // La dernière vue détail ouverte : consultée après sa fermeture, la modale empêchant d'écrire à l'assistant tant qu'elle est ouverte.
  readonly detail: PageRecordRef | null
}

interface PublishPageRecord {
  // Une autre fiche de page (changement de mission) oublie la fiche de détail, qui lui appartenait.
  readonly publishPage: (id: string, entity: AssistantEntity) => void
  readonly publish: (id: string, entity?: AssistantEntity) => void
  // Ligne disparue (supprimée, revalidée) : seule la fiche nommée est oubliée, une autre table a pu en publier une plus récente.
  readonly forget: (id: string) => void
}

const NO_RECORDS: PageRecords = { page: null, detail: null }

// Deux contextes : la table qui publie ne se re-rend pas quand la fiche consultée change
const PublishPageRecordContext = createContext<PublishPageRecord | null>(null)
const PageRecordContext = createContext<PageRecords | null>(null)

/** Fiches consultées sur la page : celle que la page présente et la dernière vue détail ouverte. Un changement de page oublie les deux. */
export function PageRecordProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const [records, setRecords] = useState<PageRecords & { readonly pathname: string }>({
    pathname,
    ...NO_RECORDS,
  })

  // Remise à zéro au rendu, avant les effets de la nouvelle page qui publient une vue détail ouverte par `?detail=`
  if (records.pathname !== pathname) setRecords({ pathname, ...NO_RECORDS })

  const publisher = useMemo<PublishPageRecord>(
    () => ({
      publishPage: (id, entity) => {
        setRecords((current) => ({
          ...current,
          page: { id, entity },
          // Le détail publié avant la fiche de page au premier rendu (`?detail=`) reste : il est de cette mission
          detail: current.page === null || current.page.id === id ? current.detail : null,
        }))
      },
      publish: (id, entity) => {
        setRecords((current) => ({ ...current, detail: { id, entity: entity ?? null } }))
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
  const page = sameIdentity ? records.page : null
  const detail = sameIdentity ? records.detail : null
  const current = useMemo(() => ({ page, detail }), [page, detail])

  return (
    <PublishPageRecordContext value={publisher}>
      <PageRecordContext value={current}>{children}</PageRecordContext>
    </PublishPageRecordContext>
  )
}

export function usePublishPageRecord(): PublishPageRecord {
  const publisher = useContext(PublishPageRecordContext)
  if (!publisher) throw new Error("usePublishPageRecord must be used within a PageRecordProvider.")
  return publisher
}

export function usePageRecord(): PageRecords {
  const current = useContext(PageRecordContext)
  if (!current) throw new Error("usePageRecord must be used within a PageRecordProvider.")
  return current
}

// Sans rendu : publie la fiche que la page présente comme fiche lue par l'assistant.
export function PageRecordPublisher({ id, entity }: { id: string; entity: AssistantEntity }) {
  const pageRecord = usePublishPageRecord()

  useEffect(() => {
    pageRecord.publishPage(id, entity)
  }, [id, entity, pageRecord])

  return null
}
