import "server-only"
import { z } from "zod"

import { PERSON_NOT_FOUND_TOAST } from "@/lib/admin/toasts"
import { assertNever } from "@/lib/assert-never"
import type {
  DeleteState,
  FieldErrors,
  FormFailure,
  FormSuccess,
  FormValues,
} from "@/lib/form-state"
import { createActionLogger, isRowGone, type ActionContext } from "@/lib/server-utils"
import { isStale, type RecordStaleMessage, type StaleError } from "@/lib/record-version"
import type { DomainResult, NotFound, Refusable } from "@/server/result"

export interface ActionEvents {
  success: string
  failure: string
}

export const MISSING_COMPANY = {
  text: "Cette entreprise n'existe plus, rechargez la page",
  code: "company_not_found",
} as const

export const MISSING_PERSON = {
  text: PERSON_NOT_FOUND_TOAST,
  code: "person_not_found",
} as const

export const MISSING_REFERRER = {
  text: "Cet apporteur n'existe plus, rechargez la page",
  code: "referrer_not_found",
} as const

export const MISSING_TAG = {
  text: "Un des tags n'existe plus, rechargez la page",
  code: "tag_not_found",
} as const

export function missingRelationState<TField extends string, TCode extends string, TValues>(
  field: TField,
  relation: { text: string; code: TCode },
  values: TValues,
): { ok: false; errors: Partial<Record<TField, string[]>>; message: TCode; values: TValues } {
  return {
    ok: false,
    errors: { [field]: [relation.text] } as Partial<Record<TField, string[]>>,
    message: relation.code,
    values,
  }
}

// `values` absent (formulaire sans réaffichage de saisie) : la clé n'est pas posée plutôt que posée à undefined.
export function formStateHandlers<TInput, const TNotFound extends string = never>(
  values: FormValues<TInput> | undefined,
  notFound?: {
    message: TNotFound
    updatedId: string | undefined
    exists: (id: string) => Promise<boolean>
  },
) {
  const echoed = values === undefined ? {} : { values }
  const { updatedId } = notFound ?? {}

  return {
    onValidationError: (errors: FieldErrors<keyof TInput>): FormFailure<TInput, never> => ({
      ok: false,
      errors,
      message: null,
      ...echoed,
    }),
    onSuccess: (): FormSuccess<keyof TInput> => ({ ok: true, errors: {}, message: null }),
    onUnknownError: (): FormFailure<TInput, "unknown_error"> => ({
      ok: false,
      errors: {},
      message: "unknown_error",
      ...echoed,
    }),
    onStale: (): FormFailure<TInput, RecordStaleMessage> => ({
      ok: false,
      errors: {},
      message: "record_stale",
      ...echoed,
    }),
    notFound:
      notFound === undefined || updatedId === undefined
        ? undefined
        : {
            exists: () => notFound.exists(updatedId),
            state: (): FormFailure<TInput, TNotFound> => ({
              ok: false,
              errors: {},
              message: notFound.message,
              ...echoed,
            }),
          },
  }
}

interface SaveEntityConfig<TInput extends object, TState, TPersistResult> {
  actionName: string
  events: ActionEvents
  schema: z.ZodType<TInput>
  input: unknown
  persist: (data: TInput) => Promise<TPersistResult>
  successLogFields: (data: TInput, persisted: TPersistResult) => Record<string, unknown>
  invalidateCaches: () => void
  onValidationError: (fieldErrors: Partial<Record<keyof TInput, string[]>>) => TState
  onSuccess: (result: TPersistResult, data: TInput) => TState
  // Mise à jour seulement. Un P2025 vient aussi d'une fiche voisine ou d'un rattachement disparu : seule l'absence réelle de la cible vaut « supprimée ».
  notFound?: { exists: () => Promise<boolean>; state: () => TState }
  mapError?: (err: unknown) => TState | null
  onUnknownError: (err: unknown) => TState
}

// `invalidate: true` quand la cible a disparu : la revalidation réaligne l'écran périmé sur la base.
export interface DomainFailure<TState> {
  state: TState
  invalidate: boolean
}

export function failureState<TState>(
  { state, invalidate }: DomainFailure<TState>,
  invalidateCaches: () => void,
): TState {
  if (invalidate) invalidateCaches()
  return state
}

// Un id illisible ne désigne aucune cible : même réponse que le `not_found` du domaine, invalidation comprise.
export function parseIdOrNotFound<TSchema extends z.ZodType, TState>(
  schema: TSchema,
  raw: unknown,
  notFound: () => DomainFailure<TState>,
  invalidateCaches: () => void,
): { ok: true; id: z.output<TSchema> } | { ok: false; state: TState } {
  const parsed = schema.safeParse(raw)
  return parsed.success
    ? { ok: true, id: parsed.data }
    : { ok: false, state: failureState(notFound(), invalidateCaches) }
}

