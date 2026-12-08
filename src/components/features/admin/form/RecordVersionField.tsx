"use client"

import { useState } from "react"

import { RECORD_VERSION_FIELD } from "@/lib/record-version"

interface Props {
  // Fiche ouverte : `null` en création, où il n'y a rien à protéger.
  record: { version: string } | null
}

export function RecordVersionField({ record }: Props) {
  // Figée au montage : une modale reste montée quand la liste se rafraîchit sous elle, et une version relue avec des champs restés sur les anciennes valeurs ferait passer l'écrasement pour une saisie à jour. Un formulaire de page se remonte à chaque version (`key`), il lit donc toujours la dernière.
  const [openedVersion] = useState(record?.version)
  if (openedVersion === undefined) return null
  return <input type="hidden" name={RECORD_VERSION_FIELD} value={openedVersion} />
}
