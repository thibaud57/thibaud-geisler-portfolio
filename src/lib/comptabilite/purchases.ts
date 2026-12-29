import {
  Blocks,
  Briefcase,
  Building,
  Car,
  CircleAlert,
  CircleCheck,
  CircleSlash,
  Clock,
  Coffee,
  Fuel,
  Gift,
  GraduationCap,
  Laptop,
  MapPin,
  ShieldCheck,
  Smartphone,
} from "lucide-react"

import type { Purchase, PurchaseCategory, PurchaseVatKind } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import type { IconComponent } from "@/lib/icons"
import { tintedIcons } from "@/lib/tinted-icon"

// Tous les jours sont ceux des colonnes `@db.Date` : minuit UTC.
// `vatCents` n'est présente que quand la TVA est facturée.
export interface PurchaseLine extends Readonly<
  Pick<
    Purchase,
    "category" | "vatKind" | "htCents" | "vatCents" | "professionalShare" | "issuedOn" | "paidOn"
  >
> {
  readonly hasFile: boolean
}

// Taux normal, appliqué par le client à un service facturé sans TVA depuis l'étranger (CA3, ligne A3) :
// https://www.impots.gouv.fr/sites/default/files/formulaires/3310-ca3-sd/2026/3310-ca3-sd_5426.pdf
const STANDARD_VAT_RATE_BP = 2000

// Les arrondis d'une facture à plusieurs lignes peuvent dépasser le taux normal de quelques centimes.
const VAT_ROUNDING_TOLERANCE_CENTS = 100

// Rien ne se récupère d'un bien utilisé à plus de 90 % hors de l'entreprise :
// https://bofip.impots.gouv.fr/bofip/1182-PGP.html/identifiant=BOI-TVA-DED-30-10-20151007
const MINIMUM_PROFESSIONAL_SHARE = 10

export const PROFESSIONAL_SHARE_RANGE = { min: 1, max: 100 } as const

// Coefficient d'admission, article 206 de l'annexe II au CGI :
// https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000049904359
export const PURCHASE_ADMISSION_PERCENT: Record<PurchaseCategory, number> = {
  MATERIEL: 100,
  LOGICIEL: 100,
  TELECOM: 100,
  ASSURANCE: 100,
  TRANSPORT: 0,
  HOTEL: 0,
  REPAS: 100,
  FORMATION: 100,
  HONORAIRES: 100,
  VEHICULE: 0,
  CADEAU: 0,
  CARBURANT: 80,
  AUTRE: 100,
}

// Par an et par bénéficiaire, seuil revu tous les cinq ans :
// https://entreprendre.service-public.gouv.fr/vosdroits/F23569
export const SMALL_GIFT_LIMIT_EUROS = 73

export const PURCHASE_CATEGORY_LABELS: Record<PurchaseCategory, string> = {
  MATERIEL: "Matériel",
  LOGICIEL: "Logiciel",
  TELECOM: "Télécom",
  ASSURANCE: "Assurance",
  TRANSPORT: "Transport",
  HOTEL: "Hôtel",
  REPAS: "Repas",
  FORMATION: "Formation",
  HONORAIRES: "Honoraires",
  VEHICULE: "Véhicule",
  CADEAU: "Cadeau",
  CARBURANT: "Carburant",
  AUTRE: "Autre",
}

export const PURCHASE_CATEGORY_ICONS: Record<PurchaseCategory, IconComponent | null> = {
  MATERIEL: Laptop,
  LOGICIEL: Blocks,
  TELECOM: Smartphone,
  ASSURANCE: ShieldCheck,
  TRANSPORT: MapPin,
  HOTEL: Building,
  REPAS: Coffee,
  FORMATION: GraduationCap,
  HONORAIRES: Briefcase,
  VEHICULE: Car,
  CADEAU: Gift,
  CARBURANT: Fuel,
  AUTRE: null,
}

export const PURCHASE_CATEGORY_HELP: Partial<Record<PurchaseCategory, string>> = {
  ASSURANCE: "En général facturée sans TVA : choisissez Sans TVA",
  TRANSPORT: "Train, avion, taxi, VTC : TVA non récupérable. Colis, stationnement : Autre",
  HOTEL: "Hôtel pour vous : TVA non récupérable. Hôtel d'un client : Autre",
  VEHICULE: "Voiture particulière, achat, location, entretien ou pièces : TVA non récupérable",
  CADEAU: `TVA non récupérable. Cadeau de ${SMALL_GIFT_LIMIT_EUROS} € TTC au plus par personne et par an : Autre`,
  CARBURANT: "Essence ou gazole d'une voiture particulière : TVA récupérable à 80 %",
}

export const PURCHASE_VAT_KIND_LABELS: Record<PurchaseVatKind, string> = {
  FACTUREE: "Facturée",
  AUTOLIQUIDEE: "Autoliquidée",
  SANS_TVA: "Sans TVA",
}

export const PURCHASE_VAT_KIND_HELP: Record<PurchaseVatKind, string> = {
  FACTUREE: "La TVA figure sur la facture",
  AUTOLIQUIDEE: "Fournisseur étranger qui facture sans TVA : vous la déclarez et la récupérez",
  SANS_TVA: "Assurance, fournisseur en franchise",
}

export const PURCHASE_FIELD_LABELS = {
  // En-tête de la première colonne, qui nomme la fiche entière.
  purchase: "Achat",
  status: "Statut",
  year: "Année",
  label: "Objet",
  supplier: "Fournisseur",
  invoiceNumber: "N° de facture",
  budgetLine: "Ligne du budget",
  category: "Catégorie",
  professionalShare: "Part professionnelle (%)",
  // En lecture, la valeur porte elle-même son unité.
  professionalShareValue: "Part professionnelle",
  vatKind: "TVA",
  ht: "Total HT",
  vat: "Montant de TVA",
  ttc: "TTC",
  recoverable: "TVA récupérable",
  vatDeclaration: "Déclaration liée",
  issuedOn: "Émission",
  paidOn: "Paiement",
  notes: "Notes",
  file: "Facture",
} as const