export function domainFailure<
  TInput,
  TMessage extends string,
  TField extends PropertyKey = keyof TInput,
>(
  values: FormFailure<TInput, TMessage, TField>["values"],
  errors: FieldErrors<TField>,
  message: TMessage | null,
  invalidate = false,
): DomainFailure<FormFailure<TInput, TMessage, TField>> {
  return { state: { ok: false, errors, message, values }, invalidate }
}

interface SaveDomainEntityConfig<
  TInput extends object,
  TState,
  TValue,
  E extends { code: string },
> extends Omit<SaveEntityConfig<TInput, TState, TValue>, "persist" | "notFound"> {
  persist: (data: TInput) => Promise<DomainResult<TValue, E>>
  // Sans invalider les caches : la saisie reste à l'écran.
  onStale: () => TState
  onDomainError: (error: Exclude<E, StaleError>) => DomainFailure<TState>
}

type SaveOutcome<TValue, TState> =
  { ok: true; value: TValue } | { ok: false; state: TState; invalidate: boolean }

export function saveEntity<TInput extends object, TState, TValue, E extends { code: string }>(
  config: SaveDomainEntityConfig<TInput, TState, TValue, E>,
): Promise<TState>
export function saveEntity<TInput extends object, TState, TPersistResult>(
  config: SaveEntityConfig<TInput, TState, TPersistResult>,
): Promise<TState>
export function saveEntity<TInput extends object, TState, TValue, E extends { code: string }>(
  config:
    SaveEntityConfig<TInput, TState, TValue> | SaveDomainEntityConfig<TInput, TState, TValue, E>,
): Promise<TState> {
  return createActionLogger(config.actionName, async ({ log }) => {
    const result = config.schema.safeParse(config.input)
    if (!result.success) {
      return config.onValidationError(z.flattenError(result.error).fieldErrors)
    }

    const persist = async (data: TInput): Promise<SaveOutcome<TValue, TState>> => {
      if (!("onDomainError" in config)) return { ok: true, value: await config.persist(data) }
      const domain = await config.persist(data)
      if (domain.ok) return domain
      if (isStale(domain.error)) return { ok: false, state: config.onStale(), invalidate: false }
      return { ok: false, ...config.onDomainError(domain.error as Exclude<E, StaleError>) }
    }
    const notFound = "notFound" in config ? config.notFound : undefined

    try {
      const outcome = await persist(result.data)
      if (!outcome.ok) return failureState(outcome, config.invalidateCaches)
      // Après l'écriture réussie seulement : une invalidation précédant un échec purgerait le cache sans raison.
      config.invalidateCaches()
      log.info({
        event: config.events.success,
        ...config.successLogFields(result.data, outcome.value),
      })
      return config.onSuccess(outcome.value, result.data)
    } catch (err) {
      if (notFound && (await isRowGone(err, notFound.exists))) {
        // La revalidation réaligne l'écran périmé (autre onglet, double clic) sur la base.
        config.invalidateCaches()
        return notFound.state()
      }
      const mapped = config.mapError?.(err)
      if (mapped) return mapped

      log.error({ err, event: config.events.failure })
      return config.onUnknownError(err)
    }
  })
}

interface DeleteEntityConfig<TState> {
  actionName: string
  events: ActionEvents
  successLogFields: Record<string, unknown>
  errorLogFields?: Record<string, unknown>
  // Exécuté sous instrumentation avant la suppression : peut court-circuiter avec un état dédié.
  precondition?: (ctx: Pick<ActionContext, "log">) => Promise<TState | null>
  exists: () => Promise<boolean>
  destroy: () => Promise<unknown>
  invalidateCaches: () => void
  onSuccess: () => TState
  onUnknownError: (err: unknown) => TState
}

// Suppression par une fonction de domaine : son `not_found` (déjà supprimé ailleurs) vaut succès idempotent (invalidation, sans log de succès), tout autre code est un refus que `refuse` traduit en état, rendu sans invalidation ni log de succès.
interface DeleteDomainEntityConfig<TState, TId, E extends { code: string }> {
  actionName: string
  events: ActionEvents
  // Texte d'un id, ou les parties d'une clé composée que `idSchema` réunit.
  rawId: unknown
  // Un id illisible ne désigne aucune cible : même réponse que l'échec de domaine équivalent, sans appeler le domaine.
  idSchema: { safeParse: (raw: unknown) => { success: true; data: TId } | { success: false } }
  successLogFields: (id: TId) => Record<string, unknown>
  run: (id: TId) => Promise<DomainResult<unknown, E>>
  invalidateCaches: () => void
  onSuccess: () => TState
  onUnknownError: (err: unknown) => TState
}

