"use client"

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react"

import {
  MAX_RECORD_REFS,
  RECORD_LABELS_PATH,
  recordKeyOf,
  recordLabelsResponseSchema,
  type CitedRecord,
  type RecordLabel,
  type RecordLabelsResponse,
  type RecordRef,
} from "@/lib/schemas/record-labels"

type Labels = RecordLabelsResponse["labels"]

const queryOf = (keys: readonly string[]): string =>
  new URLSearchParams(keys.map((key) => ["ref", key])).toString()

// La route refuse tout le lot pour une seule référence sans type ou sans identifiant
const isReadable = ({ entity, id }: RecordRef): boolean => entity !== "" && id !== ""

// `null` : lecture échouée. Le fil garde alors le libellé de son verbe
async function readLabels(keys: readonly string[]): Promise<Labels | null> {
  try {
    const response = await fetch(`${RECORD_LABELS_PATH}?${queryOf(keys)}`, { cache: "no-store" })
    if (!response.ok) return null
    const body = recordLabelsResponseSchema.safeParse(await response.json())
    return body.success ? body.data.labels : null
  } catch {
    return null
  }
}

const batchesOf = (keys: readonly string[]): string[][] =>
  Array.from({ length: Math.ceil(keys.length / MAX_RECORD_REFS) }, (_, index) =>
    keys.slice(index * MAX_RECORD_REFS, (index + 1) * MAX_RECORD_REFS),
  )

/**
 * Noms des fiches citées, lus par lots et gardés tant que la fenêtre est ouverte. La fonction rendue donne
 * `undefined` tant que la référence n'est pas lue, `null` pour une fiche introuvable, relue quand un appel l'écrit.
 */
export function useRecordLabels(
  records: readonly CitedRecord[],
): (ref: RecordRef) => RecordLabel | null | undefined {
  const [labels, setLabels] = useState<ReadonlyMap<string, RecordLabel | null>>(new Map())
  // Lues ou en cours de lecture. Une lecture échouée en sort : elle repart avec la prochaine référence nouvelle, fiche
  // lue introuvable ou écriture d'une fiche
  const requested = useRef(new Set<string>())
  // Appels déjà écrits au départ d'une lecture de leur fiche : ils ne la font pas relire
  const covered = useRef(new Set<string>())
  const readable = records.filter(isReadable)
  const keys = [...new Set(readable.map(recordKeyOf))]
  const gone = new Set(keys.filter((key) => labels.get(key) === null))
  const written = readable.flatMap((record) =>
    record.writtenBy === undefined ? [] : [{ callId: record.writtenBy, key: recordKeyOf(record) }],
  )
  // Une chaîne et non des tableaux : l'effet ne rejoue que si ce qu'elle décrit change
  const trigger = JSON.stringify([keys, [...gone], written])

  // Sans drapeau d'annulation : une réponse tardive reste vraie pour ses clés
  const readDue = useEffectEvent(() => {
    const fresh = keys.filter((key) => !requested.current.has(key))
    // Fiche introuvable qu'un appel a écrite depuis, à sa création le plus souvent
    const rewritten = written.flatMap(({ callId, key }) =>
      gone.has(key) && !covered.current.has(callId) ? [key] : [],
    )
    const asked = [...new Set([...fresh, ...rewritten])]
    for (const { callId, key } of written) {
      if (asked.includes(key)) covered.current.add(callId)
    }
    for (const batch of batchesOf(asked)) {
      for (const key of batch) requested.current.add(key)
      void readLabels(batch).then((read) => {
        if (read === null) {
          for (const key of batch) requested.current.delete(key)
          return
        }
        setLabels((known) => new Map([...known, ...Object.entries(read)]))
      })
    }
  })

  useEffect(() => {
    readDue()
  }, [trigger])

  return useCallback((ref: RecordRef) => labels.get(recordKeyOf(ref)), [labels])
}
