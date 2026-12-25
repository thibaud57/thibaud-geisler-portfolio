import { FilePenLine, ListTodo, Plus } from "lucide-react"

import { DevDocument, type DevSpecSessionType } from "@/generated/prisma/browser"
import type { ThreadStatusTexts } from "@/lib/agent-jobs/thread"
import { assertNever } from "@/lib/assert-never"
import { DEV_RUN_STOP_REQUESTED_TOAST } from "@/lib/dev/card-runs"
import { devSlugOf } from "@/lib/dev/slug"
import type { IconComponent } from "@/lib/icons"
import { keysOf } from "@/lib/keys-of"
import { FOLLOW_UP_MAX_LENGTH } from "@/lib/schemas/agent-job"
import { codePointLength } from "@/lib/text"

export const SPEC_SESSIONS_PAGE = {
  title: "Specs & docs",
  subtitle: "Rédiger un document, découper une feature ou créer une spec.",
} as const

export const NEW_SPEC_SESSION_DIALOG = {
  title: "Nouvelle session",
  description: "Lancer une session guidée par ses questions.",
} as const

export const SPEC_SESSION_FIELD_LABELS = {
  session: "Session",
  project: "Projet",
  feature: "Feature",
  newFeature: "Nom de la feature",
  document: "Document",
  title: "Titre",
  instructions: "Consigne",
  sources: "Sources",
  type: "Type",
  updatedAt: "Mise à jour",
  status: "État",
} as const

/** Ce qu'on lance, au formulaire. */
export const SPEC_SESSION_LABELS: Readonly<Record<DevSpecSessionType, string>> = {
  DOCUMENT: "Rédiger un document",
  DECOUPAGE: "Découper une feature",
  SPEC_RAPIDE: "Spec rapide",
}

/** Le type d'une session, en liste. */
export const SPEC_SESSION_TYPE_LABELS: Readonly<Record<DevSpecSessionType, string>> = {
  DOCUMENT: "Document",
  DECOUPAGE: "Découpage",
  SPEC_RAPIDE: "Spec rapide",
}

export const SPEC_SESSION_TYPES = keysOf(SPEC_SESSION_LABELS)

export const SPEC_SESSION_ICONS: Readonly<Record<DevSpecSessionType, IconComponent>> = {
  DOCUMENT: FilePenLine,
  DECOUPAGE: ListTodo,
  SPEC_RAPIDE: Plus,
}

export const DEV_DOCUMENTS: readonly DevDocument[] = Object.values(DevDocument)

/** Le fichier qu'une session de document écrit. */
export const DEV_DOCUMENT_LABELS: Readonly<Record<DevDocument, string>> = {
  BRAINSTORM: "BRAINSTORM.md",
  ARCHITECTURE: "ARCHITECTURE.md",
  DESIGN: "DESIGN.md",
  PRODUCTION: "PRODUCTION.md",
  VERSIONS: "VERSIONS.md",
}

interface TitledSession {
  readonly type: DevSpecSessionType
  readonly feature: string
  readonly document: DevDocument | null
  readonly title: string | null
  readonly slug: string | null
}

/** Ce que la session produit, sans le nom du projet. */
export function sessionTitleOf({ type, feature, document, title, slug }: TitledSession): string {
  switch (type) {
    case "DOCUMENT":
      // La base impose un document à ce type comme un slug à une spec rapide.
      if (document === null) throw new Error("Document session without document")
      return DEV_DOCUMENT_LABELS[document]
    case "DECOUPAGE":
      return feature
    case "SPEC_RAPIDE": {
      // Une session lancée hors de l'admin n'a pas de titre.
      const name = title ?? slug
      if (name === null) throw new Error("Quick spec session without slug")
      return name
    }
    default:
      return assertNever(type)
  }
}

export interface SessionTarget extends Omit<TitledSession, "title"> {
  readonly projectId: string
}

/** Le projet d'une session et ce qu'elle y écrit : son document, le slug d'une spec rapide, sinon la feature. */
export const sessionTargetKeyOf = ({
  projectId,
  type,
  document,
  slug,
  feature,
}: SessionTarget): string => `${projectId}:${type}:${document ?? slug ?? feature}`

/** La consigne puis les adresses : agent-os n'a pas d'autre canal pour elles. */
export function composeInstructions(instructions: string, urls: readonly string[]): string {
  if (urls.length === 0) return instructions

  const sources = ["Sources :", ...urls.map((url) => `- ${url}`)].join("\n")
  return instructions === "" ? sources : `${instructions}\n\n${sources}`
}

/** Ce que la borne d'agent-os compte : la consigne et les adresses réunies, en points de code. */
export const instructionsLengthOf = (instructions: string, urls: readonly string[]): number =>
  codePointLength(composeInstructions(instructions, urls))

export type FeatureChoice =
  { readonly kind: "new" } | { readonly kind: "listed"; readonly title: string }

const NEW_FEATURE: FeatureChoice = { kind: "new" }

/** La feature d'un formulaire avant tout choix, `null` quand le propriétaire la désigne lui-même. */
export function defaultFeatureOf(
  features: readonly { readonly title: string; readonly hasCards: boolean }[],
  { type, fromCard }: { readonly type: DevSpecSessionType; readonly fromCard: boolean },
): FeatureChoice | null {
  if (features.length === 0) return NEW_FEATURE
  // Une carte ne dit pas sa feature.
  if (fromCard) return null

  // Un découpage vise ce qui n'est pas encore découpé.
  const proposed = type === "DECOUPAGE" ? features.find(({ hasCards }) => !hasCards) : features[0]
  return proposed === undefined ? NEW_FEATURE : { kind: "listed", title: proposed.title }
}

// agent-os refuse tout caractère de contrôle ou invisible hors du retour à la ligne.
export const normaliseInstructions = (text: string): string =>
  text.replaceAll("\r\n", "\n").replace(/(?!\n)[\p{C}\p{Zl}\p{Zp}]/gu, " ")

/** La consigne pré-remplie par les notes d'une carte, `truncated` quand elles dépassent la borne. */
export function presetInstructionsOf(notes: string | null): { text: string; truncated: boolean } {
  // En points de code, comme agent-os les compte.
  const points = Array.from(normaliseInstructions(notes ?? "").trim())

  return {
    text: points.slice(0, FOLLOW_UP_MAX_LENGTH).join(""),
    truncated: points.length > FOLLOW_UP_MAX_LENGTH,
  }
}

// agent-os tire la branche du nom, sans son numéro, ses parenthèses ni la suite d'un tiret long.
export const featureSlugOf = (name: string): string =>
  devSlugOf(
    name
      .replace(/^\s*feature\s+\d+(?![\p{L}\p{N}_])\s*(?:[:-]\s*)?/iu, "")
      .replace(/\([^)]*\)/g, " ")
      .replace(/—.*/s, ""),
  )

/** Lignes d'état d'une session : seul le panneau des runs la relance. */
export const SESSION_STATUS_TEXTS: ThreadStatusTexts = {
  queued: "En file : elle démarre dès qu'une place se libère sur le worker dev",
  failed: (failedText) => `${failedText} · relancez depuis le panneau des runs`,
  interrupted: "Arrêtée depuis l'admin · relancez depuis le panneau des runs",
}

export const SESSION_STOP_TEXTS = {
  description:
    "La session s'interrompt tout de suite. Elle se relance ensuite depuis le panneau des runs.",
  requestedToast: DEV_RUN_STOP_REQUESTED_TOAST,
} as const
