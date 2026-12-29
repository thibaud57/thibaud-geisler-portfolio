import "server-only"

import type { StoredFile } from "@/server/queries/stored-file"

// Refus propres aux agents : un agent ne retire aucun fichier, l'admin garde ce pouvoir.

const LOAN_WITH_DOCUMENTS_REFUSAL =
  "This loan carries a document, and an agent removes no file: it cannot be deleted by an agent. The owner deletes it on the Dettes screen of the admin."

export const loanDeleteRefusal = ({ documents }: { documents: readonly unknown[] }) =>
  documents.length === 0 ? null : LOAN_WITH_DOCUMENTS_REFUSAL

const STATEMENT_WITH_REPORT_REFUSAL =
  "This statement carries a report, and an agent removes no file: it cannot be deleted by an agent. The owner deletes it on the Investissement screen of the admin."

const PLACEMENT_WITH_REPORTS_REFUSAL =
  "A statement of this placement carries a report, and an agent removes no file: the placement cannot be deleted by an agent. The owner deletes it on the Investissement screen of the admin."

interface ReportedStatement {
  readonly file: StoredFile | null
}

export const statementDeleteRefusal = ({ file }: ReportedStatement) =>
  file === null ? null : STATEMENT_WITH_REPORT_REFUSAL

export const placementDeleteRefusal = ({
  statements,
}: {
  statements: readonly ReportedStatement[]
}) => (statements.every(({ file }) => file === null) ? null : PLACEMENT_WITH_REPORTS_REFUSAL)