const standardVatCents = (htCents: number) => Math.round((htCents * STANDARD_VAT_RATE_BP) / 10_000)

// Au-delà du taux normal, le HT ou le TTC a été saisi dans le champ de TVA. Un TTC saisi en Total HT passe : le ratio baisse.
const isVatTooHigh = (htCents: number, vatCents: number) =>
  vatCents > standardVatCents(htCents) + VAT_ROUNDING_TOLERANCE_CENTS

// Nul quand le montant convient. Le schéma le contrôle, le domaine aussi sur les valeurs fusionnées d'une modification ; `undefined` : champ absent d'un patch.
export function vatAmountIssue(
  vatKind: PurchaseVatKind | undefined,
  htCents: number | undefined,
  vatCents: number | null | undefined,
): "vat_required" | "vat_too_high" | null {
  if (vatKind === "FACTUREE" && vatCents === null) return "vat_required"
  const comparable = htCents !== undefined && typeof vatCents === "number"
  return comparable && isVatTooHigh(htCents, vatCents) ? "vat_too_high" : null
}

export function purchaseVatCents(line: PurchaseLine): number {
  switch (line.vatKind) {
    case "FACTUREE":
      // `null` : montant pas encore saisi dans le formulaire, la base l'impose à une TVA facturée.
      return line.vatCents ?? 0
    case "AUTOLIQUIDEE":
      return standardVatCents(line.htCents)
    case "SANS_TVA":
      return 0
    default:
      return assertNever(line.vatKind)
  }
}

export function purchaseTtcCents(line: PurchaseLine): number {
  return line.htCents + (line.vatKind === "FACTUREE" ? purchaseVatCents(line) : 0)
}

// Ce que la nature de l'achat permet, indépendamment de sa facture et de sa date.
function isVatAdmitted(line: PurchaseLine): boolean {
  return (
    // Type « Sans TVA » ou facture à 0 € : rien à récupérer.
    purchaseVatCents(line) > 0 &&
    PURCHASE_ADMISSION_PERCENT[line.category] > 0 &&
    line.professionalShare >= MINIMUM_PROFESSIONAL_SHARE
  )
}

// La date d'assujettissement n'y entre pas : un achat rattaché le reste quand le régime change.
export function recoverableVatCents(line: PurchaseLine): number {
  if (!line.hasFile || !isVatAdmitted(line)) return 0
  const admission = PURCHASE_ADMISSION_PERCENT[line.category]
  return Math.round((purchaseVatCents(line) * line.professionalShare * admission) / 10_000)
}

// Due en entier, quelles que soient la part professionnelle et la catégorie.
export function selfAssessedVatCents(line: PurchaseLine): number {
  return line.vatKind === "AUTOLIQUIDEE" && line.hasFile ? purchaseVatCents(line) : 0
}

export function awaitedVatCents(line: PurchaseLine): number {
  return line.hasFile ? 0 : recoverableVatCents({ ...line, hasFile: true })
}

// `null` vaut franchise.
export function isPurchaseLiable(
  line: Pick<PurchaseLine, "issuedOn">,
  vatLiableSince: Date | null,
): boolean {
  return vatLiableSince !== null && line.issuedOn >= vatLiableSince
}

export interface PurchaseContext {
  readonly vatLiableSince: Date | null
  // Rattaché à une déclaration de TVA.
  readonly attached: boolean
}

// Sa TVA entre en compte : assujetti à sa date d'émission, ou déjà rattaché, quoi que dise ensuite le régime.
export function isPurchaseCounted(
  line: Pick<PurchaseLine, "issuedOn">,
  { vatLiableSince, attached }: PurchaseContext,
): boolean {
  return attached || isPurchaseLiable(line, vatLiableSince)
}

export function vatDayOf(line: PurchaseLine): Date | null {
  switch (line.vatKind) {
    case "FACTUREE":
      return line.paidOn
    case "AUTOLIQUIDEE":
      return line.issuedOn
    case "SANS_TVA":
      return null
    default:
      return assertNever(line.vatKind)
  }
}

export type PurchaseStatus = "A_RECUPERER" | "RECUPEREE" | "SANS_FACTURE" | "NON_RECUPERABLE"

export const PURCHASE_STATUS_LABELS: Record<PurchaseStatus, string> = {
  A_RECUPERER: "À récupérer",
  RECUPEREE: "Récupérée",
  SANS_FACTURE: "Sans facture",
  NON_RECUPERABLE: "Non récupérable",
}

export const PURCHASE_STATUS_ICONS: Record<PurchaseStatus, IconComponent> = tintedIcons({
  A_RECUPERER: [Clock, "warning"],
  RECUPEREE: [CircleCheck, "success"],
  SANS_FACTURE: [CircleAlert, "destructive"],
  NON_RECUPERABLE: [CircleSlash, "muted"],
})

// L'ordre des tests fait le statut : une TVA autoliquidée sans facture reste due, même non récupérable.
export function purchaseStatus(line: PurchaseLine, context: PurchaseContext): PurchaseStatus {
  if (!isPurchaseCounted(line, context)) return "NON_RECUPERABLE"
  if (line.vatKind === "AUTOLIQUIDEE" && !line.hasFile) return "SANS_FACTURE"
  if (!isVatAdmitted(line)) return "NON_RECUPERABLE"
  if (context.attached) return "RECUPEREE"
  return line.hasFile ? "A_RECUPERER" : "SANS_FACTURE"
}
