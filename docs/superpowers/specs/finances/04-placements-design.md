---
feature: "Feature 7 : Finances"
subproject: "placements"
goal: "Suivre chaque placement par ses relevés datés et leur rapport joint, séparer ce qui a été versé du gain, comparer la répartition à sa cible et porter les versements programmés dans le budget."
status: "implemented"
complexity: "XL"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["01-fichiers-prives-chiffres-design.md", "02-budget-design.md", "03-dettes-design.md"]
date: "2026-12-24"
---

# Placements : relevés, gain et répartition

## Scope

Couvre l'écran Investissement en deux vues (Placements, Par année) : placements, relevés datés avec leur rapport déposé, versé et gain calculés, répartition des placements investis contre leur cible, valeur en fin d'année ; puis le groupe et la vue « Versements » du Budget. Exclut les courbes par semaine et par mois de l'ancienne maquette, le journal de chaque versement, les cours de marché, la lecture d'un rapport par l'assistant (`07-outils-mcp-finances`) et la reprise des données Notion (`08-reprise-gel-notion-finances`).

### État livré

À la fin de ce sub-project, on peut : créer un placement avec son versement mensuel, enregistrer un relevé en y glissant le rapport annuel et en corrigeant au besoin le versé proposé, lire le versé et le gain de l'année en pourcentage et en euros, voir sa part s'écarter de sa cible, retrouver le relevé dans la vue Par année, puis le versement mensuel dans le Budget, hors du minimum vital.

## Dependencies

- `01-fichiers-prives-chiffres-design.md` (statut: approved) : le rapport d'un relevé est un fichier privé chiffré.
- `02-budget-design.md` (statut: approved) : schema `finances`, écran Budget, type d'entreprise « Établissement financier ».
- `03-dettes-design.md` (statut: approved) : vue et groupe « Prêts » du Budget, que ce sub-project prolonge ; dépôt de fichiers du domaine (`src/server/finances/storage.ts`).

## Références de design

