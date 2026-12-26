// Taux, factures, achats et déclarations : les montants déclarés sont ceux que l'app recalcule, sans quoi ses écrans signalent un écart
import type { Prisma } from "@/generated/prisma/client"
import { purchaseFileKey } from "@/lib/asset-keys"
import { urssafAmounts, urssafDefaultDueOn } from "@/lib/comptabilite/declarations"
import { invoiceAmounts, type InvoiceLine } from "@/lib/comptabilite/invoice-amounts"
import {
  recoverableVatCents,
  selfAssessedVatCents,
  type PurchaseLine,
} from "@/lib/comptabilite/purchases"
import { toMonthValue } from "@/lib/crm/opportunities"
import { sum } from "@/lib/sum"

import type { SeedDates } from "./dates"
import { id, PUBLISHER_ID, type WithId } from "./ids"

const CONTRIBUTION_RATE_BP = 2500

const accountingRate = ({
  monthStart,
  pastQuarterMonth,
}: SeedDates): WithId<Prisma.AccountingRateUncheckedCreateInput> => ({
  id: id(2201),
  publisherId: PUBLISHER_ID,
  validFrom: monthStart(pastQuarterMonth),
  contributionRateBp: CONTRIBUTION_RATE_BP,
  withAcre: false,
  taxProvisionRateBp: 1000,
  microCeilingCents: 8_360_000,
})

type SeedInvoice = WithId<Prisma.InvoiceUncheckedCreateInput> &
  InvoiceLine & { issuedOn: Date; paidOn: Date | null }

// Une par CRA envoyé, toutes payées sauf celle du mois dernier, qui reste en attente
function invoices({
  day,
  monthDay,
  monthStart,
  monthEnd,
  pastQuarterMonth,
}: SeedDates): readonly SeedInvoice[] {
  const pastMission = [10, 10, 13, 12].map((quantity, index) => {
    const month = pastQuarterMonth + index
    return {
      opportunityId: id(502),
      phaseId: index < 2 ? id(1401) : id(1402),
      contractorId: id(203),
      month: monthStart(month),
      issuedOn: monthEnd(month),
      paidOn: monthDay(month + 1, 27),
      quantity,
      dailyRate: 700,
    }
  })
  const ongoingMission = {
    opportunityId: id(504),
    phaseId: id(1403),
    contractorId: id(202),
    dailyRate: 600,
  }
  return [
    ...pastMission,
    {
      ...ongoingMission,
      month: monthStart(-2),
      issuedOn: monthEnd(-2),
      paidOn: monthDay(-1, 20),
      quantity: 16.5,
    },
    {
      ...ongoingMission,
      month: monthStart(-1),
      // À la fin du mois dernier, ou assez récemment pour ne pas passer en retard un 31
      issuedOn: new Date(Math.max(monthEnd(-1).getTime(), day(-30).getTime())),
      paidOn: null,
      quantity: 15,
    },
  ].map((invoice, index) => ({
    ...invoice,
    id: id(2301 + index),
    number: `F${toMonthValue(invoice.issuedOn).replace("-", "")}-${index + 1}`,
    unit: "JOUR",
    vatRateBp: 2000,
    vatBaseCents: null,
  }))
}

// Le seed n'écrit rien dans R2 : la clé pointe un objet absent, son téléchargement répond 404.
const purchaseFile = (n: number, fileName: string) => ({
  fileKey: purchaseFileKey(id(n), "pdf"),
  fileName,
  size: 24_000,
})

type SeedPurchase = WithId<Prisma.PurchaseUncheckedCreateInput> &
  Pick<PurchaseLine, "issuedOn" | "paidOn"> & {
    // Trimestre déclaré qui a compté l'achat, depuis le premier
    declaredIn?: number
  }

