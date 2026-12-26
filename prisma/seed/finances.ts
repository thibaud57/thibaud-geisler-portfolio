// Budget, prêts, placements, comptes et prévisionnel
import type { Prisma } from "@/generated/prisma/client"

import type { SeedDates } from "./dates"
import { id, type WithId } from "./ids"

const SUPPLIERS: readonly WithId<Prisma.CompanyUncheckedCreateInput>[] = [
  {
    id: id(207),
    slug: "acme-cloud",
    name: "Acme Cloud",
    websiteUrl: "https://cloud.acme.example",
    types: ["FOURNISSEUR"],
    zones: ["FRANCE"],
  },
  {
    id: id(208),
    slug: "globex-mutuelle",
    name: "Globex Mutuelle",
    types: ["FOURNISSEUR"],
    zones: ["FRANCE"],
  },
  {
    id: id(209),
    slug: "initech-energie",
    name: "Initech Énergie",
    types: ["FOURNISSEUR"],
    zones: ["GRAND_EST"],
  },
]

const HOSTING_EXPENSE_ID = id(4010)
const HOSTING_PURCHASE_ID = id(2602)

const expenses = ({
  monthDay,
  monthStart,
  monthEnd,
  pastQuarterMonth,
}: SeedDates): readonly WithId<Prisma.ExpenseUncheckedCreateInput>[] => [
  {
    id: id(4001),
    name: "Loyer",
    usage: "PERSO",
    category: "LOGEMENT",
    frequency: "MENSUEL",
    amountCents: 80000,
    firstChargeOn: monthDay(-11, 5),
  },
  {
    id: id(4002),
    name: "Électricité",
    companyId: id(209),
    usage: "PERSO",
    category: "LOGEMENT",
    frequency: "MENSUEL",
    amountCents: 7000,
    firstChargeOn: monthDay(-11, 10),
  },
  {
    id: id(4003),
    name: "Complémentaire santé",
    companyId: id(208),
    usage: "PERSO",
    category: "SANTE",
    frequency: "MENSUEL",
    amountCents: 4500,
    firstChargeOn: monthDay(-11, 3),
  },
  {
    id: id(4004),
    name: "Courses",
    usage: "PERSO",
    category: "ALIMENTATION",
    frequency: "HEBDOMADAIRE",
    amountCents: 9000,
    firstChargeOn: monthDay(-11, 3),
  },
  {
    id: id(4005),
    name: "Charges de copropriété",
    usage: "PERSO",
    category: "LOGEMENT",
    frequency: "TRIMESTRIEL",
    amountCents: 24000,
    firstChargeOn: monthEnd(-11),
  },
  {
    id: id(4006),
    name: "Assurance habitation",
    companyId: id(208),
    usage: "PERSO",
    category: "ASSURANCE",
    frequency: "ANNUEL",
    amountCents: 18000,
    firstChargeOn: monthDay(-3, 15),
  },
  // Sans premier prélèvement : aucun prochain prélèvement à calculer.
  {
    id: id(4007),
    name: "Taxe foncière",
    usage: "PERSO",
    category: "IMPOT",
    frequency: "ANNUEL",
    amountCents: 90000,
  },
  {
    id: id(4008),
    name: "Salle de sport",
    usage: "PERSO",
    category: "LOISIRS",
    frequency: "MENSUEL",
    amountCents: 3000,
    firstChargeOn: monthDay(-11, 8),
    endsOn: monthEnd(-6),
  },
  {
    id: id(4009),
    name: "Assurance véhicule",
    companyId: id(208),
    usage: "PERSO",
    category: "TRANSPORT",
    frequency: "SEMESTRIEL",
    amountCents: 21000,
    firstChargeOn: monthDay(-10, 20),
    notes: "Tarif à comparer avant la prochaine échéance.",
  },
  {
    id: HOSTING_EXPENSE_ID,
    name: "Hébergement web",
    companyId: id(207),
    usage: "PRO",
    category: "LOGICIEL",
    frequency: "MENSUEL",
    amountCents: 4000,
    firstChargeOn: monthDay(pastQuarterMonth + 3, 5),
  },
  {
    id: id(4011),
    name: "Forfait mobile professionnel",
    usage: "PRO",
    category: "TELECOM",
    frequency: "MENSUEL",
    amountCents: 2000,
    firstChargeOn: monthDay(-11, 20),
  },
  {
    id: id(4012),
    name: "Suite bureautique",
    companyId: id(207),
    usage: "PRO",
    category: "LOGICIEL",
    frequency: "ANNUEL",
    amountCents: 12000,
    firstChargeOn: monthStart(-9),
  },
]

const LENDERS: readonly WithId<Prisma.CompanyUncheckedCreateInput>[] = [
  {
    id: id(210),
    slug: "globex-banque",
    name: "Globex Banque",
    types: ["ETABLISSEMENT_FINANCIER"],
    zones: ["FRANCE"],
  },
  {
    id: id(211),
    slug: "initech-credit",
    name: "Initech Crédit",
    types: ["ETABLISSEMENT_FINANCIER"],
    zones: ["FRANCE"],
  },
]

