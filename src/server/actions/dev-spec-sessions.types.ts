import type { DevSpecSessionType } from "@/generated/prisma/browser"
import type { FormActionState } from "@/lib/form-state"
import type { DevSpecSessionId } from "@/lib/ids"
import type { SpecSessionInput } from "@/lib/schemas/dev-spec-session"

import type { JobActionResult } from "./agent-jobs.types"

type InputOf<TType extends DevSpecSessionType> = Omit<
  Extract<SpecSessionInput, { type: TType }>,
  "type"
>

// Les champs des trois sessions réunis : chacune n'a que les siens.
export type SpecSessionFields = InputOf<"DOCUMENT"> &
  InputOf<"SPEC_RAPIDE"> & { type: DevSpecSessionType }

// `form` : un refus qu'aucun champ ne porte.
export type SpecSessionFormField = keyof SpecSessionFields | "form"

/** `attachment_unavailable` : les pièces envoyées sont à retirer de la saisie. */
export type SpecSessionFormState = FormActionState<
  SpecSessionFields,
  "attachment_unavailable",
  SpecSessionFormField,
  { readonly id: DevSpecSessionId }
>

export type SpecSessionRunResult = JobActionResult<{ runId: string }>

/** `relaunchOnly` : la saisie se ferme, la session ne reprend que par « Relancer ». */
export type SpecSessionFollowUpResult =
  SpecSessionRunResult | { ok: false; message: string; relaunchOnly: true }

export type SpecSessionAbandonResult = JobActionResult<{ id: DevSpecSessionId }>
