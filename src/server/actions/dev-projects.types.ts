import type { DeleteState, FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { DevProjectInput } from "@/lib/schemas/dev-project"
import type { DevProjectDeleteError, DevProjectWriteError } from "@/server/dev/dev-projects"

export type DevProjectFormMessage =
  | "dev_project_not_found"
  | Exclude<DevProjectWriteError["code"], "not_found" | "stale">
  | RecordStaleMessage
  | "unknown_error"

export type DevProjectDeleteState = DeleteState<Exclude<DevProjectDeleteError["code"], "not_found">>

export type DevProjectFormState = FormActionState<DevProjectInput, DevProjectFormMessage>
