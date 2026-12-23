import type { DeleteState, FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { DevCardInput } from "@/lib/schemas/dev-card"
import type { DevCardWriteError } from "@/server/dev/dev-cards"

export type DevCardFormMessage =
  | "dev_card_not_found"
  | Exclude<DevCardWriteError["code"], "not_found" | "stale">
  | RecordStaleMessage
  | "unknown_error"

export type DevCardStatusState = DeleteState<"dev_card_not_found">

export type DevCardDeleteState = DeleteState<"run_not_settled">

export type DevCardFormState = FormActionState<DevCardInput, DevCardFormMessage>
