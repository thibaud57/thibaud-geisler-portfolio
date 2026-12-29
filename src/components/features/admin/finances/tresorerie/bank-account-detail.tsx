import { headerBadge, type DetailContent } from "@/components/features/admin/detail/DetailDialog"
import { textSection } from "@/components/features/admin/detail/detail-sections"
import { CompanyLink } from "@/components/features/admin/display/record-links"
import { formatBalanceCents } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import {
  BANK_ACCOUNT_FIELD_LABELS as LABELS,
  BANK_ACCOUNT_KIND_ICONS,
  BANK_ACCOUNT_KIND_LABELS,
} from "@/lib/finances/bank-accounts"
import type { AdminBankAccount } from "@/server/queries/finances"

export function buildBankAccountDetail(
  account: AdminBankAccount,
  onEdit: () => void,
): DetailContent {
  return {
    title: account.name,
    badges: [headerBadge(account.kind, BANK_ACCOUNT_KIND_LABELS, BANK_ACCOUNT_KIND_ICONS)],
    sections: [
      {
        rows: [
          { label: LABELS.company, value: <CompanyLink company={account.company} /> },
          {
            label: LABELS.balance,
            value: `${formatBalanceCents(account.balanceCents)} au ${formatDateOnly(account.balanceOn)}`,
          },
        ],
      },
      textSection(LABELS.notes, account.notes),
    ],
    onEdit,
  }
}
