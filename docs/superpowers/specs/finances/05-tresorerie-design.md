---
feature: "Feature 7 : Finances"
subproject: "tresorerie"
goal: "Donner l'état courant de la trésorerie : soldes des comptes, part à isoler pour l'impôt, l'URSSAF et la TVA, disponible, durée d'avance, encours client et seuils d'alerte."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["02-budget-design.md", "03-dettes-design.md", "04-placements-design.md"]
date: "2026-12-24"
---

# Trésorerie : soldes, part à isoler et disponible

## Scope

Couvre l'écran Trésorerie : comptes bancaires et leur solde relevé (liste, vue détail, formulaire, suppression), épargne de sécurité lue dans Investissement, part à isoler lue dans Comptabilité, disponible, durée d'avance, encours client et quatre seuils d'alerte. Exclut l'historique des soldes, tout rapprochement bancaire ou import de relevé, le réglage des seuils depuis l'écran, les outils MCP (`07-outils-mcp-finances`) et la reprise des données Notion (`08-reprise-gel-notion-finances`).

### État livré

À la fin de ce sub-project, on peut : enregistrer ses comptes, relever un nouveau solde et voir aussitôt bouger le solde total, le disponible et la durée d'avance, lire ce qui est dû à l'État ligne par ligne, puis voir une alerte apparaître quand le compte de provision ne couvre plus la part à isoler.

## Dependencies

- `02-budget-design.md` (statut: approved) : schema `finances`, dépenses, type d'entreprise « Établissement financier ».
- `03-dettes-design.md` (statut: approved) : `budgetVitalCents`, minimum vital avec les mensualités.
- `04-placements-design.md` (statut: approved) : placements d'épargne et leurs relevés.

Hors de cette feature : la comptabilité (Feature 6) fournit factures, taux datés, périodes URSSAF et de TVA, et par `domaine-freelance-comptabilite/07-achats-pro` la TVA récupérable des achats ; les missions (Feature 5) leurs phases et leurs pièces signées.

## Références de design

