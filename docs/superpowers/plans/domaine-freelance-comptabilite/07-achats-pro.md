# Achats pro et TVA récupérable : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** enregistrer les achats de l'activité avec leur facture et leur TVA, et faire de cette TVA le déductible des déclarations de TVA.

**Architecture:** modèle `Purchase` dans le schema `freelance`, règles pures dans `src/lib/comptabilite/` (montants, statut, rattachement à une période), écritures sur le modèle de `src/server/comptabilite/invoices.ts`. Les périodes de TVA lisent les achats comme elles lisent les factures ; la première déclaration fige leur TVA et leur pose `vatDeclarationId`. Écran au découpage de Facturation, entité `purchase` dans le domaine MCP existant.

**Tech Stack:** Prisma 7 + PostgreSQL 18, Zod 4, Next.js 16 (Server Actions), React 19, shadcn/ui, Vitest 5, AWS SDK S3 vers R2, serveur MCP du projet.

**Spec:** `docs/superpowers/specs/domaine-freelance-comptabilite/07-achats-pro-design.md`

## Global Constraints

- Enums (schema `freelance`) : `PurchaseCategory { MATERIEL LOGICIEL TELECOM ASSURANCE TRANSPORT HOTEL REPAS FORMATION HONORAIRES VEHICULE CADEAU CARBURANT AUTRE }`, `PurchaseVatKind { FACTUREE AUTOLIQUIDEE SANS_TVA }`
- Montants en centimes (`Int`), part professionnelle en pourcentage entier de 1 à 100, jours en `@db.Date` à minuit UTC
- TVA autoliquidée = `Math.round(htCents * 0.2)` ; TTC = HT + TVA facturée seulement
- TVA récupérable = `Math.round(tva * part * admission / 10000)`, `admission` étant le pourcentage de la catégorie : 0 pour `TRANSPORT`, `HOTEL`, `VEHICULE`, `CADEAU`, 80 pour `CARBURANT`, 100 sinon ; 0 si `SANS_TVA`, sans fichier, part < 10. Un achat non rattaché émis avant `vatLiableSince`, ou en franchise, n'entre dans aucune période
- Jour de TVA : `paidOn` si `FACTUREE`, `issuedOn` si `AUTOLIQUIDEE`, aucun si `SANS_TVA`
- Rattachement : sa fiche si `vatDeclarationId`, toujours ; sinon la CA3 ou CA12 non déclarée la plus courte qui contient le jour de TVA, à défaut la première non déclarée qui commence après, sinon aucune ; jamais un `ACOMPTE_3514`
- Statut, dans cet ordre : `NON_RECUPERABLE` par date (non rattaché, émis avant l'assujettissement ou en franchise), `SANS_FACTURE` (autoliquidée sans fichier), `NON_RECUPERABLE` par nature (type, catégorie, part), `RECUPEREE` (rattaché), `SANS_FACTURE`, `A_RECUPERER` ; libellés « Non récupérable », « Sans facture », « Récupérée », « À récupérer » ; glyphes `CircleSlash` muted, `CircleAlert` destructive, `CircleCheck` success, `Clock` warning
- À reverser = collectée + autoliquidée − (TVA des achats + autre déductible) − acomptes imputés, signé ; sur une fiche déclarée, les trois premiers sont les montants figés
- Colonne `VatDeclaration.deductibleCents` renommée `otherDeductibleCents` par `ALTER TABLE … RENAME COLUMN`, jamais supprimée puis recréée
- Fichier d'un achat : `MISSION_DOCUMENT_EXTENSIONS`, clé `freelance/comptabilite/achats/<uuid>.<ext>`
- Logs `purchase:created`, `purchase:updated`, `purchase:deleted`, `purchase:orphan_file` et leurs `*_failed` : ids et clés seulement, jamais un montant ni un fournisseur
- Libellés : « Objet », « Fournisseur », « N° de facture », « Catégorie », « Part professionnelle (%) », « TVA », « Total HT », « Montant de TVA », « TTC », « TVA récupérable » (colonne « Récupérable »), « Déclaration liée », « Émission », « Paiement », « Notes », « Facture » (le fichier) ; montants au centime
- Tests : AAA, noms en anglais, données fictives (Acme Store, Globex Cloud) ; `just vitest <fichier>`. Depuis un worktree, jamais `just db` ni `docker compose`
- Aucun `git commit` pendant l'exécution

## Review Focus

- **Achat saisi après la déclaration de son mois** : il va à la période suivante, la déclarée ne bouge pas et ne signale aucun `drift`. Tests en Tasks 4 et 6
- **HT et TTC inversés à la saisie** : TVA au-delà de 20 % du HT refusée sur son champ, une TVA à quelques centimes de 20 % acceptée. Test en Task 5
- **Même facture enregistrée deux fois** (« Acme Store » au formulaire, « ACME STORE » par l'assistant) : refus nommé, rien n'est compté deux fois. Test en Task 5
- **Déclaration faite avant cette version** : colonnes figées des achats nulles, montants et à reverser inchangés, aucun `drift`. Test en Task 6
- **Achat autoliquidé d'une catégorie exclue ou à usage mixte** : la TVA due compte en entier, le déductible seulement pour sa part. Test en Task 4

---

### Task 1 : la TVA déductible saisie devient « Autre TVA déductible »

Renommage de bout en bout, sans changement de comportement : fait d'un trait, il évite un formulaire ou un outil qui poste l'ancien nom pendant que le domaine lit le nouveau.

**Files:**
- Create: `prisma/migrations/<horodatage>_vat_other_deductible/migration.sql`
- Modify: `prisma/schema.prisma`, `prisma/seed.ts`, `src/lib/comptabilite/declarations.ts`, `src/lib/comptabilite/declaration-views.ts`, `src/lib/schemas/vat-declaration.ts`, `src/server/comptabilite/declarations.ts`, `src/server/queries/comptabilite.ts`, `src/server/actions/declarations.ts`, `src/components/features/admin/comptabilite/declarations/` (`VatDeclarationFormDialog.tsx`, `vat-columns.tsx`, `declaration-detail.tsx`), `src/server/mcp/comptabilite/` (`entities/vat-declaration.ts`, `declaration-tools.ts`, `uploads.ts`, `views.ts`, `tools-list.snapshot.json`), `.claude/skills/verify/scripts/declarations.mjs`
- Test: tous les fichiers de test qui lisent `deductibleCents` ou `deductible` (`grep -rln "deductible" src --include=*.test.ts`)

**Interfaces:**
- Produces : colonne, champ Zod, champ de formulaire et `AdminVatPeriod` : `otherDeductibleCents` ; champ d'écriture et de lecture MCP : `otherDeductible` ; code d'erreur `deductible_not_allowed` inchangé ; `DECLARATION_FIELD_LABELS.otherDeductible = "Autre TVA déductible"` pour le champ du formulaire, `deductible: "Déductible"` gardé pour la colonne et la vue détail

- [ ] **Step 1 : adapter les tests** au nouveau nom, dont `it("rejects negative amounts")` de `schema.integration.test.ts` → `VatDeclaration_otherDeductibleCents_check`, et le champ `otherDeductible` accepté, `deductible` refusé par le schéma strict de `comptabilite_update`.

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/comptabilite src/lib/comptabilite src/lib/schemas/vat-declaration.test.ts src/server/actions/declarations.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** `pnpm prisma migrate dev --create-only --name vat_other_deductible`, puis remplacer le `DROP`/`ADD` que Prisma propose par `ALTER TABLE "freelance"."VatDeclaration" RENAME COLUMN "deductibleCents" TO "otherDeductibleCents"` et `ALTER TABLE "freelance"."VatDeclaration" RENAME CONSTRAINT "VatDeclaration_deductibleCents_check" TO "VatDeclaration_otherDeductibleCents_check"`. `pnpm prisma migrate deploy`, `pnpm prisma generate`. Prisma qui propose de réinitialiser la base : refuser et s'arrêter. Puis le renommage dans le code.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/comptabilite src/lib/comptabilite src/lib/schemas/vat-declaration.test.ts src/server/actions/declarations.test.ts src/server/queries/comptabilite.integration.test.ts src/server/mcp/comptabilite`
Expected : PASS. Puis `just typecheck` et `grep -rn "deductibleCents" src prisma/schema.prisma`, qui ne rend plus que `otherDeductibleCents`.

---

### Task 2 : schéma, migration, ids et helpers de test

**Files:**
- Modify: `prisma/schema.prisma`, `src/lib/ids.ts`, `src/server/record-version.ts`, `src/testing/test-tables.ts`, `src/testing/prisma.ts`
- Create: `prisma/migrations/<horodatage>_purchases/migration.sql`
- Test: `src/server/comptabilite/schema.integration.test.ts`

**Interfaces:**
- Produces (Prisma) : `Purchase { id uuid(7), label String, supplier String, invoiceNumber String?, category PurchaseCategory, vatKind PurchaseVatKind, htCents Int, vatCents Int?, professionalShare Int @default(100), issuedOn @db.Date, paidOn @db.Date?, notes?, fileKey? @unique, fileName?, size?, vatDeclarationId?, vatDeclaration VatDeclaration? onDelete SetNull, createdAt, updatedAt, @@unique([supplier, invoiceNumber]), @@index([vatDeclarationId]) }` ; `VatDeclaration { declaredSelfAssessedCents Int?, declaredPurchaseVatCents Int?, purchases Purchase[] }`
- Produces : `purchaseIdSchema`, `type PurchaseId` ; `Purchase` dans `LOCKABLE_TABLES`, `TABLE_SCHEMAS` et `ACCOUNTING_TEST_TABLES` ; `seedPurchase(data?: Partial<Prisma.PurchaseUncheckedCreateInput>): Promise<PurchaseId>` (défauts : « Écran 27 pouces », « Acme Store », `MATERIEL`, `FACTUREE`, `htCents: 100000`, `vatCents: 20000`, part 100, émis et payé le 2027-01-12, fichier présent avec une clé unique par appel)

- [ ] **Step 1 : écrire les tests**
- `it("ties the invoiced VAT to the invoiced kind")` : `vatCents` sur `AUTOLIQUIDEE`, puis `FACTUREE` sans `vatCents` → `checkViolation("Purchase_vatCents_check")`
- `it("rejects amounts and shares out of range")` : `htCents: 0` → `Purchase_htCents_check` ; `professionalShare: 0` et `101` → `Purchase_professionalShare_check`
- `it("counts an invoice of a supplier once")` : deux achats « Acme Store » n° `AS-1` → `P2002` ; deux achats sans numéro → acceptés
- `it("rejects negative frozen purchase amounts")` → `VatDeclaration_declaredPurchaseVatCents_check`
- `it("keeps a purchase when its declaration is cleared")` : fiche supprimée → `vatDeclarationId` nul

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/comptabilite/schema.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** : modèles, `pnpm prisma migrate dev --create-only --name purchases`, `CHECK` ajoutés à la main (`"htCents" > 0` ; `("vatKind" = 'FACTUREE') = ("vatCents" IS NOT NULL)` et `"vatCents" >= 0` ; part entre 1 et 100 ; `size > 0` ; `"declaredSelfAssessedCents" >= 0` et `"declaredPurchaseVatCents" >= 0` sur `VatDeclaration`), `pnpm prisma migrate deploy`, `pnpm prisma generate`. Prisma qui propose de réinitialiser la base : refuser et s'arrêter. Puis ids, table verrouillable et helpers.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/comptabilite src/server/queries/comptabilite.integration.test.ts`
Expected : PASS. Puis `just typecheck`.

---

### Task 3 : montants et statut d'un achat

**Files:**
- Create: `src/lib/comptabilite/purchases.ts`, `src/lib/comptabilite/purchase-files.ts`
- Test: `src/lib/comptabilite/purchases.test.ts`

**Interfaces:**
- Produces :
  - `interface PurchaseLine { category: PurchaseCategory; vatKind: PurchaseVatKind; htCents: number; vatCents: number | null; professionalShare: number; issuedOn: Date; paidOn: Date | null; hasFile: boolean }` (tout en `readonly`)
  - `purchaseVatCents(line): number`, `purchaseTtcCents(line): number`
  - `recoverableVatCents(line): number`, `selfAssessedVatCents(line): number` (0 hors `AUTOLIQUIDEE` ou sans fichier ; entière quelle que soit la part ou la catégorie) : la date d'assujettissement n'y entre pas
  - `isPurchaseLiable(line: Pick<PurchaseLine, "issuedOn">, vatLiableSince: Date | null): boolean`
  - `awaitedVatCents(line): number` : récupérable si le fichier était là, 0 quand il l'est déjà
  - `vatDayOf(line): Date | null`
  - `type PurchaseStatus = "A_RECUPERER" | "RECUPEREE" | "SANS_FACTURE" | "NON_RECUPERABLE"` ; `purchaseStatus(line, context: { vatLiableSince: Date | null; attached: boolean }): PurchaseStatus`
  - `PURCHASE_STATUS_LABELS`, `PURCHASE_STATUS_ICONS` (`tintedIcons`), `PURCHASE_CATEGORY_LABELS` (« Matériel », « Logiciel », « Télécom », « Assurance », « Transport », « Hôtel », « Repas », « Formation », « Honoraires », « Véhicule », « Cadeau », « Carburant », « Autre »), `PURCHASE_CATEGORY_ICONS` (`Laptop`, `Blocks`, `Smartphone`, `ShieldCheck`, `MapPin`, `Building`, `Coffee`, `GraduationCap`, `Briefcase`, `Car`, `Gift`, `Fuel` ; `AUTRE` sans glyphe, règle des énumérations), `PURCHASE_ADMISSION_PERCENT: Record<PurchaseCategory, number>`, `PURCHASE_CATEGORY_HELP: Partial<Record<PurchaseCategory, string>>` (`ASSURANCE` « En général facturée sans TVA : choisissez Sans TVA », `TRANSPORT` « Train, avion, taxi, VTC : TVA non récupérable. Colis, stationnement : Autre », `HOTEL` « Hôtel pour vous : TVA non récupérable. Hôtel d'un client : Autre », `VEHICULE` « Voiture particulière, achat, location, entretien ou pièces : TVA non récupérable », `CADEAU` « TVA non récupérable. Cadeau de 73 € TTC au plus par personne et par an : Autre », `CARBURANT` « Essence ou gazole d'une voiture particulière : TVA récupérable à 80 % »), `PURCHASE_VAT_KIND_LABELS` (« Facturée », « Autoliquidée », « Sans TVA »), `PURCHASE_VAT_KIND_HELP` (« La TVA figure sur la facture », « Fournisseur étranger qui facture sans TVA : vous la déclarez et la récupérez », « Assurance, fournisseur en franchise »), `PURCHASE_FIELD_LABELS`
  - `PURCHASE_FILE_EXTENSIONS` (réexport typé de `MISSION_DOCUMENT_EXTENSIONS`)

- [ ] **Step 1 : écrire les tests**
- `it.each("computes VAT, total and recoverable VAT of %s")` : facturée 100 000 / 20 000 → 20 000, 120 000, 20 000 ; autoliquidée 10 800 → 2 160, 10 800, 2 160 ; sans TVA 36 000 → 0, 36 000, 0
- `it("recovers the professional share only")` : 14 000 à 60 % → 8 400 ; 1 001 à 33 % → 330
- `it.each("recovers nothing for %s")` : `TRANSPORT`, `HOTEL`, `VEHICULE`, `CADEAU`, part 9, sans fichier
- `it("recovers 80 % of the fuel VAT")` : `CARBURANT`, TVA 1 000, part 100 → 800 ; part 50 → 400
- `it.each("is not liable %s")` : émis le 2026-12-31 pour un assujettissement au 2027-01-01, `vatLiableSince: null`
- `it("owes the whole self-assessed VAT of a mixed or excluded purchase")` : autoliquidée 10 000, part 50 → due 2 000, récupérable 1 000 ; en `TRANSPORT` → due 2 000, récupérable 0
- `it.each("gives %s its status")` : autoliquidée `TRANSPORT` sans fichier → `SANS_FACTURE` ; facturée `TRANSPORT` sans fichier → `NON_RECUPERABLE` ; rattaché en franchise ou avant l'assujettissement → `RECUPEREE` ; rattaché passé `HOTEL` → `NON_RECUPERABLE` ; libre avant l'assujettissement, autoliquidée sans fichier comprise → `NON_RECUPERABLE` ; libre sans fichier → `SANS_FACTURE` ; sinon `A_RECUPERER`
- `it("dates the VAT by payment, or by issue when self-assessed")` : facturée non payée → `null`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/comptabilite/purchases.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** les signatures. Constantes nommées : `SELF_ASSESSED_VAT_RATE_BP = 2000`, `MINIMUM_PROFESSIONAL_SHARE = 10`, `PURCHASE_ADMISSION_PERCENT`, `SMALL_GIFT_LIMIT_EUROS = 73` (repris par l'aide de `CADEAU`), chacune avec sa source officielle en commentaire (liens du spec et de `docs/knowledges/fiscalite-micro-entreprise.md`).

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/lib/comptabilite/purchases.test.ts`
Expected : PASS.

---

### Task 4 : rattachement aux périodes et montants d'une déclaration

**Files:**
- Create: `src/lib/comptabilite/purchase-periods.ts`
- Modify: `src/lib/comptabilite/declarations.ts`
- Test: `src/lib/comptabilite/purchase-periods.test.ts`, `src/lib/comptabilite/declarations.test.ts`

**Interfaces:**
- Consumes (Task 3) : `PurchaseLine`, `recoverableVatCents`, `selfAssessedVatCents`, `vatDayOf`
- Produces :
  - `interface VatPurchase extends PurchaseLine { id: PurchaseId; label: string; vatDeclarationId: string | null }` ; `interface TrackedVatPeriod extends VatPeriodKey { recordId: string | null; declaredOn: Date | null }`
  - `assignPurchases<P extends VatPurchase>(purchases: readonly P[], periods: readonly TrackedVatPeriod[], vatLiableSince: Date | null): ReadonlyMap<PeriodKey, readonly P[]>` : un achat rattaché y est toujours, sous sa fiche ; un achat libre n'y entre que si `isPurchaseLiable` et si son autoliquidée ou sa récupérable est positive
  - `interface PurchaseVat { selfAssessedBaseCents: number; selfAssessedCents: number; recoverableCents: number; equipmentCents: number; lateCents: number }` ; `purchaseVatOf(period: VatPeriodKey, purchases: readonly VatPurchase[]): PurchaseVat` ; `NO_PURCHASE_VAT`
  - `vatPayableCents(parts: { collectedCents: number; selfAssessedCents: number; deductibleCents: number; depositsImputedCents: number }): number`
  - `vatAmounts(period, invoices, record: { otherDeductibleCents: number | null; depositCents: number | null } | null, imputedDepositsCents, purchaseVat: PurchaseVat): VatAmounts` ; `VatAmounts` gagne `selfAssessedCents`, `purchaseVatCents`, `deductibleCents`
  - `hasDrift` compare aussi `selfAssessedCents` et `purchaseVatCents`
  - `DECLARATION_FIELD_LABELS` : `purchases: "Achats liés"`, `selfAssessed: "Autoliquidée"`

- [ ] **Step 1 : écrire les tests**
- `purchase-periods.test.ts`, périodes janvier (déclarée, fiche `r1`), février et T-suivant selon le cas :
  - `it("assigns a purchase to the period of its VAT day")`
  - `it("rolls a purchase entered after its declaration to the next open period")` : payé le 2027-01-20, janvier déclaré, février ouvert → février, `lateCents` égal à sa récupérable
  - `it("leaves a purchase of the current month without a period")` : payé le 2027-03-04, périodes jusqu'à février → absent de la carte
  - `it.each("keeps an attached purchase on its record when %s")` : `vatDeclarationId: "r1"` → janvier, paiement passé en mars, type passé `SANS_TVA`, catégorie passée `HOTEL`, `vatLiableSince: null`
  - `it("prefers the shortest open period that holds the day")` : T1 stocké et mois dérivés, tous non déclarés, achat du 10 janvier → janvier, ni T1 ni février
  - `it("skips a period declared before an older open one")` : février déclaré, janvier ouvert → un achat du 20 janvier va en janvier, un achat du 10 février n'a pas de période
  - `it("never assigns a purchase to a 3514 deposit")`
  - `it("ignores a purchase that brings no VAT")` : sans TVA, sans fichier
  - `it("sums the VAT of a period")` : écran 20 000 (`MATERIEL`), autoliquidée 10 800 → `{ selfAssessedBaseCents: 10800, selfAssessedCents: 2160, recoverableCents: 22160, equipmentCents: 20000, lateCents: 0 }`
- `declarations.test.ts` : `it("adds the self-assessed VAT and deducts purchases and other VAT")` : collectée 240 000, autoliquidée 2 160, achats 2 160, autre 5 000 → à reverser 235 000 ; crédit signé ; `it("detects a drift of the purchases")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/comptabilite/purchase-periods.test.ts src/lib/comptabilite/declarations.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** `assignPurchases` écarte les acomptes et les périodes déclarées, puis prend la plus courte qui contient le jour, sinon celle qui commence le plus tôt après (la plus courte à début égal). `purchaseVatOf` compte en rattrapage un achat dont le jour précède `periodStart`. Les appelants de `vatAmounts` passent `NO_PURCHASE_VAT` et `typedPayableCents` une autoliquidée à 0 jusqu'à la Task 6, pour garder le typage vert.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/lib/comptabilite/purchase-periods.test.ts src/lib/comptabilite/declarations.test.ts`
Expected : PASS. Puis `just typecheck`.

---

### Task 5 : saisie et écritures d'un achat

**Files:**
- Create: `src/lib/schemas/purchase.ts`, `src/server/comptabilite/purchases.ts`
- Modify: `src/lib/asset-keys.ts`, `src/server/comptabilite/storage.ts`, `src/server/queries/assets.ts`
- Test: `src/lib/schemas/purchase.test.ts`, `src/server/comptabilite/purchases.integration.test.ts`, `src/lib/asset-keys.test.ts`

**Interfaces:**
- Consumes (Task 2) : `Purchase`, `seedPurchase`, `lockRow`
- Produces :
  - `purchaseCreateSchema`, `purchaseUpdateSchema` (`.partial()`), types `PurchaseCreateInput`, `PurchaseUpdateInput` : `label`, `supplier` requis ; `invoiceNumber` texte vidé en `null` ; `category`, `vatKind` ; `htCents` requis positif ; `vatCents` par `optionalEuroCentsField(message, 0)` ; `professionalShare` entier 1 à 100 ; `issuedOn` requis ; `paidOn`, `notes`. Contrôles croisés exportés en messages : `VAT_REQUIRED_MESSAGE` « Recopiez la TVA de la facture », `VAT_TOO_HIGH_MESSAGE` « La TVA dépasse 20 % du HT : vérifiez les deux montants »
  - `PURCHASE_FOLDER`, `purchaseFileKey(token: string, extension: MissionDocumentExtension): string`, libellé « Achats » du domaine Comptabilité dans `FOLDER_CAPTIONS`
  - `withStoredPurchaseFile`, `discardPurchaseFile` (événement `purchase:orphan_file`)
  - `type PurchaseWriteError = { code: "not_found" } | { code: "invoice_taken" } | { code: "vat_required" } | { code: "vat_not_allowed" } | { code: "vat_too_high" } | { code: "paid_in_future" } | StaleError`
  - `createPurchase(input: PurchaseCreateInput, file: File | null, now: Date): Promise<DomainResult<{ id: PurchaseId }, PurchaseWriteError | MissionFileError>>`
  - `updatePurchase(id: PurchaseId, patch: PurchaseUpdateInput, file: File | null, now: Date, expectedVersion?: string): Promise<DomainResult<{ id: PurchaseId; file: StoredFileChange | null }, PurchaseWriteError | MissionFileError>>`
  - `deletePurchase(id: PurchaseId): Promise<DomainResult<{ removedFile: string | null }, { code: "not_found" }>>`

- [ ] **Step 1 : écrire les tests**
- `purchase.test.ts` : `"1000,50"` → `100050` ; part `0`, `101`, `"12,5"` refusées ; TVA facturée sans montant → erreur sur `vatCents` ; TVA de 200,00 pour 1 000,00 acceptée, 200,03 acceptée, 240,00 refusée
- `purchases.integration.test.ts` :
  - `it("creates a purchase with its file")` : clé sous `freelance/comptabilite/achats/`
  - `it.each("refuses an invoice already recorded for %s")` : « Acme Store » / `AS-1` puis la même, « ACME STORE », « acme store » avec un espace au bord → `invoice_taken`, aucun objet laissé dans R2 ; modifier l'achat lui-même sans changer son numéro reste permis
  - `it("clears the VAT amount when the kind leaves FACTUREE")` : patch `{ vatKind: "AUTOLIQUIDEE" }` → `vatCents` nul ; patch `{ vatKind: "AUTOLIQUIDEE", vatCents: 100 }` → `vat_not_allowed`
  - `it("checks the merged amounts of a patch")` : patch `{ htCents: 10000 }` sur une TVA de 20 000 → `vat_too_high`
  - `it("refuses a stale form")` → `stale` ; `it("refuses a future payment")`
  - `it("refuses a form opened before the declaration")` : version prise, janvier déclaré, enregistrement → `stale`
  - `it("replaces the file of an attached purchase without a drift")`
  - `it("replaces the file, then deletes the old one")` ; `it("deletes a purchase with its file")`
- `asset-keys.test.ts` : la clé d'un achat est gardée (`isGuardedAssetKey`) et rangée sous « Achats »

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/schemas/purchase.test.ts src/server/comptabilite/purchases.integration.test.ts src/lib/asset-keys.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** sur le modèle de `invoices.ts` : valeurs fusionnées contrôlées avant les `CHECK`, `lockRow(tx, "Purchase", id)` en premier ordre, ancien fichier retiré après le commit. `invoice_taken` : recherche dans la transaction sur les valeurs sans espaces au bord, casse ignorée (`mode: "insensitive"`), l'achat modifié exclu ; `P2002` donne le même refus. `vat_too_high` quand `vatCents > Math.round(htCents * 0.2) + 100`. Dans `loadAssetReferences`, la facture d'un achat se nomme `Achat <objet> · <fournisseur>` : oubliée, elle passerait pour un fichier inutilisé, supprimable.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/lib/schemas/purchase.test.ts src/server/comptabilite/purchases.integration.test.ts src/lib/asset-keys.test.ts src/server/queries/assets`
Expected : PASS. Puis `just typecheck`.

---

### Task 6 : achats dans les déclarations et lectures

**Files:**
- Modify: `src/server/comptabilite/declaration-amounts.ts`, `src/server/comptabilite/declarations.ts`, `src/server/queries/comptabilite.ts`, `src/lib/comptabilite/declaration-views.ts`, `src/lib/admin/routes.ts`, `src/testing/comptabilite.ts`
- Test: `src/server/comptabilite/declarations.integration.test.ts`, `src/server/queries/comptabilite.integration.test.ts`, `src/lib/comptabilite/declaration-views.test.ts`

**Interfaces:**
- Consumes (Tasks 3 et 4) : `assignPurchases`, `purchaseVatOf`, `purchaseStatus`, `vatAmounts`
- Produces :
  - `readVatPurchases(client?: Prisma.TransactionClient): Promise<VatPurchase[]>`
  - `typedPayableCents(otherDeductible: string, period: Pick<AdminVatPeriod, "collectedCents" | "selfAssessedCents" | "purchaseVatCents" | "depositsImputedCents">): number`
  - `AdminVatPeriod` : `purchases: readonly { id: PurchaseId; label: string }[]`, `selfAssessedCents`, `selfAssessedBaseCents`, `purchaseVatCents`, `equipmentCents`, `lateCents`, `otherDeductibleCents: number | null`, `deductibleCents: number | null` (total ; nul sans achat ni saisie), `drift` avec `currentSelfAssessedCents` et `currentPurchaseVatCents`
  - `interface AdminPurchase { id; version; label; supplier; invoiceNumber: string | null; category; vatKind; htCents; vatCents: number; ttcCents; professionalShare; recoverableCents; awaitedCents; status: PurchaseStatus; attached: boolean; issuedOn; paidOn; notes; file: StoredFile | null; vatPeriod: { id: PeriodKey; label: string } | null }`
  - `findPurchasesForAdmin(now: Date): Promise<AdminPurchase[]>`, émission décroissante puis id ; `recoverableCents` et `awaitedCents` à 0 pour un achat non rattaché qui n'est pas `isPurchaseLiable`
  - `ADMIN_PURCHASES_PATH = "/admin/achats"`, `purchaseDetailHref(id: PurchaseId)`, `vatPeriodDetailHref(id: PeriodKey)`

- [ ] **Step 1 : écrire les tests**
- `declarations.integration.test.ts` :
  - `it("freezes and attaches the purchases at the first declaration")` : janvier, écran 20 000 → `declaredPurchaseVatCents: 20000`, `vatDeclarationId` posé
  - `it("detaches the purchases when the declaration date is cleared")` et `it("detaches them when the record is deleted")` : achat gardé, copie nulle
  - `it("attaches them again when the period is declared once more")` : un achat passé en rattrapage revient sur janvier
  - `it("keeps the declared amount due when an attached purchase changes")` : TVA de l'écran à 180,00 € → à reverser toujours 2 140,00 €
  - `it("leaves a purchase entered later unattached")` : fiche modifiée une seconde fois, déjà déclarée → l'achat payé en janvier reste libre
  - `it("refuses another deductible VAT on a deposit")` → `deductible_not_allowed`
- `comptabilite.integration.test.ts` : scénarios 1 à 6 du spec avec leurs montants, lus au 2027-03-15 ; `it("reads a declaration older than the purchases unchanged")` : fiche déclarée, colonnes des achats nulles, `otherDeductibleCents: 20000` → déductible 20 000, `drift` nul ; `it("lists the purchases with their status and period")` ; `it("recovers nothing before the liability")` : achat émis le 2026-12-31 → `NON_RECUPERABLE`, récupérable 0
- `declaration-views.test.ts` : `it("previews the amount due while typing the other deductible VAT")` : collectée 240 000, autoliquidée et achats 2 160 ; « 50 » → 235 000 ; saisie vide → 240 000

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/comptabilite/declarations.integration.test.ts src/server/queries/comptabilite.integration.test.ts src/lib/comptabilite/declaration-views.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** Dans `saveVatDeclaration`, sous le verrou de période : `SELECT id FROM "freelance"."Purchase" WHERE "vatDeclarationId" IS NULL FOR UPDATE` avant de lire les achats, pour qu'une modification en cours ne fige pas un montant périmé ; achats de la période calculés avec les fiches lues, montants figés avec les autres, `upsert`, puis `updateMany` (`id` dans la liste, `vatDeclarationId` nul) à la première déclaration, ou détachement de tous les achats de la fiche au retrait de `declaredOn`. L'effacement s'en remet à `onDelete: SetNull`. À la lecture d'une fiche déclarée, l'à reverser part des trois montants figés, une colonne nulle valant le montant courant. À la lecture, matériel et rattrapage viennent des achats actuels : les rendre à 0 quand `drift` porte sur les achats, un détail qui ne somme plus au montant figé tromperait.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/comptabilite src/server/queries/comptabilite.integration.test.ts src/lib/comptabilite/declaration-views.test.ts`
Expected : PASS. Puis `just typecheck` : écrans et vues MCP lisent `otherDeductibleCents` jusqu'aux Tasks 9 et 10, qui passent au total.

---

### Task 7 : Server Actions des achats

**Files:**
- Create: `src/server/actions/purchases.ts`, `src/server/actions/purchases.types.ts`
- Test: `src/server/actions/purchases.test.ts`

**Interfaces:**
- Consumes (Task 5) : `createPurchase`, `updatePurchase`, `deletePurchase` et leurs erreurs
- Produces : `createPurchaseAction(prev: PurchaseFormState, formData: FormData): Promise<PurchaseFormState>`, `updatePurchaseAction` (même forme, `id` et version dans le `FormData`), `deletePurchaseAction(id: string): Promise<DeleteState>` ; `PurchaseFormState`, `initialPurchaseFormState`, `PurchaseFormMessage = "purchase_not_found" | RecordStaleMessage | "unknown_error"`

- [ ] **Step 1 : écrire les tests**
- `it("requires a session before reading anything")` sur les trois actions
- `it.each("puts %s on its field")` : `invoice_taken` → `invoiceNumber` « Cette facture est déjà enregistrée pour ce fournisseur » ; `vat_required` et `vat_too_high` → `vatCents` avec leurs messages ; `paid_in_future` → `paidOn` avec le message des factures
- `it("refuses a file type without calling R2")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/actions/purchases.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** sur `saveEntity`, `deleteEntity`, `withFormVersion`, `revalidateAdminPages`, à l'image de `src/server/actions/invoices.ts`.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/actions/purchases.test.ts`
Expected : PASS.

---

### Task 8 : écran Achats

**Files:**
- Create: `src/lib/comptabilite/purchase-views.ts`, `src/app/admin/(protected)/achats/page.tsx`, `src/app/admin/(protected)/achats/loading.tsx`, `src/components/features/admin/comptabilite/LinkedVatPeriod.tsx` et le dossier `src/components/features/admin/comptabilite/achats/` du spec
- Modify: `src/config/admin-nav-items.ts`, `src/lib/icons.tsx` (`PurchaseIcon = ShoppingCart`)
- Test: `src/lib/comptabilite/purchase-views.test.ts`, `src/config/admin-nav-items.test.ts`

**Interfaces:**
- Consumes (Task 6) : `AdminPurchase`, `findPurchasesForAdmin`, `purchaseDetailHref`, `vatPeriodDetailHref`
- Produces : `purchaseYear(p): number`, `purchaseTotals(purchases): { htCents; vatCents; ttcCents; recoverableCents }`, `purchaseGroupMeta(purchases): string` (« 4 achats · 1 331,64 € HT · 227,60 € récupérables »), `purchaseIndicators(purchases, year): { htCents; recoveredCents; toRecoverCents }`, `missingInvoicesAlert(purchases): { title: string; description: string } | null` ; `PurchasesTable`, `buildPurchaseDetail(purchase, onEdit): DetailContent`

- [ ] **Step 1 : écrire les tests**
- `it("sums the indicators of the year")` : HT et TVA récupérée sur l'année d'émission, TVA à récupérer toutes années
- `it.each` de l'alerte : aucun achat « Sans facture » → `null` ; un → « 1 facture manquante », « Ajoutez-la pour récupérer 15,00 € de TVA : Webcam. » ; deux → « 2 factures manquantes », « Ajoutez-les pour récupérer 33,80 € de TVA : Webcam, Clavier. » ; rien à récupérer (autoliquidée exclue) → « Ajoutez-la pour déclarer sa TVA : Hôtel de Berlin. »
- `it("words the meta of a year")`
- `admin-nav-items.test.ts` : « Achats » entre Facturation et Déclarations, actif sur `/admin/achats`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/comptabilite/purchase-views.test.ts src/config/admin-nav-items.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** d'après l'écran `isAchats` et la modale `dlgAchatForm` de la maquette, au découpage de Facturation :
- Page : `getCurrentUser()` puis `AdminListPage` (titre « Achats », sous-titre « Les factures reçues pour l'activité et leur TVA à récupérer. »), repli avec le squelette des indicateurs comme `InvoicesViewPage`
- Colonnes, dans l'ordre, avec leur largeur : Achat 216 (`TitleCell` : objet, fournisseur ; recherche sur objet, fournisseur et numéro), Statut 144, Catégorie 112, Année 88*, Déclaration liée 120, Total HT 104, TVA 96, TTC 104, Part professionnelle 112*, Récupérable 120, Émission 104, Paiement 104*, N° de facture 112*, Notes 160*, Facture 72* (* masquée par défaut). Largeurs à remesurer sur les données du seed (`.claude/rules/shadcn-ui/admin.md`). TVA autoliquidée en atténué, infobulle « Autoliquidée : à déclarer et à récupérer »
- Facettes : année, catégorie, statut, fournisseur ; `sections` par année d'émission, `footer` HT, TTC, récupérable
- Vue détail : titre = objet, sous-titre = numéro · fournisseur, badge = statut ; champs Catégorie, Déclaration liée, Part professionnelle, Total HT, TVA (« 21,60 € (autoliquidée) »), TTC, TVA récupérable, Émission, Paiement ; Notes ; `linkActions` « Facture »
- Formulaire : Objet en pleine largeur (la maquette lui oppose la ligne du budget, livrée plus tard) ; Fournisseur, N° de facture ; Catégorie, Part professionnelle (%) ; TVA en `RadioField` pleine largeur avec son aide ; Total HT, Montant de TVA (grisé et vide en « Sans TVA », comme la maquette, calculé et non modifiable en « Autoliquidée » avec l'aide « Calculé à 20 % », aide « TTC : … » sinon) ; Émission, Paiement (aide « TVA déclarée : <période> » quand elle est connue) ; Notes ; `FileDropZone`. Aide de la part : « TVA récupérable : 84,00 € », absente quand rien ne se récupère. Aide sous « Catégorie » : `PURCHASE_CATEGORY_HELP` de la catégorie choisie, à la place du « Cette TVA ne se récupère pas » de la maquette. Soumission par `useFormActionSubmit`
- Suppression : `ConfirmDeleteDialog`, « Sa facture est supprimée avec lui et sa TVA sort de la déclaration. » ; pour un achat rattaché (`attached`), « Sa facture est supprimée avec lui. La déclaration déjà faite garde ses montants et signale l'écart. »

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/lib/comptabilite/purchase-views.test.ts src/config/admin-nav-items.test.ts src/lib/admin`
Expected : PASS. Puis `just typecheck`. Rendu contrôlé dans l'app à 1440 et 390 px, clair et sombre, contre la maquette.

---

### Task 9 : écran Déclarations de TVA

**Files:**
- Create: `src/components/features/admin/comptabilite/LinkedPurchases.tsx`
- Modify: `vat-columns.tsx`, `declaration-detail.tsx`, `declaration-table-widths.ts`, `VatDeclarationFormDialog.tsx`, `VatDeclarationsTable.tsx`, `ClearDeclarationDialog.tsx` de `src/components/features/admin/comptabilite/declarations/`, `src/lib/comptabilite/declaration-views.ts`
- Test: `src/lib/comptabilite/declaration-views.test.ts`

**Interfaces:**
- Consumes (Task 6) : champs d'`AdminVatPeriod`, `purchaseDetailHref`
- Produces : `LinkedPurchases({ purchases, max })` ; `deductibleParts(period: Pick<AdminVatPeriod, "deductibleCents" | "equipmentCents" | "lateCents">): string | null` : « 215 € », « 215 € (dont 165 € de matériel) », « 230 € (dont 165 € de matériel, 15 € de rattrapage) »

- [ ] **Step 1 : écrire les tests** : `it.each` de `deductibleParts`, montants à l'euro ; `vatTotals` sur le déductible composé

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/comptabilite/declaration-views.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** : vue détail dans l'ordre du spec, « Autoliquidée » en « 22 € (base 108 €) » et vide à 0 ; colonnes « Achats liés » (160) et « Autoliquidée » (104) masquées par défaut ; `DriftAmount` sur l'autoliquidée et le déductible ; champ « Autre TVA déductible », aide « En plus des achats (214,80 €) : crédit de départ, régularisation. À reverser : 5 745 € » ; effacement : « Autre TVA déductible, dates, notes et justificatif sont effacés. Les achats liés repassent « à récupérer ». »

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/lib/comptabilite/declaration-views.test.ts`
Expected : PASS. Puis `just typecheck` et contrôle du rendu.

---

### Task 10 : outils MCP et contexte de l'assistant

**Files:**
- Create: `src/server/mcp/comptabilite/entities/purchase.ts`
- Modify: `registry.ts`, `views.ts`, `uploads.ts`, `delete-refusals.ts`, `declaration-tools.ts`, `entities/vat-declaration.ts`, `tools-list.snapshot.json` de `src/server/mcp/comptabilite/`, `src/server/mcp/server.ts`, `src/lib/comptabilite/record-links.ts`, `src/lib/assistant/page-context.ts`
- Test: `tools.integration.test.ts`, `declarations.integration.test.ts`, `uploads.integration.test.ts` du même dossier, `src/lib/comptabilite/record-links.test.ts`

**Interfaces:**
- Consumes (Tasks 5 et 6) : écritures du domaine, `findPurchasesForAdmin`
- Produces : `purchaseEntity` ; champs `label`, `supplier`, `invoiceNumber`, `category`, `vatKind`, `ht`, `vat` (euros), `professionalShare`, `issuedOn`, `paidOn`, `notes` ; filtres `status`, `category`, `year` (année d'émission) ; emplacement `receipt` pour le dépôt ; `purchaseView`, `purchaseSummaryView` ; `vatPeriodView` avec `selfAssessed`, `selfAssessedBase`, `purchaseVat`, `equipmentVat`, `lateVat`, `otherDeductible`, `deductible`, `purchases` 

- [ ] **Step 1 : écrire les tests**
- cycle complet d'un achat ; `vat` exigée avec `FACTUREE`, refusée ailleurs, message qui dit quoi corriger ; facture déjà enregistrée → `invoice_taken` nomme `comptabilite_search`
- `comptabilite_delete` sur un achat rattaché refusé, « Non récupérable » compris, `paidOn: null` sur le même refusé ; accepté sur un achat libre
- dépôt d'un PDF puis d'une image sur `receipt` ; `pdf` refusé avec le bon emplacement
- `comptabilite_fetch` d'une période rend l'autoliquidée, le déductible composé et les achats liés
- `record-links.test.ts` : un achat ouvre `/admin/achats?detail=<uuid>`, une clé de période en guise d'identifiant ne donne aucun lien

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/mcp/comptabilite src/lib/comptabilite/record-links.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** sur le modèle d'`entities/invoice.ts`. La description de création dit de lire la TVA sur le document, d'utiliser `AUTOLIQUIDEE` pour un fournisseur étranger qui facture sans TVA, et `SANS_TVA` avec le montant payé quand une TVA étrangère a été facturée. Celle du champ `category` nomme les catégories dont la TVA ne se récupère pas et le carburant à 80 %. Mettre à jour les textes qui ignorent les achats : descriptions de `entities/vat-declaration.ts`, `declaration-tools.ts`, `DOCS` et messages de cible de `uploads.ts`. Instantané régénéré puis relu ligne à ligne.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/mcp/comptabilite src/lib/comptabilite/record-links.test.ts src/lib/assistant src/lib/schemas/assistant`
Expected : PASS. Puis `just typecheck`.

---

### Task 11 : seed, recette de vérification et docs

**Files:**
- Modify: `prisma/seed.ts`, `.claude/skills/verify/scripts/run_all.mjs`, `.claude/skills/verify/scripts/declarations.mjs`, `.claude/skills/verify/SKILL.md`, `docs/DESIGN.md`, `docs/ARCHITECTURE.md`, `docs/PRODUCTION.md`, `docs/registre-traitements.md` (hors dépôt)
- Create: `.claude/skills/verify/scripts/achats.mjs`

- [ ] **Step 1 : seed** : six achats fictifs (ids à partir de `id(2601)`), un par statut au moins. L'écran rattaché à la fiche `id(2501)` : `FACTUREE`, 1 000,00 € HT, 200,00 € de TVA, part 100, émis et payé le 2026-02-10, avec une clé de fichier. Cette fiche prend `declaredPurchaseVatCents: 20000`, `declaredSelfAssessedCents: 0` et perd son `otherDeductibleCents` : son à reverser ne change pas et aucun `drift` n'apparaît. Le seed n'écrit rien dans R2 : une clé y pointe un objet absent, ce que son commentaire dit.

- [ ] **Step 2 : scénario `achats`** : créer un achat avec sa facture sous le préfixe du passage, le voir dans la CA3 de sa période par le badge, revenir à l'achat, déclarer la période, le retrouver « Récupérée », effacer la déclaration, supprimer l'achat et son fichier, tout nettoyer même après un échec. Ligne `achats` dans `Flux par zone` et dans les effets sur la base et le bucket.

Run : `just verify achats` puis `just verify declarations`
Expected : les deux scénarios passent, aucune ligne ni objet restant.

- [ ] **Step 3 : docs** : ligne du dossier `freelance/comptabilite/achats/` dans `docs/ARCHITECTURE.md`, modèle `Purchase` dans la liste des domaines ; formats et plafond du fichier d'un achat dans `docs/PRODUCTION.md` ; statuts d'un achat à côté des statuts comptables de `docs/DESIGN.md` § Icônes ; Traitement 7 du registre (dossier principal seulement). La fiche `docs/knowledges/fiscalite-micro-entreprise.md` est déjà écrite : ne pas la réécrire. Skills `architecture-doc`, `production-doc`, `design-doc`, `verify-creator` chargés avant d'écrire.

---

### Task 12 : playbook du freelance-toolkit (PR croisée)

**Files:** dépôt freelance-toolkit, `.claude/skills/comptabilite-doc/SKILL.md`, `.claude/skills/comptabilite-doc/examples/EXAMPLE_ACHAT.md`

- [ ] **Step 1 : écrire** par `Skill[skill-creator]`, sans recopier ce que disent les outils :
- § Entités : ligne « Achat », libellé = son objet
- § Procédures, « Enregistrer un achat depuis la facture du fournisseur » : lire le document joint (objet, fournisseur, numéro, dates, HT, TVA) ; `comptabilite_search` sur le numéro ; choisir la catégorie d'après sa règle de TVA (transport de personnes, hôtel, voiture particulière et cadeau : rien ne se récupère ; carburant : 80 %) ; demander la part professionnelle d'un usage mixte et le jour de paiement s'ils manquent ; signaler une TVA étrangère ou facturée par le guichet européen, qui ne se récupère pas, et proposer de demander une facture corrigée ; une seule proposition (création et dépôt) ; contrôler
- § Procédures, « Déclarer une CA3 ou une CA12 », étape 3 : ne plus demander la TVA déductible ; montrer les achats de la période, ceux « Sans facture » et demander ceux qui manquent ; « Autre TVA déductible » seulement pour un crédit de départ ou une régularisation donnée par le propriétaire. Période déclarée avant les achats, avec une TVA saisie : retirer la date, vider ce champ, enregistrer les achats, redéclarer, sinon la même TVA compte deux fois
- § Suppressions : un achat rattaché à une déclaration ne se supprime que dans l'admin
- `description` du skill complétée des achats ; exemple d'une proposition d'achat, données fictives

- [ ] **Step 2 : préparer la PR**, fusionnée après la mise en production de l'app : avant, l'outil ne connaît ni l'entité `purchase` ni `otherDeductible`.