// L'achat tel que l'app le lit en base, défauts du schéma compris
const purchaseLine = (purchase: SeedPurchase): PurchaseLine => ({
  ...purchase,
  vatCents: purchase.vatCents ?? null,
  professionalShare: purchase.professionalShare ?? 100,
  hasFile: typeof purchase.fileKey === "string",
})

const purchases = ({
  monthDay,
  monthStart,
  pastQuarterMonth,
}: SeedDates): readonly SeedPurchase[] => {
  const boughtOn = (month: number, dayOfMonth: number) => {
    const date = monthDay(pastQuarterMonth + month, dayOfMonth)
    return { issuedOn: date, paidOn: date }
  }
  return [
    {
      id: id(2601),
      label: "Écran 27 pouces",
      supplier: "Acme Store",
      invoiceNumber: "AS-1001",
      category: "MATERIEL",
      vatKind: "FACTUREE",
      htCents: 100_000,
      vatCents: 20_000,
      ...boughtOn(1, 10),
      declaredIn: 0,
      ...purchaseFile(2601, "acme-store-as-1001.pdf"),
    },
    {
      id: id(2602),
      label: "Hébergement applicatif",
      supplier: "Acme Cloud",
      invoiceNumber: "AC-2044",
      category: "LOGICIEL",
      vatKind: "AUTOLIQUIDEE",
      htCents: 4_000,
      ...boughtOn(3, 5),
      declaredIn: 1,
      ...purchaseFile(2602, "acme-cloud-ac-2044.pdf"),
    },
    {
      id: id(2603),
      label: "Plein de gazole",
      supplier: "Initech Stations",
      invoiceNumber: "IS-318",
      category: "CARBURANT",
      vatKind: "FACTUREE",
      htCents: 7_500,
      vatCents: 1_500,
      ...boughtOn(4, 12),
      declaredIn: 1,
      ...purchaseFile(2603, "initech-stations-is-318.pdf"),
    },
    // Sans facture : sa TVA reste en attente.
    {
      id: id(2604),
      label: "Forfait mobile",
      supplier: "Umbrella Telecom",
      invoiceNumber: "UT-0526",
      category: "TELECOM",
      vatKind: "FACTUREE",
      htCents: 3_000,
      vatCents: 600,
      professionalShare: 70,
      issuedOn: monthDay(pastQuarterMonth + 6, 20),
      paidOn: monthDay(pastQuarterMonth + 6, 28),
    },
    {
      id: id(2605),
      label: "Coffrets de fin de mission",
      supplier: "Acme Store",
      invoiceNumber: "AS-1187",
      category: "CADEAU",
      vatKind: "FACTUREE",
      htCents: 18_000,
      vatCents: 3_600,
      ...boughtOn(5, 18),
      ...purchaseFile(2605, "acme-store-as-1187.pdf"),
    },
    {
      id: id(2606),
      label: "Responsabilité civile professionnelle",
      supplier: "Globex Assurances",
      invoiceNumber: "GA-077",
      category: "ASSURANCE",
      vatKind: "SANS_TVA",
      htCents: 24_000,
      ...boughtOn(0, 15),
      ...purchaseFile(2606, "globex-assurances-ga-077.pdf"),
    },
    {
      id: id(2607),
      label: "Licence de l'éditeur de code",
      supplier: "Initech Software",
      invoiceNumber: "IN-552",
      category: "LOGICIEL",
      vatKind: "FACTUREE",
      htCents: 9_000,
      vatCents: 1_800,
      // Trimestre terminé, pas encore déclaré
      ...boughtOn(7, 3),
      ...purchaseFile(2607, "initech-software-in-552.pdf"),
    },
    // Daté du mois en cours : plus ancien, il finirait hors des « Achats ponctuels » de l'année
    {
      id: id(2608),
      label: "Clavier mécanique",
      supplier: "Acme Store",
      invoiceNumber: "AS-1302",
      category: "MATERIEL",
      vatKind: "FACTUREE",
      htCents: 8_000,
      vatCents: 1_600,
      issuedOn: monthStart(0),
      paidOn: monthStart(0),
      ...purchaseFile(2608, "acme-store-as-1302.pdf"),
    },
  ]
}

