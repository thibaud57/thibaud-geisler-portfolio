import "server-only"
import type { CallToolResult } from "@modelcontextprotocol/server"
import { z } from "zod"

import { readableIdSchema, type RecordLabel } from "@/lib/schemas/record-labels"
import type { McpLogger } from "@/server/mcp/logger"

import { toolError, toolJson } from "./results"

export interface SearchHit<E extends string = string> {
  entity: E
  id: string
  label: string
  hint: string
  // Autres écritures qui désignent la fiche (numéro), comparées en entier pour le classement, absentes de la réponse
  exact?: readonly string[]
  // Personne opposée à la prospection : l'agent sait qu'il ne doit pas la recréer
  optedOut?: true
}

export const joinHint = (...parts: readonly (string | null | undefined)[]): string =>
  parts.filter((part) => part !== null && part !== undefined && part !== "").join(" · ")

export interface WriteContext {
  log: McpLogger
}

// Ce que la suppression d'une fiche a emporté avec elle (fichiers R2, etc.).
export interface CascadeItem {
  entity: string
  ids: readonly string[]
}

export const fileCascade = (ids: readonly string[]): CascadeItem[] =>
  ids.length === 0 ? [] : [{ entity: "file", ids }]

// Seules les entités emportées figurent dans la réponse : une liste vide n'apprend rien à l'agent.
export const presentCascade = (items: readonly CascadeItem[]): CascadeItem[] =>
  items.filter(({ ids }) => ids.length > 0)

export interface ToolText {
  title: string
  description: string
}

// Assemblés par `docsOf` : une entité ajoutée ne touche pas les outils.
export interface ToolDocs {
  readonly search?: string
  readonly fetch?: string
  readonly queryRow?: string
  readonly querySort?: string
  readonly create?: string
  readonly update?: string
  readonly delete?: string
}

// Méthodes plutôt que propriétés fonction : une entité à schémas plus précis reste assignable à `RegisteredEntity`
interface EntityDefinition<
  E extends string,
  TQuery extends z.ZodObject,
  TCreate extends z.ZodObject,
  TUpdate extends z.ZodObject,
  TDelete extends z.ZodObject,
> {
  entity: E
  docs: ToolDocs
  search(query: string): Promise<readonly SearchHit<E>[]>
  fetch(id: string): Promise<object | null>
  // Le nom que la suppression (à défaut la recherche) donne à la fiche, `null` si elle est introuvable
  labelOf(id: string): Promise<RecordLabel | null>
  querySchema: TQuery
  query(params: z.output<TQuery>): Promise<{ rows: readonly object[]; total: number }>
  createSchema: TCreate
  create(input: z.output<TCreate>, ctx: WriteContext): Promise<CallToolResult>
  updateSchema: TUpdate
  update(input: z.output<TUpdate>, ctx: WriteContext): Promise<CallToolResult>
  // Posés ensemble : une entité sans suppression n'entre pas dans l'enum de `_delete`.
  deleteSchema?: TDelete
  delete?(input: z.output<TDelete>, ctx: WriteContext): Promise<CallToolResult>
}

export interface RegisteredEntity<E extends string> {
  entity: E
  docs: ToolDocs
  querySchema: z.ZodObject
  createSchema: z.ZodObject
  updateSchema: z.ZodObject
  search(query: string): Promise<readonly SearchHit<E>[]>
  fetch(id: string): Promise<object | null>
  labelOf(id: string): Promise<RecordLabel | null>
  query(args: unknown): Promise<CallToolResult>
  create(args: unknown, ctx: WriteContext): Promise<CallToolResult>
  update(args: unknown, ctx: WriteContext): Promise<CallToolResult>
  delete?(args: unknown, ctx: WriteContext): Promise<CallToolResult>
}

// Seul parse de la partie d'entité (le SDK la laisse brute) ; les champs racine, déjà parsés par le SDK, le sont deux fois (schémas idempotents).
function parsedWith<S extends z.ZodType, Rest extends unknown[]>(
  schema: S,
  run: (data: z.output<S>, ...rest: Rest) => Promise<CallToolResult>,
) {
  return async (args: unknown, ...rest: Rest): Promise<CallToolResult> => {
    const parsed = schema.safeParse(args)
    return parsed.success ? run(parsed.data, ...rest) : toolError(z.prettifyError(parsed.error))
  }
}

export function defineEntity<
  E extends string,
  TQuery extends z.ZodObject,
  TCreate extends z.ZodObject,
  TUpdate extends z.ZodObject,
  TDelete extends z.ZodObject = z.ZodObject,
>(definition: EntityDefinition<E, TQuery, TCreate, TUpdate, TDelete>): RegisteredEntity<E> {
  const { deleteSchema } = definition
  return {
    ...definition,
    // L'identifiant vient d'un agent : illisible, il ne doit pas faire échouer la lecture du lot
    labelOf: (id) => {
      const readable = readableIdSchema.safeParse(id)
      return readable.success ? definition.labelOf(readable.data) : Promise.resolve(null)
    },
    query: parsedWith(definition.querySchema, async (params) =>
      toolJson(await definition.query(params)),
    ),
    create: parsedWith(definition.createSchema, (input, ctx: WriteContext) =>
      definition.create(input, ctx),
    ),
    update: parsedWith(definition.updateSchema, (input, ctx: WriteContext) =>
      definition.update(input, ctx),
    ),
    ...(deleteSchema &&
      definition.delete && {
        delete: parsedWith(deleteSchema, definition.delete.bind(definition)),
      }),
  }
}

// Une entité absente ou rangée sous un autre nom casse au typage.
export function entityTable<const T extends { [K in keyof T & string]: RegisteredEntity<K> }>(
  table: T,
): T {
  return table
}
