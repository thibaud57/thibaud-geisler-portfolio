import { z } from "zod"

import { acceptAttribute, sizeLabel } from "@/lib/accepted-files"
import { MAX_FILE_BYTES, MAX_FILE_MEBIBYTES } from "@/lib/file-limits"
import {
  type Extension,
  extensionIn,
  fileExtensionOf,
  FILE_TYPES,
  isImageExtension,
} from "@/lib/file-types"
import { keysOf } from "@/lib/keys-of"

// Contrat de `POST /attachments` d'agent-os, qui refuse aussi au-delà : le contrôle d'ici évite un envoi perdu
export const ATTACHMENT_LIMITS = { maxBytes: MAX_FILE_BYTES, maxCount: 5 } as const

// Ce que Claude lit : les types du catalogue que le contrat d'agent-os nomme (`AttachmentKind`).
export const ATTACHMENT_EXTENSIONS: readonly Extension[] = keysOf(FILE_TYPES).filter(
  (extension) => FILE_TYPES[extension].agentKind !== null,
)

export const ATTACHMENT_TOO_LARGE_REASON = `Fichier de plus de ${MAX_FILE_MEBIBYTES} Mio`
export const ATTACHMENT_TYPE_REFUSED_REASON = "Format non pris en charge"
const ATTACHMENT_COUNT_REASON = `${ATTACHMENT_LIMITS.maxCount} pièces au plus par message`

export const ATTACHMENT_UNAVAILABLE_MESSAGE =
  "Une pièce jointe n'est plus disponible : joignez-la de nouveau"

export const ATTACHMENT_ACCEPT = acceptAttribute(ATTACHMENT_EXTENSIONS)

export const isImageAttachment = (name: string): boolean => {
  const extension = extensionIn(ATTACHMENT_EXTENSIONS, name)
  return extension !== null && isImageExtension(extension)
}

export type AttachmentCheck = { ok: true } | { ok: false; reason: string }

export function checkAttachment(
  file: { name: string; size: number },
  alreadyAttached: number,
): AttachmentCheck {
  if (alreadyAttached >= ATTACHMENT_LIMITS.maxCount) {
    return { ok: false, reason: ATTACHMENT_COUNT_REASON }
  }
  if (extensionIn(ATTACHMENT_EXTENSIONS, file.name) === null) {
    return { ok: false, reason: ATTACHMENT_TYPE_REFUSED_REASON }
  }
  if (file.size > ATTACHMENT_LIMITS.maxBytes) {
    return { ok: false, reason: ATTACHMENT_TOO_LARGE_REASON }
  }
  return { ok: true }
}

/** Contrôle d'un lot : seuls les fichiers acceptés avancent le compte, un refus du même lot laisse sa place. */
export function checkAttachments<F extends { name: string; size: number }>(
  files: readonly F[],
  alreadyAttached: number,
): readonly { readonly file: F; readonly check: AttachmentCheck }[] {
  return files.reduce<{
    readonly accepted: number
    readonly checked: readonly { readonly file: F; readonly check: AttachmentCheck }[]
  }>(
    (acc, file) => {
      const check = checkAttachment(file, acc.accepted)
      return {
        accepted: check.ok ? acc.accepted + 1 : acc.accepted,
        checked: [...acc.checked, { file, check }],
      }
    },
    { accepted: alreadyAttached, checked: [] },
  ).checked
}

/** Description d'une pièce : format et taille, « PDF · 1,2 Mo ». */
export const attachmentDescriptionOf = (file: { name: string; size: number }): string =>
  `${(fileExtensionOf(file.name) ?? "").toUpperCase()} · ${sizeLabel(file.size)}`

const EXTENDED_FILENAME = /(?:^|;)\s*filename\*\s*=\s*UTF-8''([^;\s]+)/i

/** Nom relu d'un en-tête écrit par `contentDispositionOf` (`src/lib/content-disposition.ts`) ; `null` sans nom lisible. */
export function fileNameOf(header: string | null): string | null {
  const encoded = header === null ? undefined : EXTENDED_FILENAME.exec(header)?.[1]
  if (encoded === undefined) return null
  try {
    return decodeURIComponent(encoded)
  } catch (err) {
    if (!(err instanceof URIError)) throw err
    return null
  }
}

/** Réponse de `POST /admin/api/attachments`, relue par la saisie. */
export const attachmentUploadResponseSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), id: z.uuid() }),
  z.object({ ok: z.literal(false), reason: z.string() }),
])

export type AttachmentUploadResponse = z.infer<typeof attachmentUploadResponseSchema>

export interface PromptAttachmentBase {
  readonly key: string
  readonly name: string
  readonly size: number
}

/** Pièce de la saisie : l'identifiant d'agent-os n'existe qu'une fois l'envoi terminé. */
export type PromptAttachment =
  | (PromptAttachmentBase & { readonly state: "uploading" })
  | (PromptAttachmentBase & { readonly state: "done"; readonly id: string })
  | (PromptAttachmentBase & { readonly state: "error"; readonly reason: string })