const paidBetween = (lines: readonly SeedInvoice[], start: Date, end: Date) =>
  lines
    .filter(({ paidOn }) => paidOn !== null && paidOn >= start && paidOn <= end)
    .map((line) => invoiceAmounts(line, null))

// Tous les mois depuis le premier encaissement jusqu'à l'avant-dernier, le dernier restant à déclarer
function urssafDeclarations(
  { monthDay, monthStart, monthEnd, pastQuarterMonth }: SeedDates,
  lines: readonly SeedInvoice[],
): readonly WithId<Prisma.UrssafDeclarationUncheckedCreateInput>[] {
  const firstPaidMonth = pastQuarterMonth + 1
  const lastDeclared = -2
  return Array.from({ length: lastDeclared - firstPaidMonth + 1 }, (_, index) => {
    const month = firstPaidMonth + index
    const paid = paidBetween(lines, monthStart(month), monthEnd(month))
    const { revenueEuros, contributions } = urssafAmounts(
      paid.map(({ htCents }) => htCents),
      { contributionRateBp: CONTRIBUTION_RATE_BP },
    )
    const dueOn = urssafDefaultDueOn(monthStart(month))
    return {
      id: id(2401 + index),
      month: monthStart(month),
      dueOn,
      declaredOn: monthDay(month + 1, 10),
      debitedOn: month < lastDeclared ? dueOn : null,
      declaredRevenueEuros: revenueEuros,
      declaredContributionsEuros: contributions.kind === "computed" ? contributions.euros : null,
    }
  })
}

const vatRecordId = (quarter: number): string => id(2501 + quarter)

// Les deux premiers trimestres d'assujettissement sont déclarés, le dernier terminé reste à faire
function vatDeclarations(
  { monthDay, monthStart, monthEnd, pastQuarterMonth }: SeedDates,
  lines: readonly SeedInvoice[],
  bought: readonly SeedPurchase[],
): readonly WithId<Prisma.VatDeclarationUncheckedCreateInput>[] {
  return [0, 1].map((quarter) => {
    const first = pastQuarterMonth + 3 * quarter
    const periodStart = monthStart(first)
    const periodEnd = monthEnd(first + 2)
    const paid = paidBetween(lines, periodStart, periodEnd)
    const attached = bought.filter(({ declaredIn }) => declaredIn === quarter).map(purchaseLine)
    return {
      id: vatRecordId(quarter),
      kind: "CA3_TRIMESTRIELLE",
      periodStart,
      periodEnd,
      declaredOn: monthDay(first + 3, 15),
      debitedOn: monthDay(first + 3, 24),
      declaredBaseCents: sum(paid.map(({ htCents }) => htCents)),
      declaredCollectedCents: sum(paid.map(({ vatCents }) => vatCents)),
      declaredSelfAssessedCents: sum(attached.map(selfAssessedVatCents)),
      declaredPurchaseVatCents: sum(attached.map(recoverableVatCents)),
    }
  })
}

export async function seedAccounting(
  prisma: Prisma.TransactionClient,
  dates: SeedDates,
): Promise<void> {
  const lines = invoices(dates)
  const bought = purchases(dates)

  await prisma.accountingRate.create({ data: accountingRate(dates) })
  await prisma.invoice.createMany({ data: [...lines] })
  await prisma.urssafDeclaration.createMany({ data: [...urssafDeclarations(dates, lines)] })
  await prisma.vatDeclaration.createMany({ data: [...vatDeclarations(dates, lines, bought)] })
  await prisma.purchase.createMany({
    data: bought.map(({ declaredIn, ...purchase }) => ({
      ...purchase,
      vatDeclarationId: declaredIn === undefined ? null : vatRecordId(declaredIn),
    })),
  })
}
