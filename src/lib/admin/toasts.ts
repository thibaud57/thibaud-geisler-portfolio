import type { ErasePersonExchangesState, OptOutPersonState } from "@/server/actions/persons.types"

export const GENERIC_ERROR_TOAST = "Une erreur est survenue, réessayez"

export const PERSON_NOT_FOUND_TOAST = "Cette personne n'existe plus, rechargez la page"

export const COMPANY_GONE_TOAST = "Cette entreprise n'existe plus"

export const WORKSTREAM_GONE_TOAST = "Ce chantier a été supprimé"

export const EPIC_GONE_TOAST = "Cet epic a été supprimé"

export const ENGAGEMENT_GONE_TOAST = "Cette expérience n'existe plus"

export const DEV_PROJECT_GONE_TOAST = "Ce projet n'existe plus"

export const DEV_CARD_GONE_TOAST = "Cette carte n'existe plus"

export const DEV_FINDING_GONE_TOAST = "Ce constat n'existe plus"

export const DEV_AUDIT_LAUNCHED_TOAST = "Audit lancé"

export const DEV_SPEC_SESSION_GONE_TOAST = "Cette session n'existe plus"

export const DEV_SPEC_SESSION_LAUNCHED_TOAST = "Session lancée"
export const DEV_SPEC_SESSION_LAUNCHED_DESCRIPTION =
  "Telegram vous prévient si elle attend une réponse et quand elle se termine."

export const DEV_AUDIT_UNDELETABLE_TOAST =
  "Un audit en cours ne se supprime pas : arrêtez-le d'abord."

export const DEV_CARD_ENGAGED_TOAST =
  "Cette carte a un run en cours ou à solder : terminez-le ou abandonnez-le d'abord."

export const DEV_CARD_OPEN_PULL_REQUEST_TOAST =
  "La pull request de cette carte est ouverte : son projet et sa référence ne changent pas."

export const STALE_RECORD_TOAST = "La fiche a changé depuis son ouverture : rechargez la page"

type FailureCode<TState extends { ok: boolean; message: string | null }> = Extract<
  TState,
  { ok: false }
>["message"]

export const OPT_OUT_ERROR_TOASTS = {
  person_not_found: PERSON_NOT_FOUND_TOAST,
  opt_out_refused: "L'opposition se pose depuis la fiche d'un lead : cette personne n'en a pas",
  unknown_error: GENERIC_ERROR_TOAST,
} as const satisfies Record<FailureCode<OptOutPersonState>, string>

export const ERASE_EXCHANGES_ERROR_TOASTS = {
  person_not_found: PERSON_NOT_FOUND_TOAST,
  not_opted_out: "Cette personne n'a pas fait opposition : ses échanges ne s'effacent pas",
  unknown_error: GENERIC_ERROR_TOAST,
} as const satisfies Record<FailureCode<ErasePersonExchangesState>, string>
