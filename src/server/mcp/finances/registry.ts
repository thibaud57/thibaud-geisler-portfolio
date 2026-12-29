import "server-only"

import { entityTable } from "@/server/mcp/entity-definition"

import { bankAccountEntity } from "./entities/bank-account"
import { expenseEntity } from "./entities/expense"
import { forecastScenarioEntity } from "./entities/forecast-scenario"
import { loanEntity } from "./entities/loan"
import { loanBalanceEntity } from "./entities/loan-balance"
import { loanDocumentEntity } from "./entities/loan-document"
import { loanPhaseEntity } from "./entities/loan-phase"
import { placementEntity } from "./entities/placement"
import { placementStatementEntity } from "./entities/placement-statement"

export const FINANCES_ENTITY_BY_NAME = entityTable({
  expense: expenseEntity,
  loan: loanEntity,
  "loan-phase": loanPhaseEntity,
  "loan-balance": loanBalanceEntity,
  "loan-document": loanDocumentEntity,
  placement: placementEntity,
  "placement-statement": placementStatementEntity,
  "bank-account": bankAccountEntity,
  "forecast-scenario": forecastScenarioEntity,
})

export type FinancesEntity = keyof typeof FINANCES_ENTITY_BY_NAME

export const FINANCES_ENTITIES = Object.values(FINANCES_ENTITY_BY_NAME)

export const FINANCES_ENTITY_NAMES = FINANCES_ENTITIES.map((entry) => entry.entity)