// Statuts, suspension en cours et courbe restent parlants quel que soit le jour du passage
const loans = ({
  monthStart,
  monthEnd,
}: SeedDates): readonly WithId<Prisma.LoanUncheckedCreateInput>[] => [
  {
    id: id(4101),
    name: "Prêt immobilier",
    kind: "IMMOBILIER",
    direction: "EMPRUNTE",
    companyId: id(210),
    capitalCents: 18000000,
    startedOn: monthStart(-36),
    chargeDay: 5,
    // Deux paliers : la mensualité monte dans un an.
    phases: {
      create: [
        {
          nature: "AMORTISSEMENT",
          startsOn: monthStart(-36),
          endsOn: monthEnd(11),
          rateBp: 180,
          paymentCents: 75000,
          insuranceCents: 3000,
        },
        {
          nature: "AMORTISSEMENT",
          startsOn: monthStart(12),
          rateBp: 180,
          paymentCents: 95000,
          insuranceCents: 3000,
        },
      ],
    },
    balances: {
      create: [
        { on: monthStart(-12), balanceCents: 17100000 },
        { on: monthStart(0), balanceCents: 16300000 },
      ],
    },
  },
  {
    id: id(4102),
    name: "Prêt auto",
    kind: "CONSOMMATION",
    direction: "EMPRUNTE",
    companyId: id(211),
    capitalCents: 1200000,
    startedOn: monthStart(-18),
    chargeDay: 10,
    phases: {
      create: [
        {
          nature: "AMORTISSEMENT",
          startsOn: monthStart(-18),
          rateBp: 490,
          paymentCents: 25000,
          insuranceCents: 800,
        },
      ],
    },
    balances: {
      create: [
        { on: monthStart(-12), balanceCents: 1075000 },
        { on: monthStart(0), balanceCents: 830000 },
      ],
    },
  },
  {
    id: id(4103),
    name: "Avance familiale",
    kind: "ENTRE_PROCHES",
    direction: "EMPRUNTE",
    counterpartyName: "Jane Doe",
    capitalCents: 300000,
    startedOn: monthStart(-10),
    chargeDay: 15,
    phases: {
      create: [
        {
          nature: "AMORTISSEMENT",
          startsOn: monthStart(-10),
          endsOn: monthEnd(-2),
          rateBp: 0,
          paymentCents: 10000,
          insuranceCents: 0,
        },
        {
          nature: "SUSPENSION",
          startsOn: monthStart(-1),
          endsOn: monthEnd(4),
          rateBp: 0,
          paymentCents: 0,
          insuranceCents: 0,
        },
        {
          nature: "AMORTISSEMENT",
          startsOn: monthStart(5),
          rateBp: 0,
          paymentCents: 10000,
          insuranceCents: 0,
        },
      ],
    },
    balances: { create: [{ on: monthStart(0), balanceCents: 210000 }] },
  },
  {
    id: id(4104),
    name: "Prêt travaux",
    kind: "CONSOMMATION",
    direction: "EMPRUNTE",
    companyId: id(210),
    capitalCents: 500000,
    startedOn: monthStart(-30),
    chargeDay: 20,
    phases: {
      create: [
        {
          nature: "AMORTISSEMENT",
          startsOn: monthStart(-30),
          rateBp: 300,
          paymentCents: 21000,
          insuranceCents: 0,
        },
      ],
    },
    balances: {
      create: [
        { on: monthStart(-12), balanceCents: 160000 },
        { on: monthStart(-2), balanceCents: 0 },
      ],
    },
  },
]

