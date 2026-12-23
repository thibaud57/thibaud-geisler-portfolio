import { RECORD_VERSION_FIELD, type StaleError } from "@/lib/record-version"
import { recordVersionSchema } from "@/lib/schemas/record-version"
import { fail, type DomainResult } from "@/server/result"

// Formulaire d'une fiche qui peut ne pas exister encore : sans version, il s'est ouvert sans fiche (`null`).
export function withOptionalFormVersion<TInput, TValue, E extends { code: string }>(
  formData: FormData,
  persist: (data: TInput, version: string | null) => Promise<DomainResult<TValue, E>>,
): (data: TInput) => Promise<DomainResult<TValue, E | StaleError>> {
  return formData.has(RECORD_VERSION_FIELD)
    ? withFormVersion(formData, persist)
    : (data) => persist(data, null)
}

export function withFormVersion<TInput, TValue, E extends { code: string }>(
  formData: FormData,
  persist: (data: TInput, version: string) => Promise<DomainResult<TValue, E>>,
): (data: TInput) => Promise<DomainResult<TValue, E | StaleError>> {
  const version = recordVersionSchema.safeParse(formData.get(RECORD_VERSION_FIELD))

  return async (data) =>
    version.success ? persist(data, version.data) : fail<StaleError>({ code: "stale" })
}
