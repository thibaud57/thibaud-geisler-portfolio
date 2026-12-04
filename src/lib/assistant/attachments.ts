import { z } from "zod"

const MIB = 1024 * 1024

// Contrat de `POST /attachments` d'agent-os, qui refuse aussi au-delà : le contrôle d'ici évite un envoi perdu
export const ATTACHMENT_LIMITS = { maxBytes: 32 * MIB, maxCount: 5 } as const

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp"] as const
const DOCUMENT_EXTENSIONS = ["pdf", "md", "txt", "csv"] as const

export const ATTACHMENT_EXTENSIONS = [...DOCUMENT_EXTENSIONS, ...IMAGE_EXTENSIONS] as const

export const ATTACHMENT_TOO_LARGE_REASON = `Fichier de plus de ${ATTACHMENT_LIMITS.maxBytes / MIB} Mio`
export const ATTACHMENT_TYPE_REFUSED_REASON = "Format non pris en charge"
const ATTACHMENT_COUNT_REASON = `${ATTACHMENT_LIMITS.maxCount} pièces au plus par message`

export const ATTACHMENT_UNAVAILABLE_MESSAGE =
  "Une pièce jointe n'est plus disponible : joignez-la de nouveau"

/** Valeur de l'attribut `accept` du champ fichier. */
export const ATTACHMENT_ACCEPT = ATTACHMENT_EXTENSIONS.map((extension) => `.${extension}`).join(",")

const ACCEPTED_EXTENSIONS: ReadonlySet<string> = new Set(ATTACHMENT_EXTENSIONS)
const IMAGE_EXTENSION_SET: ReadonlySet<string> = new Set(IMAGE_EXTENSIONS)

// Un nom sans base (`.pdf`) n'a pas d'extension, comme un nom sans point
export const extensionOf = (name: string): string | null => {
  const dot = name.lastIndexOf(".")
  return dot <= 0 ? null : name.slice(dot + 1).toLowerCase()
}

export const isImageAttachment = (name: string): boolean =>
  IMAGE_EXTENSION_SET.has(extensionOf(name) ?? "")

export type AttachmentCheck = { ok: true } | { ok: false; reason: string }

export function checkAttachment(
  file: { name: string; size: number },
  alreadyAttached: number,
): AttachmentCheck {
  if (alreadyAttached >= ATTACHMENT_LIMITS.maxCount) {
    return { ok: false, reason: ATTACHMENT_COUNT_REASON }
  }
  const extension = extensionOf(file.name)
  if (extension === null || !ACCEPTED_EXTENSIONS.has(extension)) {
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

const KIB = 1024
const sizeFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 })

const sizeLabel = (bytes: number): string =>
  bytes < KIB * KIB
    ? `${Math.max(1, Math.round(bytes / KIB))} Ko`
    : `${sizeFormat.format(bytes / (KIB * KIB))} Mo`

/** Description d'une pièce : format et taille, « PDF · 1,2 Mo ». */
export const attachmentDescriptionOf = (file: { name: string; size: number }): string =>
  `${(extensionOf(file.name) ?? "").toUpperCase()} · ${sizeLabel(file.size)}`

// `encodeURIComponent` laisse `'()*`, hors des `attr-char` de la RFC 8187 qu'agent-os exige
const encodeAttrChars = (value: string): string =>
  encodeURIComponent(value).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  )

/** En-tête `Content-Disposition` d'un envoi : un nom accentué ne passe pas tel quel dans un en-tête HTTP. */
export const contentDispositionOf = (name: string): string =>
  `attachment; filename*=UTF-8''${encodeAttrChars(name)}`

const EXTENDED_FILENAME = /(?:^|;)\s*filename\*\s*=\s*UTF-8''([^;\s]+)/i

/** Nom relu d'un en-tête écrit par `contentDispositionOf` ; `null` sans nom lisible. */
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