// Sans rapport déposé ; le premier relevé d'un placement n'a pas de versé
function placements({ today }: SeedDates): readonly WithId<Prisma.PlacementUncheckedCreateInput>[] {
  const year = today.getUTCFullYear()
  const yearEnd = (yearsAgo: number) => new Date(Date.UTC(year - yearsAgo, 11, 31))
  // Le 30 juin de l'année du passage, ou le jour même tant qu'il n'est pas passé : jamais un relevé futur
  const midYear = new Date(Math.min(Date.UTC(year, 5, 30), today.getTime()))

  return [
    {
      id: id(4201),
      name: "ETF Monde",
      companyId: id(210),
      category: "ACTIONS",
      vehicle: "PEA",
      targetShare: 65,
      monthlyPaymentCents: 30000,
      paymentDay: 15,
      statements: {
        create: [
          { on: yearEnd(4), valueCents: 800000 },
          { on: yearEnd(3), valueCents: 1240000, paidInCents: 360000 },
          { on: yearEnd(2), valueCents: 1750000, paidInCents: 360000 },
          { on: yearEnd(1), valueCents: 2190000, paidInCents: 360000 },
          { on: midYear, valueCents: 2420000, paidInCents: 180000 },
        ],
      },
    },
    {
      id: id(4202),
      name: "Or physique",
      companyId: id(211),
      category: "OR",
      vehicle: "Compte-titres",
      targetShare: 20,
      monthlyPaymentCents: 10000,
      paymentDay: 31,
      statements: {
        create: [
          { on: yearEnd(3), valueCents: 380000 },
          { on: yearEnd(2), valueCents: 540000, paidInCents: 120000 },
          { on: yearEnd(1), valueCents: 710000, paidInCents: 120000 },
        ],
      },
    },
    {
      id: id(4203),
      name: "Bitcoin",
      companyId: id(211),
      category: "CRYPTO",
      vehicle: "Portefeuille",
      targetShare: 15,
      monthlyPaymentCents: 5000,
      paymentDay: 5,
      statements: {
        create: [
          { on: yearEnd(2), valueCents: 310000 },
          { on: yearEnd(1), valueCents: 325000, paidInCents: 60000 },
          { on: midYear, valueCents: 395000, paidInCents: 30000 },
        ],
      },
    },
    {
      id: id(4204),
      name: "Livret",
      companyId: id(210),
      category: "EPARGNE",
      vehicle: "Livret réglementé",
      monthlyPaymentCents: 20000,
      paymentDay: 1,
      statements: {
        create: [
          { on: yearEnd(4), valueCents: 600000 },
          { on: yearEnd(3), valueCents: 858000, paidInCents: 240000 },
          { on: yearEnd(2), valueCents: 1124000, paidInCents: 240000 },
          { on: yearEnd(1), valueCents: 1391000, paidInCents: 240000 },
        ],
      },
    },
    {
      id: id(4205),
      name: "Plan retraite",
      companyId: id(211),
      category: "RETRAITE",
      vehicle: "PER",
      monthlyPaymentCents: 16000,
      paymentDay: 28,
      status: "EN_PAUSE",
      statements: {
        create: [
          { on: yearEnd(2), valueCents: 420000 },
          { on: yearEnd(1), valueCents: 640000, paidInCents: 192000 },
        ],
      },
    },
  ]
}

const bankAccounts = ({
  today,
  day,
  monthStart,
}: SeedDates): readonly WithId<Prisma.BankAccountUncheckedCreateInput>[] => [
  {
    id: id(4301),
    name: "Compte pro",
    companyId: id(210),
    kind: "PRO",
    balanceCents: 1420000,
    balanceOn: today,
  },
  {
    id: id(4302),
    name: "Compte courant",
    companyId: id(211),
    kind: "PERSO",
    balanceCents: 385000,
    balanceOn: day(-3),
  },
  {
    id: id(4303),
    name: "Livret impôts",
    companyId: id(210),
    kind: "PROVISION",
    balanceCents: 500000,
    balanceOn: monthStart(0),
  },
]

const FORECAST_SCENARIOS: readonly WithId<Prisma.ForecastScenarioUncheckedCreateInput>[] = [
  {
    id: id(4401),
    name: "Même mission, plein temps",
    daysPerWeek: 5,
    dailyRate: 420,
    workingDays: 218,
    leaveDays: 25,
  },
  {
    id: id(4402),
    name: "Trois jours par semaine",
    daysPerWeek: 3,
    dailyRate: 600,
    workingDays: 218,
    leaveDays: 25,
    notes: "Deux jours par semaine sur mes produits",
  },
]

// Le mois prochain : un mois qui porte déjà un CRA ou une facture ne s'ajuste plus
const forecastAdjustment = ({
  monthStart,
}: SeedDates): WithId<Prisma.ForecastAdjustmentUncheckedCreateInput> => ({
  id: id(4501),
  month: monthStart(1),
  days: 12,
  dailyRate: 600,
  notes: "Une semaine de congés",
})

// Après la comptabilité : une dépense se rattache à l'un de ses achats
export async function seedFinances(
  prisma: Prisma.TransactionClient,
  dates: SeedDates,
): Promise<void> {
  await prisma.company.createMany({ data: [...SUPPLIERS, ...LENDERS] })
  await prisma.expense.createMany({ data: [...expenses(dates)] })
  await prisma.purchase.update({
    where: { id: HOSTING_PURCHASE_ID },
    data: { expenseId: HOSTING_EXPENSE_ID },
  })
  // Phases, restants dus et relevés s'écrivent avec leur prêt ou leur placement, hors de portée de createMany
  for (const loan of loans(dates)) await prisma.loan.create({ data: loan })
  for (const placement of placements(dates)) await prisma.placement.create({ data: placement })
  await prisma.bankAccount.createMany({ data: [...bankAccounts(dates)] })
  await prisma.forecastScenario.createMany({ data: [...FORECAST_SCENARIOS] })
  await prisma.forecastAdjustment.create({ data: forecastAdjustment(dates) })
}