- **Maquette** : `isInvestissement` (vues `placements` et `annees`), `dlgFinForm` (`placement-form`, `releve-form` avec son champ « Versé depuis le dernier relevé »), `dlgFinDetail` (placement), confirmations `delete-placement` et `delete-releve`, sous-menu d'Investissement ; `isBudget` (groupe « Versements », vue `versements`). Validés par le propriétaire le 2026-12-24
- **Design system** : `AdminPageShell`, `FactCard`, `Card`, `Chart` (aire, anneau), `Table`, `DataTable`, `TitleCell`, `StackedCell`, `CompanyLogoTile`, `Badge`, `Tooltip`, `DetailDialog`, `TitledBlock`, `Dialog`, `ConfirmDeleteDialog`, `Select`, `Combobox`, `DateField`, `FileDropZone`, `PatternsAdmin`, `PatternsAdminModals`, `PatternsAdminFields`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`
- **Écarts à la maquette** : l'année des colonnes « Versé en » et « Gain de » est l'année du jour ; ces colonnes donnent le versé et le gain de l'année, pas ceux du dernier relevé ; la valeur d'une année sans relevé reprend le dernier relevé antérieur au lieu de zéro ; le total d'un groupe d'année ne compte qu'un relevé par placement, le dernier ; l'axe de la carte suit les relevés au lieu d'une liste fixe ; « Inconnu » dit sa raison (premier relevé, aucun relevé avant l'année, versé jamais saisi) ; la colonne Rapport de la vue Par année est affichée d'emblée ; à la modification, un versé jamais saisi laisse son champ vide ; une ligne de répartition nomme le placement sous sa catégorie, deux placements pouvant partager la même

## Files touched

- **À modifier** : `prisma/schema.prisma` (enums `PlacementCategory`, `PlacementStatus` ; modèles `Placement`, `PlacementStatement` ; `Company.placements`)
- **À créer** : `prisma/migrations/<horodatage>_placements/migration.sql` (tables, `CHECK`)
- **À modifier** : `src/lib/ids.ts` (`placementIdSchema`, `placementStatementIdSchema`), `src/server/record-version.ts` (`LOCKABLE_TABLES`), `src/testing/test-tables.ts`, `src/testing/prisma.ts` (`seedPlacement`), `src/testing/finances.ts`
- **À créer** : `src/lib/finances/placements.ts` (libellés, glyphes, versé d'une période, gain, rendement, année d'un placement), `src/lib/finances/placement-views.ts` (lignes des deux vues, groupes, pieds, indicateurs, répartition, valeur en fin d'année), `src/lib/finances/placement-files.ts` (extensions)
- **À modifier** : `src/lib/finances/budget-views.ts` (vue `versements`, lignes de versement, groupe « Versements », aide de « Par mois »)
- **À créer** : `src/lib/schemas/placement.ts` (placement, relevé)
- **À modifier** : `src/lib/asset-keys.ts` (`placementReportKey`, dossier `freelance/finances/placements`, `FOLDER_CAPTIONS`, `RecordFolder`), `src/server/queries/assets.ts`
- **À créer** : `src/server/finances/placements.ts` (écritures du placement et de ses relevés)
- **À modifier** : `src/server/finances/storage.ts` (rapport d'un relevé), `src/server/queries/finances.ts` (placements de l'écran et du Budget)
- **À créer** : `src/server/actions/placements.ts`, `src/server/actions/placements.types.ts`
- **À modifier**, pour le refus de suppression d'une entreprise liée à un placement : les fichiers que `02` et `03` touchent pour la même raison (`src/server/queries/companies.ts`, `src/server/crm/companies.ts`, `src/lib/crm/companies.ts`, `src/server/actions/companies.ts`, `src/server/actions/companies.types.ts`, `src/components/features/admin/companies/DeleteCompanyDialog.tsx`, `src/server/mcp/crm/delete-refusals.ts`, `src/server/mcp/crm/entities/company.ts`, `src/server/mcp/crm/tools-list.snapshot.json`)
- **À modifier** : `src/lib/admin/routes.ts` (`ADMIN_PLACEMENTS_PATH`, `ADMIN_PLACEMENT_VIEW_PATHS`, `placementDetailHref`, vue `versements` de `ADMIN_BUDGET_VIEW_PATHS`), `src/config/admin-nav-items.ts` et son test (Investissement et ses vues, sous-entrée Versements de Budget), `.claude/rules/shadcn-ui/admin.md` (§ Vues d'une liste : exceptions d'Investissement et de la vue Versements)
- **À créer** : `src/app/admin/(protected)/investissement/page.tsx`, `loading.tsx`, `annees/page.tsx`, `annees/loading.tsx` ; `src/app/admin/(protected)/budget/versements/page.tsx`, `loading.tsx`
- **À créer** : `src/components/features/admin/finances/investissement/` (`PlacementsViewPage.tsx`, `PlacementsTable.tsx`, `placement-columns.tsx`, `StatementsTable.tsx`, `statement-columns.tsx`, `placement-table-widths.ts`, `placement-detail.tsx`, `PlacementIndicators.tsx`, `AllocationCard.tsx`, `YearEndValueCard.tsx`, `GainCell.tsx`, `PlacementFormDialog.tsx`, `PlacementFields.tsx`, `StatementFormDialog.tsx`, `StatementsBlock.tsx`, `DeletePlacementDialog.tsx`, `DeleteStatementDialog.tsx`, `PlacementHeaderButtons.tsx`)
- **À modifier** : `src/components/features/admin/finances/budget/` (`BudgetViewPage.tsx`, `BudgetTable.tsx`, `budget-columns.tsx`, `budget-table-widths.ts`, `BudgetIndicators.tsx`)
- **À modifier** : `prisma/seed.ts` (placements et relevés fictifs)
- **À créer** : `.claude/skills/verify/scripts/investissement.mjs` ; **à modifier** : `run_all.mjs` et `budget.mjs` du même dossier, `.claude/skills/verify/SKILL.md`
- **À modifier** : `docs/ARCHITECTURE.md` (dossier du bucket), `docs/PRODUCTION.md` (formats déposés), `docs/registre-traitements.md` (hors dépôt)
- **À créer ou à modifier** : les fichiers de test listés en § Tests à écrire

## Architecture approach

- **Modèles** (schema `finances`, `.claude/rules/prisma/data-modeling.md`, `.claude/rules/prisma/schema-migrations.md`) :
  - `Placement` : `name`, `companyId` (`Company`, `onDelete: Restrict`), `category`, `vehicle` (support : PEA, livret, etc.), `targetShare` (pourcentage entier, exigé d'un placement investi, absent des autres), `monthlyPaymentCents` (0 par défaut), `paymentDay` facultatif (1 à 31), `status`, `notes`
  - `PlacementStatement` : `placementId` (`onDelete: Cascade`), `on`, `valueCents`, `paidInCents` facultatif, rapport facultatif (`fileKey` unique, `fileName`, `size`), `@@unique([placementId, on])`
  - `PlacementCategory` : `ACTIONS`, `OR`, `CRYPTO`, `EPARGNE`, `RETRAITE` ; `PlacementStatus` : `EN_COURS`, `EN_PAUSE`, `CLOTURE`
  - `CHECK` : valeur et versement mensuel positifs ou nuls (le versé d'un relevé peut être négatif), `targetShare` entre 1 et 100, `paymentDay` entre 1 et 31 et présent quand le versement mensuel est positif, les trois champs du rapport présents ou absents ensemble, `size > 0`
  - Aucun identifiant, numéro de compte ni code d'accès ne se stocke
- **Placement investi** : sa catégorie le dit (Actions, Or, Crypto). Il porte toujours une cible, de 1 à 100 %. Épargne et Retraite n'en portent jamais : elles restent hors de la répartition, dans leur groupe. Le schéma, le domaine et un `CHECK` tiennent la règle ; le formulaire désactive le champ pour ces deux catégories.
- **Versé d'un relevé** : ce qui est entré sur le placement depuis le relevé précédent, retraits déduits. Il se saisit sur le relevé (`paidInCents`), seul moyen de séparer le versé du gain : deux valeurs ne disent pas ce qui a été versé entre elles. Une fois enregistré, l'app ne le recalcule jamais. Le premier relevé d'un placement n'en porte pas.
- **Versé proposé** (`suggestedPaidInCents`, `src/lib/finances/placements.ts`, fonction pure) : le formulaire pré-remplit le champ avec le nombre de jours de versement tombés après le relevé précédent et jusqu'à la date du relevé comprise, multiplié par le versement mensuel du placement, jour ramené au dernier du mois ; 0 pour un placement qui n'est pas « En cours ». La proposition suit le placement et la date choisis tant que le champ n'a pas été modifié à la main. L'admin la corrige après un dépôt en plus, un ajustement ou un arrêt des versements.
- **Gain d'un relevé** = valeur − valeur du relevé précédent − versé. **Rendement** = gain ÷ (valeur du relevé précédent + versé). Sans relevé précédent ou sans versé saisi : inconnu, jamais estimé. Base nulle ou négative (retraits au-delà de la valeur précédente) : gain connu, sans rendement.
- **Année d'un placement** : valeur de début = dernier relevé d'avant le 1er janvier ; versé = somme des versés des relevés de l'année ; gain = dernière valeur de l'année − valeur de début − versé ; rendement = gain ÷ (valeur de début + versé). Sans relevé dans l'année : versé et gain vides, le placement n'étant pas compté parmi les inconnus. Avec un relevé dans l'année mais sans valeur de début : inconnu.
- **Valeur en fin d'année** : pour chaque placement, son dernier relevé au 31 décembre ou avant, reporté d'année en année ; un placement clôturé ne compte plus après l'année de son dernier relevé. Axe : de l'année du premier relevé à l'année du jour, les sept dernières au plus.
- **Répartition** : placements investis non clôturés ayant un relevé. Part = valeur ÷ total des investis ; écart = part − cible, en points (« +5 pts », « −10 pts », « 0 pt »). La somme des cibles des placements investis non clôturés se compare à 100 % : un écart n'empêche aucun enregistrement, un `Alert` d'avertissement le dit en haut de la vue Placements (« Répartition cible à 110 % », « La somme des cibles des placements investis doit être égale à 100 %. ») et la ligne Total de la carte le montre.
- **Écritures** (`src/server/finances/placements.ts`, `DomainResult`, `.claude/rules/prisma/locking.md`) : `createPlacement`, `updatePlacement`, `deletePlacement`, `saveStatement`, `deleteStatement`, sous `lockRow` du placement. Toute écriture d'un relevé touche `Placement.updatedAt` : la version du placement couvre ses relevés, ses formulaires l'envoient (`checkRowVersion`). Le placement d'un relevé ne change pas après sa création. Refus : relevé futur, second relevé le même jour (il porte un rapport : on modifie l'existant), dernier relevé d'un placement supprimé, jour de versement manquant, versé saisi ou modifié sur un premier relevé (un versé déjà enregistré, resté sur un relevé devenu premier, se renvoie tel quel).
- **Rapport** (ADR-029, `.claude/rules/nextjs/assets.md`) : extensions de `MISSION_DOCUMENT_EXTENSIONS`, dossier `freelance/finances/placements` du bucket admin, donc gardé par la session et chiffré par le module de `01`. Ordre des effets de `withCheckedStoredFile`. Un nouveau fichier remplace l'ancien, il ne se retire pas seul ; supprimer le relevé ou le placement retire les fichiers.
- **Écran Investissement** (`.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`, `.claude/rules/nextjs/auth.md`) : `/admin/investissement` (Placements) et `/admin/investissement/annees` (Par année). Le sous-menu les donne dans cet ordre, Placements en vue d'arrivée : exception du propriétaire inscrite dans la rule, qui rangerait la vue des relevés en tête. La vue détail d'un placement ne s'ouvre par lien que sur la racine (`placementDetailHref`).
  - Indicateurs, sur les placements non clôturés : Valeur totale (dont investis) ; Gain de l'année (rendement des placements au gain connu, montant en aide, placements au gain inconnu nommés, vide sans base) ; Versements par mois (placements « En cours » seulement, comme le Budget) ; Plus gros écart, avec le nom du placement (« sous la cible », « au-dessus de la cible », « sur la cible » quand l'écart s'arrondit à zéro).
  - Cartes : « Répartition des placements investis » (anneau, premier de l'app, par `components/ui/chart.tsx`, queue regroupée en « Autres » au-delà de cinq placements ; table Catégorie, Valeur, Part, Cible, Écart, une ligne par placement, son nom sous la catégorie, puis une ligne Total) et « Valeur en fin d'année » (aire, deux séries : investis, épargne et retraite).
  - Table Placements : groupes « Investis » puis « Épargne et retraite », pied aux totaux des mêmes placements que les indicateurs (non clôturés, « En cours » pour le versement mensuel). Actions d'en-tête : « Nouveau relevé », « Nouveau placement ».
  - Table Par année : un relevé par ligne, groupes d'année décroissante. Méta d'un groupe : nombre de relevés, valeur (un relevé par placement, le dernier), gain (somme des gains connus de ses relevés, rapportée à la valeur de début de chaque placement plus ses versés de l'année). Pied : Versé et Gain des lignes filtrées. Colonne Rapport ouvrant le fichier, affichée d'emblée. Le clic d'une ligne ouvre en place la vue détail de son placement, `useRowDetail` recevant les placements.
  - Gain : pourcentage à une décimale, signé, montant signé dessous (`StackedCell` aligné à droite). « Inconnu » porte l'infobulle de sa raison : « Premier relevé : le gain se calcule à partir du suivant », « Aucun relevé avant cette année : le gain se calcule à partir de l'année suivante » (placement ouvert dans l'année, plusieurs relevés) ou « Versements non saisis : le gain ne se calcule pas ». Un gain sans rendement n'affiche que son montant.
  - Vue détail : champs courts, Notes, puis le bloc Relevés (`ItemRow` : valeur, versé, gain, rapport, date). Un relevé s'ajoute et se modifie par sa modale, la vue détail se fermant puis se rouvrant comme pour une phase de prêt (`03`). Le dernier relevé d'un placement ne se supprime pas.
  - Formulaire d'un relevé, identique à l'ajout et à la modification : Placement (figé à la modification), Valeur, Relevé le, Versé depuis le dernier relevé (absent pour un premier relevé, aide donnant le calcul proposé), rapport à glisser. À la modification, le champ montre la valeur enregistrée, vide si elle n'a jamais été saisie : seul l'ajout pré-remplit.
- **Budget** : `BUDGET_VIEWS` reçoit `versements` (`/admin/budget/versements`, « Versements programmés », action « Ouvrir Investissement », table sans groupe ni colonnes Usage, Catégorie et Fréquence, sans indicateur Minimum vital) ; le sous-menu devient Tout, Perso, Pro, Prêts, Versements.
  - `BudgetRow` reçoit `{ kind: "payment" }`, `BudgetGroup` reçoit `"payments"` : groupe « Versements » des vues Tout et Perso, après « Prêts ». Une ligne par placement « En cours » au versement mensuel positif, usage Perso, catégorie « Placement », fréquence « Mensuel », prochain prélèvement au prochain jour de versement, jour de lecture compris, ramené au dernier du mois. Sa ligne ouvre le placement dans Investissement.
  - Les versements comptent dans Par mois, Par an, le pied, la méta de leur groupe et l'indicateur Prochain prélèvement ; jamais dans le minimum vital, dont l'aide devient « dépenses et prêts, sans les versements ».
  - Aide de « Par mois » : la règle de `03`, étendue au troisième groupe.
  - Sous-titres : « Tout ce qui sort chaque mois : dépenses, prêts, versements et achats ponctuels. » et « Les dépenses personnelles, les prêts et les versements. »
- **Épargne de sécurité** : les placements de catégorie `EPARGNE` non clôturés, à leur dernier relevé (`latestStatement`) : c'est ce que lit la trésorerie (`05`).
- **Établissement** : toute entreprise du CRM peut en être un, la liste n'est pas restreinte à un type.
- **Entreprise liée** : un placement est une cause de refus de suppression de son établissement, comme une dépense et un prêt.
- **Tests** : règles pures en unit, écritures en intégration, R2 simulé, données fictives (`.claude/rules/vitest/setup.md`, `.claude/rules/vitest/mocks-assertions.md`).

## Acceptance criteria

Lecture au 2027-03-15. Placement de départ : « ETF Monde », Actions, chez « Globex Bourse », cible 65 %, 300,00 € versés le 15 de chaque mois, relevés de 14 200,00 € au 2025-12-31 et de 18 500,00 € au 2026-12-31.

### Scénario 1 : versé proposé et gain d'un relevé
**GIVEN** le placement de départ
**WHEN** l'admin ouvre « Nouveau relevé », choisit le placement et la date du 2027-03-10, saisit 19 800,00 €
**THEN** le champ « Versé depuis le dernier relevé » propose 600,00 € (versements des 15 janvier et 15 février)
**AND** enregistré tel quel, le relevé affiche 700,00 € de gain, « +3,7 % » au-dessus de « +700 € »

### Scénario 2 : année irrégulière
**GIVEN** le placement de départ, dont le relevé du 2026-12-31 a été enregistré avec les 3 600,00 € proposés, alors que trois versements ont été sautés
**WHEN** l'admin corrige son versé à 2 700,00 €
**THEN** son gain passe de 700,00 € à 1 600,00 €, « +9,5 % »
**AND** passer ensuite le versement mensuel à 500,00 € ne change ni ce versé ni ce gain

### Scénario 3 : gain inconnu
**GIVEN** un placement dont le seul relevé date du 2027-02-01, plus le placement de départ, sans relevé en 2027
**WHEN** la liste est lue
**THEN** le premier affiche « Inconnu » en gain de 2027, l'indicateur « Gain de 2027 » le nommant à part
**AND** le placement de départ laisse vides « Versé en 2027 » et « Gain de 2027 », sans figurer parmi les inconnus

### Scénario 4 : répartition contre la cible
**GIVEN** trois placements investis valant 14 000,00 €, 2 000,00 € et 4 000,00 €, aux cibles de 65 %, 20 % et 15 %, plus un livret de 16 000,00 € sans cible
**WHEN** l'admin lit la carte de répartition
**THEN** les parts sont 70 %, 10 % et 20 %, les écarts « +5 pts », « −10 pts » et « +5 pts », le total investi 20 000,00 €
**AND** « Plus gros écart » affiche « −10 pts », sous la cible ; le livret n'y entre pas

### Scénario 5 : rapport d'un relevé
**GIVEN** le placement de départ
**WHEN** l'admin glisse « Rapport 2026.pdf » dans le relevé du 2026-12-31
**THEN** la vue Par année ouvre le fichier depuis sa colonne Rapport, sous la session admin
**AND** l'objet stocké est chiffré, la route publique des assets répond 404 pour sa clé ; supprimer le relevé le retire du bucket

### Scénario 6 : versements dans le budget
**GIVEN** le placement de départ et un placement « En pause » à 100,00 € par mois
**WHEN** l'admin ouvre Budget
**THEN** le groupe « Versements » liste « ETF Monde » à 300,00 € avec un prochain prélèvement le 2027-03-15
**AND** « Par mois » monte de 300,00 €, le minimum vital ne bouge pas, le placement en pause n'apparaît pas

## Tests à écrire

### Unit
- `src/lib/finances/placements.test.ts` :
  - versé proposé : bornes (relevé précédent exclu, relevé compris), jour 31 ramené à la fin du mois, versement nul, placement en pause ou clôturé, aucune proposition pour un premier relevé
  - gain et rendement d'un relevé, inconnus sans précédent ou sans versé, rendement absent quand la base est nulle ou négative
  - année d'un placement : plusieurs relevés dans l'année, aucun relevé dans l'année (vide), pas de valeur de début (inconnu)
- `src/lib/finances/placement-views.test.ts` :
  - indicateurs, placements au gain inconnu nommés, pied des deux tables
  - répartition du scénario 4, placement clôturé ou sans relevé écarté, plus gros écart
  - valeur en fin d'année : dernier relevé antérieur repris, placement clôturé arrêté à sa dernière année, deux séries, sept années au plus
  - méta d'un groupe d'année : un relevé par placement pour la valeur, gain en pourcentage et en euros ; pied de la vue Par année
- `src/lib/finances/budget-views.test.ts` (ajouts) :
  - groupe et vue « Versements », placement en pause ou sans versement absent, minimum vital inchangé, aide de « Par mois » à trois groupes, prochain versement un jour 31 en février
- `src/lib/schemas/placement.test.ts` :
  - cible hors de 1 à 100 refusée, jour de versement exigé avec un versement, relevé futur refusé, versé négatif accepté (retrait)
- `src/server/actions/placements.test.ts` :
  - refus sans session avant toute lecture, dépôt refusé sans appel à R2, refus du domaine posé sur son champ

### Integration
- `src/server/finances/schema.integration.test.ts` (ajouts) :
  - `CHECK` des deux tables, rapport à moitié renseigné refusé, relevé unique par jour, cascade à la suppression du placement
- `src/server/finances/placements.integration.test.ts` :
  - scénarios 1 et 2, versé enregistré jamais recalculé (versement mensuel changé, relevé inséré avant, date changée), premier relevé supprimé (le suivant devient premier, son versé ne compte plus), versé refusé sur un premier relevé, dernier relevé conservé
  - version du placement changée par l'écriture d'un relevé : formulaire refusé `stale`
  - rapport déposé chiffré (objet marqué `TGPF`), 404 sur la route publique, rapport remplacé, fichier retiré si l'écriture échoue, fichiers retirés à la suppression du placement
- `src/server/queries/finances.integration.test.ts` (ajouts) :
  - scénario 6 de bout en bout
- `src/server/crm/companies.integration.test.ts`, `src/server/mcp/crm/tools.integration.test.ts` (ajouts) :
  - suppression d'un établissement lié à un placement refusée, sans nom de placement côté outil

## Edge cases

- **Retrait** : le versé peut être négatif quand les retraits dépassent les versements.
- **Relevé inséré ou supprimé entre deux autres** : le versé du relevé suivant couvre alors une autre période et ne se recalcule pas ; l'admin le corrige.
- **Versé repris d'une source externe** (`08`) : la reprise écrit `paidInCents` comme une saisie.
- **Versé absent sur un relevé qui n'est pas le premier** (relevé repris sans cette donnée) : gain inconnu jusqu'à sa saisie.
- **Placement clôturé** : il garde ses relevés et son histoire, sort de la répartition, des versements et du Budget ; sa valeur compte dans les années où il a un relevé.
- **Placement sans relevé** : valeur vide, hors de tous les totaux.
- **Cibles dont la somme n'est pas 100 %** : enregistrées, avec l'avertissement. Refuser empêcherait de rééquilibrer deux placements l'un après l'autre. Aucun placement investi : aucun avertissement.
- **Plafond d'un placement** (livret, PEA) ou montant d'épargne visé : dans les Notes, décidé par le propriétaire le 2026-12-25.
- **Valeur nulle** : acceptée (placement vidé) ; un gain dont la base est nulle s'affiche sans rendement.

## Architectural decisions

### Décision : d'où vient le versé d'un relevé

**Options envisagées :**
- **A. Calculé depuis le versement mensuel**, sans champ.
- **B. Saisi sur le relevé, pré-rempli par ce calcul.**
- **C. Journal des versements et retraits datés.**

**Choix : B**

**Rationale :**
- Un versement sauté, ajusté ou ajouté fausse le calcul seul : un programme de 500,00 € par mois dont deux mois ont été sautés afficherait une perte qui n'existe pas.
- Pré-rempli, le champ ne demande rien dans une année régulière.
- Un journal imposerait une saisie par mouvement, pour le même gain annuel.
- Décidé par le propriétaire le 2026-12-24, sur rendu des deux options.

### Décision : suivi par année

**Options envisagées :**
- **A. Une vue « Par année »**, un relevé par ligne.
- **B. Une colonne par année** dans la table des placements.

**Choix : A**

**Rationale :**
- Une colonne par année élargit la table sans fin.
- Décidé par le propriétaire le 2026-12-24.

### Décision : périmètre de la répartition

**Options envisagées :**
- **A. Les seuls placements investis**, dont la catégorie dit la nature et exige une cible.
- **B. Tous les placements**, comme dans l'ancienne maquette.

**Choix : A**

**Rationale :**
- L'épargne de sécurité et la retraite ne se rééquilibrent pas : les mêler fausse chaque part.
- Avertir plutôt que bloquer une somme différente de 100 % : décidé par le propriétaire le 2026-12-25, sur rendu des deux options.
- Fonder la nature sur la cible rangeait un placement sans cible dans l'épargne. Cible exigée par catégorie : décidé par le propriétaire le 2026-12-25.

### Décision : lignes de la répartition

**Options envisagées :**
- **A. Une ligne par placement**, son nom sous la catégorie.
- **B. Une ligne par catégorie**, valeurs et cibles additionnées.

**Choix : A**

**Rationale :**
- La cible se fixe par placement : additionnés, un placement en trop cache celui qui manque.
- Décidé par le propriétaire le 2026-12-25, sur rendu des deux options.

### Décision : gain affiché

**Options envisagées :**
- **A. Pourcentage, montant dessous.**
- **B. Montant seul.**

**Choix : A**

**Rationale :**
- Le pourcentage compare des placements de tailles différentes, le montant dit ce que cela pèse.
- Décidé par le propriétaire le 2026-12-24.