- **Maquette** : `isTresorerie`, `dlgFinForm` (`compte-form`), `dlgFinDetail` (compte), confirmation `delete-compte`, entrée « Trésorerie » du menu Finances. Validés par le propriétaire le 2026-12-24
- **Design system** : `AdminPageShell`, `FactCard`, `Alert`, `Card`, `DataTable`, `TitleCell`, `CompanyLogoTile`, `Badge`, `BadgeList`, `DetailDialog`, `Dialog`, `ConfirmDeleteDialog`, `Select`, `Combobox`, `DateField`, `PatternsAdmin`, `PatternsAdminModals`, `PatternsAdminFields`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`
- **Écarts à la maquette** : l'URSSAF et la TVA à isoler comptent aussi la période en cours, que la maquette ignore ; la TVA additionne toutes les périodes non prélevées, pas la seule dernière ; une durée d'avance sans minimum vital s'affiche vide ; l'aide du type « Provision » et l'action de son alerte nomment aussi la TVA ; la carte « À isoler » signale un taux manquant ou un régime de TVA incomplet ; à la modification, « Relevé le » suit le solde saisi

## Files touched

- **À modifier** : `prisma/schema.prisma` (enum `BankAccountKind`, modèle `BankAccount`, `Company.bankAccounts`)
- **À créer** : `prisma/migrations/<horodatage>_bank_accounts/migration.sql`
- **À modifier** : `src/lib/ids.ts` (`bankAccountIdSchema`), `src/server/record-version.ts` (`LOCKABLE_TABLES`), `src/testing/test-tables.ts`, `src/testing/prisma.ts` (`seedBankAccount`), `src/testing/finances.ts`
- **À créer** : `src/lib/finances/bank-accounts.ts` (libellés, glyphes), `src/lib/finances/treasury.ts` (part à isoler, disponible, durée d'avance, encours, seuils), `src/lib/finances/treasury-views.ts` (lignes de la table, groupes, indicateurs, textes des cartes et des alertes)
- **À créer** : `src/lib/schemas/bank-account.ts`
- **À modifier** : `src/lib/comptabilite/declarations.ts` (`vatPeriodAt` exporté), `src/server/queries/comptabilite.ts` (périodes URSSAF et de TVA calculables depuis des données déjà lues), `src/server/queries/missions.ts` (`findSignedPhasePeriodsForAdmin`)
- **À créer** : `src/server/finances/bank-accounts.ts` (écritures), `src/server/queries/treasury.ts` (lecture réunie)
- **À modifier** : `src/server/queries/finances.ts` (`readBudgetSources`, extrait de `findBudgetForAdmin`)
- **À créer** : `src/server/actions/bank-accounts.ts`, `src/server/actions/bank-accounts.types.ts`
- **À modifier**, pour le refus de suppression d'une entreprise liée à un compte : `src/server/queries/companies.ts`, `src/server/crm/companies.ts`, `src/lib/crm/companies.ts`, `src/server/actions/companies.ts`, `src/server/actions/companies.types.ts`, `src/components/features/admin/companies/DeleteCompanyDialog.tsx`, `src/server/mcp/crm/delete-refusals.ts`, `src/server/mcp/crm/entities/company.ts`, `src/server/mcp/crm/tools-list.snapshot.json`
- **À modifier** : `src/lib/admin/routes.ts` (`ADMIN_TREASURY_PATH`, `bankAccountDetailHref`), `src/config/admin-nav-items.ts` (lien de l'entrée Trésorerie)
- **À créer** : `src/app/admin/(protected)/tresorerie/page.tsx`, `loading.tsx`
- **À créer** : `src/components/features/admin/finances/tresorerie/` (`TreasuryPage.tsx`, `BankAccountsTable.tsx`, `bank-account-columns.tsx`, `bank-account-table-widths.ts`, `bank-account-detail.tsx`, `TreasuryIndicators.tsx`, `TreasuryAlerts.tsx`, `SetAsideCard.tsx`, `ReceivablesCard.tsx`, `ThresholdsCard.tsx`, `BankAccountFormDialog.tsx`, `BankAccountFields.tsx`, `DeleteBankAccountDialog.tsx`, `NewBankAccountHeaderButton.tsx`)
- **À modifier** : `prisma/seed.ts` (comptes fictifs)
- **À créer** : `.claude/skills/verify/scripts/tresorerie.mjs` ; **à modifier** : `run_all.mjs` du même dossier, `.claude/skills/verify/SKILL.md`
- **À modifier** : `docs/registre-traitements.md` (hors dépôt)
- **À créer ou à modifier** : les fichiers de test listés en § Tests à écrire

## Architecture approach

- **Modèle `BankAccount`** (schema `finances`, `.claude/rules/prisma/data-modeling.md`) : `name`, `companyId` (`Company`, `onDelete: Restrict`), `kind`, `balanceCents` (signé : un découvert est négatif), `balanceOn` (`@db.Date`), `notes`. `BankAccountKind` : `PRO`, `PERSO`, `PROVISION`. Le nom `Account` est pris par Better Auth. Ni numéro de compte ni identifiant ne se stocke.
- **État courant seulement** : relever un solde remplace le précédent et sa date. Aucune table d'historique.
- **Solde total** = soldes des comptes + valeur de l'épargne de sécurité. L'épargne ne se ressaisit pas : une ligne par placement de catégorie `EPARGNE`, non clôturé, ayant un relevé (sa dernière valeur, sa date), qui ramène à Investissement.
- **Part à isoler** (`src/lib/finances/treasury.ts`, fonctions pures sur les données de Comptabilité, jour de lecture en argument). Chaque ligne suit la règle de sa déclaration, pour valoir le même montant avant et après la fin de la période :
  - impôt sur le revenu : somme des `amounts.deductions.taxProvisionCents` des factures encaissées dans l'année du jour (taux daté à la date de paiement, `taxProvisionRateBp`)
  - URSSAF : cotisations (`contributions.euros`) des périodes dont le statut n'est pas `PRELEVEE`, plus celles du mois du jour par `urssafPeriodAmounts`, donc au taux du 1er du mois et arrondies à l'euro sur la somme du mois
  - TVA : net à reverser (`payableCents`) des périodes dont le statut n'est pas `PRELEVEE`, plus celui de la période en cours (`vatPeriodAt`, `vatPeriodAmounts`, achats rattachés par `assignVatPurchases`). Une période dont le net est négatif ou nul compte pour 0 : un crédit ne réduit pas ce qui est dû ailleurs
  - une période déjà stockée n'est jamais comptée deux fois (`isSameVatPeriod`, mois d'une fiche URSSAF)
- **Données manquantes**, signalées dans la carte et sur l'indicateur (« partiel ») : facture encaissée sans taux de provision à sa date ; mois dont les cotisations sont `rate_missing` ; régime réel sans fréquence, dont aucune période ne se déduit.
- **Disponible** = solde total − part à isoler. **Provision** = soldes des comptes de type `PROVISION`.
- **Durée d'avance** = disponible ÷ minimum vital mensuel (`budgetVitalCents`), arrondie au dixième le plus proche ; vide quand le minimum vital est nul, 0 quand le disponible est négatif. Son seuil se juge sur la valeur non arrondie.
- **Encours client** : factures émises non encaissées (nombre, total de `ttcCents ?? htCents`, badges liés, un puis « +N »), retard le plus ancien en jours depuis l'échéance, dernier encaissement.
- **Seuils d'alerte**, constantes du domaine :
  - au moins 6 mois d'avance
  - provision au moins égale à la part à isoler
  - aucune facture en retard de plus de 30 jours
  - une phase de mission signée (`document.signedAt` renseigné) couvrant le jour situé deux mois après le jour de lecture (`dayInPeriod`)
  - Un seuil franchi pose une `Alert` `warning` au-dessus de la table, avec ce qu'il convient de faire ; un seuil tenu n'affiche rien hors de sa ligne dans la carte.
- **Lecture réunie** (`src/server/queries/treasury.ts`, `.claude/rules/nextjs/data-fetching.md`) : chaque source se lit une fois, en parallèle. Factures, taux, régime de TVA, achats et fiches de déclaration se lisent une seule fois, les périodes URSSAF et de TVA s'en déduisant par les fonctions que `src/server/queries/comptabilite.ts` expose à cette fin (ses lectures actuelles relisent chacune les factures). dépenses, prêts et placements se lisent par `readBudgetSources`, que `findBudgetForAdmin` partage, sans les achats ; `findSignedPhasePeriodsForAdmin` les périodes des phases signées de toutes les missions.
- **Écritures** (`src/server/finances/bank-accounts.ts`, `DomainResult`, `.claude/rules/prisma/locking.md`) : `createBankAccount`, `updateBankAccount` (`lockRow`, `checkRowVersion`), `deleteBankAccount`, sur le modèle de `src/server/comptabilite/accounting-rates.ts`. Refus du domaine : entreprise introuvable. Une date de relevé future est refusée par le schéma du formulaire.
- **Écran** (`.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`, `.claude/rules/nextjs/auth.md`) : `/admin/tresorerie`, une seule vue, première entrée du groupe Finances.
  - Indicateurs : Solde total (dont compte pro), À isoler, Disponible, Durée d'avance (aide : le minimum vital).
  - Table groupée « Comptes » puis « Épargne de sécurité », première colonne en `TitleCell` au logo de la banque, pied au total ; une ligne d'épargne ouvre son placement, sans modification ni suppression.
  - Carte « À isoler », trois lignes et leur base : impôt (« 2 % des 18 000 € encaissés en 2027 », ou sans taux quand plusieurs ont valu dans l'année), URSSAF (« Mois non prélevés : janvier et février », ou « Février et le mois en cours »), TVA (nombre de périodes, ou « Aucune TVA à reverser »).
  - Carte « Encours client » ; carte « Seuils d'alerte », chaque seuil avec sa mesure (« Phase signée jusqu'en juin 2027 », « Aucune phase signée au 15 mai 2027 »).
  - Formulaire unique à l'ajout et à la modification : Nom, Banque (toutes les entreprises, `CompanyCombobox`), Type (aide « Provision : l'argent mis de côté pour l'impôt, l'URSSAF et la TVA »), Solde, Relevé le, Notes en dernier. À la modification, un solde changé date le relevé du jour, sauf date choisie dans le formulaire ; le solde enregistré remis rend sa date.
- **Entreprise liée** : un compte est une cause de refus de suppression de sa banque, comme une dépense.
- **Tests** : règles pures en unit, écritures et lecture réunie en intégration, données fictives (`.claude/rules/vitest/setup.md`, `.claude/rules/vitest/mocks-assertions.md`).

## Acceptance criteria

Lecture au 2027-03-15, éditeur au réel normal mensuel, assujetti depuis 2026. Taux en vigueur : 25,00 % de cotisations, 2,00 % de provision d'impôt. Encaissé : 10 000,00 € HT à 20 % en janvier (URSSAF prélevée, TVA non prélevée), 8 000,00 € HT à 20 % en février (URSSAF et TVA non prélevées), rien en mars. Comptes : « Compte pro » 21 400,00 €, « Compte courant » 5 600,00 €, « Livret impôts » (Provision) 5 000,00 €. Épargne de sécurité : un livret de 16 000,00 €. Minimum vital : 2 000,00 € par mois. Une phase de mission signée court jusqu'au 2027-06-30.

### Scénario 1 : part à isoler, disponible et durée d'avance
**GIVEN** la situation de départ
**WHEN** l'admin ouvre Trésorerie
**THEN** la part à isoler vaut 5 960,00 € : 360,00 € d'impôt, 2 000,00 € d'URSSAF, 3 600,00 € de TVA
**AND** le solde total vaut 48 000,00 €, le disponible 42 040,00 €, la durée d'avance 21,0 mois

### Scénario 2 : un nouveau solde
**GIVEN** la situation de départ
**WHEN** l'admin passe le solde du compte courant à 4 600,00 € au 2027-03-15
**THEN** le solde total devient 47 000,00 €, le disponible 41 040,00 €, la durée d'avance 20,5 mois
**AND** le compte n'a toujours qu'un solde, à sa nouvelle date

### Scénario 3 : provision insuffisante
**GIVEN** la situation de départ, où la provision de 5 000,00 € ne couvre pas 5 960,00 €
**WHEN** l'admin lit l'écran
**THEN** une alerte annonce 960,00 € à mettre de côté
**AND** passer le « Livret impôts » à 6 000,00 € la fait disparaître, le seuil redevenant tenu dans sa carte

### Scénario 4 : part à isoler du mois en cours
**GIVEN** la situation de départ, plus une facture de 10 000,00 € HT à 20 % encaissée le 2027-03-05
**WHEN** l'admin lit la carte « À isoler »
**THEN** l'impôt passe à 560,00 €, l'URSSAF à 4 500,00 €, la TVA à 5 600,00 €
**AND** lue au 2027-04-10, mars déclaré puis prélevé à l'URSSAF et à la TVA, la carte revient à 2 000,00 € d'URSSAF et 3 600,00 € de TVA, l'impôt restant à 560,00 €

### Scénario 5 : encours et retard
**GIVEN** deux factures émises non encaissées, dont une échue depuis 45 jours
**WHEN** l'admin lit l'écran
**THEN** la carte « Encours client » donne leur nombre, leur total TTC et « 45 jours » de retard
**AND** une alerte demande de relancer le client

### Scénario 6 : épargne suivie ailleurs
**GIVEN** le livret d'épargne tenu dans Investissement
**WHEN** l'admin clique sa ligne du groupe « Épargne de sécurité »
**THEN** son placement s'ouvre dans Investissement
**AND** la ligne n'offre ni modification ni suppression

## Tests à écrire

### Unit
- `src/lib/finances/treasury.test.ts` :
  - impôt à isoler : factures de l'année seulement, facture sans taux écartée et signalée
  - URSSAF : périodes non prélevées, mois en cours ajouté, période prélevée écartée, arrondi à l'euro sur le mois (deux factures de 1 001,00 € à 25,60 % : 513 €), mois `rate_missing` signalé
  - TVA : périodes non prélevées, période en cours avec la TVA récupérable d'un achat, période en crédit comptée 0, période stockée comptée une fois, régime sans fréquence signalé
  - disponible, durée d'avance arrondie au dixième (20,05 → 20,1), vide sans minimum vital, 0 pour un disponible négatif, seuil jugé sur la valeur brute (5,96 mois : franchi)
  - encours : total avec et sans TVA, retard le plus ancien, aucun retard, dernier encaissement
  - chaque seuil tenu puis franchi, dont la phase signée à deux mois et la phase non signée
- `src/lib/finances/treasury-views.test.ts` :
  - groupes et leur méta, ligne d'épargne liée, placement d'épargne sans relevé ou clôturé écarté, pied
  - texte des trois lignes de la carte « À isoler » et de chaque alerte
- `src/lib/schemas/bank-account.test.ts` :
  - solde négatif accepté, date future refusée
- `src/server/actions/bank-accounts.test.ts` :
  - refus sans session avant toute lecture, refus du domaine posé sur son champ
- `src/config/admin-nav-items.test.ts` (ajout) : lien de Trésorerie

### Integration
- `src/server/finances/schema.integration.test.ts` (ajouts) :
  - banque d'un compte non supprimable
- `src/server/finances/bank-accounts.integration.test.ts` :
  - création, solde relevé, `stale`, suppression
- `src/server/queries/treasury.integration.test.ts` :
  - scénarios 1 et 4 de bout en bout depuis des données semées ; chaque source lue une fois
- `src/server/queries/comptabilite.integration.test.ts` (ajouts) :
  - périodes inchangées après l'extraction de leurs fonctions
- `src/server/crm/companies.integration.test.ts`, `src/server/mcp/crm/tools.integration.test.ts` (ajouts) :
  - suppression d'une banque liée à un compte refusée, sans nom de compte côté outil

## Edge cases

- **Impôt de l'année passée** : la provision repart de zéro au 1er janvier, l'app ne suivant pas l'impôt déjà encaissé mais pas encore payé. Limite à connaître en début d'année.
- **Éditeur en franchise de TVA** : aucune période en cours ; les fiches d'un régime antérieur non prélevées comptent encore, sinon « Aucune TVA à reverser ».
- **Régime réel sans fréquence renseignée** : aucune période ne se déduit, la TVA encaissée n'est pas comptée ; la carte le dit et renvoie au régime de Comptabilité.
- **Période de TVA en crédit** : elle compte pour 0 et reste affichée dans Déclarations.
- **Solde ancien** : la date du relevé s'affiche, aucune alerte ne la juge.
- **Compte à découvert** : solde négatif, soustrait du total.
- **Aucune dépense ni prêt saisi** : durée d'avance vide, son seuil tenu faute de mesure.
- **Aucune mission en cours ni à venir** : le seuil de la mission signée est franchi.
- **Compte supprimé** : il sort des totaux, rien d'autre ne le référence.

## Architectural decisions

### Décision : historique des soldes

**Options envisagées :**
- **A. État courant** : un solde et sa date par compte.
- **B. Relevés datés**, comme les placements.

**Choix : A**

**Rationale :**
- L'écran répond à « que puis-je dépenser aujourd'hui » : un solde passé n'y change rien.
- Décidé par le propriétaire le 2026-12-24.

### Décision : épargne de sécurité

**Options envisagées :**
- **A. Lue dans Investissement.**
- **B. Ressaisie comme un compte.**

**Choix : A**

**Rationale :**
- Chaque montant se saisit à un seul endroit ; un livret tenu deux fois divergerait.

### Décision : période en cours dans la part à isoler

**Options envisagées :**
- **A. Comptée** dès l'encaissement, par les calculs de sa déclaration.
- **B. Ignorée** jusqu'à la fin de la période, comme dans la maquette.

**Choix : A**

**Rationale :**
- L'argent d'une facture encaissée le 5 n'est pas disponible le 6 : ses cotisations et sa TVA sont déjà dues.
- Par les mêmes fonctions que la déclaration, le montant ne saute pas à la fin de la période.

### Décision : seuils d'alerte

**Options envisagées :**
- **A. Quatre seuils fixes**, ceux de la maquette.
- **B. Seuils réglables** depuis l'écran.

**Choix : A**

**Rationale :**
- Ce sont les quatre repères de la maquette validée ; un réglage n'a pas d'usage tant qu'ils ne changent pas.
