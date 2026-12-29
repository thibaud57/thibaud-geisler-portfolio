import type { Route } from "next"
import { notFound, redirect } from "next/navigation"

import { loanDetailHref, placementDetailHref } from "@/lib/admin/routes"
import {
  financeRecordIdSchema,
  isFinanceChildEntity,
  type FinanceChildEntity,
} from "@/lib/finances/record-links"
import { getCurrentUser } from "@/lib/get-current-user"
import {
  loanBalanceIdSchema,
  loanDocumentIdSchema,
  loanPhaseIdSchema,
  placementStatementIdSchema,
  type LoanId,
} from "@/lib/ids"
import {
  findLoanBalanceRecord,
  findLoanDocumentRecord,
  findLoanPhaseRecord,
  findStatementRecord,
} from "@/server/queries/finance-records"

const loanHrefOf = (child: { parentId: LoanId } | null) => child && loanDetailHref(child.parentId)

const PARENT_HREFS: Record<FinanceChildEntity, (id: string) => Promise<Route | null>> = {
  "loan-phase": async (id) => loanHrefOf(await findLoanPhaseRecord(loanPhaseIdSchema.parse(id))),
  "loan-balance": async (id) =>
    loanHrefOf(await findLoanBalanceRecord(loanBalanceIdSchema.parse(id))),
  "loan-document": async (id) =>
    loanHrefOf(await findLoanDocumentRecord(loanDocumentIdSchema.parse(id))),
  "placement-statement": async (id) => {
    const statement = await findStatementRecord(placementStatementIdSchema.parse(id))
    return statement && placementDetailHref(statement.parentId)
  },
}

// Adresse stable d'un enfant écrit par un agent : le fil de l'admin ne connaît pas le prêt ou le placement qui le porte.
export default async function FinanceRecordPage({
  params,
}: PageProps<"/admin/finances/fiche/[entity]/[id]">) {
  await getCurrentUser()
  const { entity, id } = await params
  const parsedId = financeRecordIdSchema.safeParse(id)
  if (!isFinanceChildEntity(entity) || !parsedId.success) notFound()

  const href = await PARENT_HREFS[entity](parsedId.data)
  if (!href) notFound()

  redirect(href)
}
