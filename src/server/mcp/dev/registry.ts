import "server-only"

import { entityTable } from "@/server/mcp/entity-definition"

import { devCardEntity } from "./entities/dev-card"
import { devProjectEntity } from "./entities/dev-project"

export const DEV_ENTITY_BY_NAME = entityTable({
  "dev-project": devProjectEntity,
  "dev-card": devCardEntity,
})

export type DevEntity = keyof typeof DEV_ENTITY_BY_NAME

export const DEV_ENTITIES = Object.values(DEV_ENTITY_BY_NAME)

export const DEV_ENTITY_NAMES = DEV_ENTITIES.map((entry) => entry.entity)
