import type { DeleteState, FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { DevCardInput } from "@/lib/schemas/dev-card"
import type { DevCardRemovalError, DevCardWriteError } from "@/server/dev/dev-cards"

export type DevCardFormMessage =
  | "dev_card_not_found"
  | Exclude<DevCardWriteError["code"], "not_found" | "stale">
  | RecordStaleMessage
  | "unknown_error"

export type DevCardStatusState = DeleteState<"dev_card_not_found">

export type DevCardDeleteState = DeleteState<Exclude<DevCardRemovalError["code"], "not_found">>

export type DevCardFormState = FormActionState<DevCardInput, DevCardFormMessage>