// `refuse` n'est exigé que s'il reste un code autre que `not_found` : un code ajouté au domaine casse chaque appelant au typage.
export function deleteEntity<TState>(config: DeleteEntityConfig<TState>): Promise<TState>
export function deleteEntity<TState, TId, E extends NotFound>(
  config: DeleteDomainEntityConfig<TState, TId, E>,
): Promise<TState>
export function deleteEntity<TState, TId, E extends { code: string }>(
  config: DeleteDomainEntityConfig<TState, TId, E> & { refuse: (error: Refusable<E>) => TState },
): Promise<TState>
export function deleteEntity<TState, TId, E extends { code: string }>(
  config:
    | DeleteEntityConfig<TState>
    | (DeleteDomainEntityConfig<TState, TId, E> & { refuse?: (error: Refusable<E>) => TState }),
): Promise<TState> {
  return "run" in config ? deleteByDomain(config) : deleteByDestroy(config)
}

async function deleteByDomain<TState, TId, E extends { code: string }>({
  actionName,
  events,
  rawId,
  idSchema,
  successLogFields,
  run,
  invalidateCaches,
  onSuccess,
  onUnknownError,
  // Sans `refuse`, les surcharges garantissent que `not_found` est le seul code : `assertNever` n'y est jamais atteint.
  refuse = (error: Refusable<E>): TState => assertNever(error as never),
}: DeleteDomainEntityConfig<TState, TId, E> & {
  refuse?: (error: Refusable<E>) => TState
}): Promise<TState> {
  const parsedId = idSchema.safeParse(rawId)
  if (!parsedId.success) return onSuccess()
  const id = parsedId.data

  return createActionLogger(actionName, async ({ log }) => {
    try {
      const result = await run(id)
      if (!result.ok) {
        if (result.error.code !== "not_found") return refuse(result.error as Refusable<E>)
        // Déjà supprimée : réaligner l'écran sans logguer une suppression qui n'a pas eu lieu.
        invalidateCaches()
        return onSuccess()
      }
      invalidateCaches()
      log.info({ event: events.success, ...successLogFields(id) })
      return onSuccess()
    } catch (err) {
      log.error({ err, event: events.failure })
      return onUnknownError(err)
    }
  })
}

function deleteByDestroy<TState>(config: DeleteEntityConfig<TState>): Promise<TState> {
  return createActionLogger(config.actionName, async ({ log }) => {
    if (config.precondition) {
      const shortCircuit = await config.precondition({ log })
      if (shortCircuit) return shortCircuit
    }

    try {
      await config.destroy()
      config.invalidateCaches()
      log.info({ event: config.events.success, ...config.successLogFields })
      return config.onSuccess()
    } catch (err) {
      // Déjà supprimée (autre onglet, double clic) : idempotent. Un P2025 d'une instruction secondaire annule la transaction, la ligne existe alors encore.
      if (await isRowGone(err, config.exists)) {
        config.invalidateCaches()
        return config.onSuccess()
      }

      log.error({ err, event: config.events.failure, ...config.errorLogFields })
      return config.onUnknownError(err)
    }
  })
}

const UNKNOWN_ERROR = { ok: false, message: "unknown_error" } as const

// Suppression dont le seul refus du domaine est `not_found` (déjà supprimé) : le résultat de `destroy` n'est pas lu.
export const deleteResult = (invalidateCaches: () => void) => ({
  invalidateCaches,
  onSuccess: () => ({ ok: true, message: null }) as const,
  onUnknownError: () => UNKNOWN_ERROR,
})

// Action sur une cible existante hors formulaire (cocher, avancer, lier) : `DeleteState` porte succès et refus nommés.
export interface ChangeEntityConfig<
  TInput extends object,
  TValue,
  E extends { code: string },
  TRefusal extends string,
> {
  actionName: string
  events: ActionEvents
  schema: z.ZodType<TInput>
  input: unknown
  persist: (data: TInput) => Promise<DomainResult<TValue, E>>
  successLogFields: (data: TInput, value: TValue) => Record<string, unknown>
  invalidateCaches: () => void
  onDomainError: (error: E) => DomainFailure<DeleteState<TRefusal>>
}

export const NO_INPUT = z.object({})

export function changeFailure<TRefusal extends string>(
  message: TRefusal,
  invalidate = false,
): DomainFailure<DeleteState<TRefusal>> {
  return { state: { ok: false, message }, invalidate }
}

export function changeEntity<
  TInput extends object,
  TValue,
  E extends { code: string },
  TRefusal extends string,
>(config: ChangeEntityConfig<TInput, TValue, E, TRefusal>): Promise<DeleteState<TRefusal>> {
  return saveEntity<TInput, DeleteState<TRefusal>, TValue, E>({
    ...config,
    // Une valeur refusée par le schéma vient d'un appel forgé : l'écran n'en propose aucune.
    onValidationError: () => UNKNOWN_ERROR,
    onSuccess: () => ({ ok: true, message: null }),
    onUnknownError: () => UNKNOWN_ERROR,
    // Sans version : `E` ne porte pas `stale`, `saveEntity` exige pourtant ce rendu.
    onStale: () => UNKNOWN_ERROR,
  })
}
