---
feature: "Feature 7 : Finances"
subproject: "previsionnel"
goal: "Comparer mois par mois le chiffre d'affaires produit et encaissé, projeter les mois à venir depuis les phases de mission, mesurer l'encaissé contre le plafond de la micro-entreprise et chiffrer des scénarios pour l'année suivante."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["02-budget-design.md"]
date: "2026-12-24"
---

# Prévisionnel : produit, encaissé, projection et scénarios

## Scope

Couvre l'écran Prévisionnel : une ligne par mois de l'année choisie (produit, encaissé, cotisations et impôt, net), la projection des mois à venir depuis les phases de mission et son ajustement mois par mois, l'encaissement attendu, la part du plafond de la micro-entreprise, la courbe cumulée et les scénarios de l'année suivante. Exclut les seuils de la franchise de TVA, la projection des dépenses et de la trésorerie, tout effet d'un scénario sur les autres écrans, les outils MCP (`07-outils-mcp-finances`) et la reprise des données Notion (`08-reprise-gel-notion-finances`).

### État livré

À la fin de ce sub-project, on peut : ouvrir Prévisionnel sur l'année en cours, lire ce qui est produit, encaissé et attendu mois par mois, voir les mois à venir projetés depuis la phase de mission en cours, ajuster l'un d'eux, lire la part du plafond de la micro-entreprise, revenir sur une année passée, puis créer un scénario pour l'année suivante et lire son chiffre d'affaires, ses cotisations, son impôt et son net par mois.

## Dependencies

- `02-budget-design.md` (statut: approved) : schema `finances`.

Hors de cette feature : la comptabilité (Feature 6) fournit factures, CRA à facturer et taux datés ; les missions (Feature 5) leurs phases.

## Références de design

- **Maquette** : `isPrevisionnel`, `dlgFinForm` (`projection-form`, `scenario-form`), `dlgFinDetail` (mois), confirmation `delete-scenario`, entrée « Prévisionnel » du menu Finances. Validés par le propriétaire le 2026-12-24
- **Design system** : `AdminPageShell`, `PeriodSelect`, `FactCard`, `Card`, `Chart`, `DataTable`, `TitleCell`, `Badge`, `BadgeList`, `Tooltip`, `DetailDialog`, `Dialog`, `ConfirmDeleteDialog`, `Separator`, `PatternsAdmin`, `PatternsAdminModals`, `PatternsAdminFields`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`
- **Écarts à la maquette** : un mois projeté tire ses jours et son TJM des phases de mission au lieu de valeurs fixes ; une facture émise est attendue au mois de son échéance et non au mois suivant le travail ; un scénario prend les taux datés de Comptabilité au lieu de taux fixes ; la table montre toujours ses douze mois, sans état vide ; le mois du jour peut afficher son encaissé et son attendu ; le formulaire d'ajustement offre « Revenir à la projection »

## Files touched

- **À modifier** : `prisma/schema.prisma` (modèles `ForecastAdjustment`, `ForecastScenario`)
- **À créer** : `prisma/migrations/<horodatage>_forecast/migration.sql` (tables, `CHECK`)
- **À modifier** : `src/lib/ids.ts` (`forecastScenarioIdSchema`), `src/server/record-version.ts` (`LOCKABLE_TABLES`), `src/testing/test-tables.ts`, `src/testing/prisma.ts` (`seedForecastScenario`, `seedForecastAdjustment`), `src/testing/finances.ts`
- **À créer** : `src/lib/finances/micro-ceiling.ts` (plafond en vigueur à une date, part et ton de l'indicateur), `src/lib/finances/forecast.ts` (lignes d'une année, projection, encaissement attendu, indicateurs, cumul), `src/lib/finances/scenarios.ts` (calcul d'un scénario), `src/lib/finances/forecast-views.ts` (états, libellés, pied, textes)
- **À créer** : `src/lib/schemas/forecast.ts` (ajustement, scénario)
- **À créer** : `src/server/finances/forecast.ts` (écritures), `src/server/queries/forecast.ts` (lecture réunie)
- **À modifier** : `src/server/queries/missions.ts` (phases de toutes les missions avec leur client)
- **À modifier**, pour le plafond saisi avec les taux : `prisma/schema.prisma` (`AccountingRate.microCeilingCents`, nullable, sans défaut) et sa migration, `src/lib/comptabilite/accounting-rates.ts` (`RateWithCeiling`, libellé), `src/lib/schemas/accounting-rate.ts`, `src/server/comptabilite/accounting-rates.ts` (`readPublisherRates`), `src/server/queries/comptabilite.ts` (`AdminAccountingRate`), `src/server/actions/accounting-rates.ts`, `src/server/actions/accounting-rates.types.ts`, `src/components/features/admin/companies/AccountingRatesCard.tsx`, `src/components/features/admin/companies/AccountingRateFormDialog.tsx`, `src/server/mcp/comptabilite/entities/accounting-rate.ts`, `src/server/mcp/comptabilite/views.ts`, `src/server/mcp/comptabilite/tools-list.snapshot.json`, `src/testing/prisma.ts` (`seedAccountingRate`), `prisma/seed.ts`, `.claude/skills/verify/scripts/facturation.mjs`. Le playbook `comptabilite-doc` du freelance-toolkit suit avec le sub-project `07`
- **À modifier** : `src/server/queries/comptabilite.ts` (CRA à facturer lisibles hors de l'écran Facturation)
- **À créer** : `src/server/actions/forecast.ts`, `src/server/actions/forecast.types.ts`
- **À modifier** : `src/lib/admin/routes.ts` (`ADMIN_FORECAST_PATH`), `src/config/admin-nav-items.ts` (lien de l'entrée Prévisionnel)
- **À créer** : `src/app/admin/(protected)/previsionnel/page.tsx`, `loading.tsx`
- **À créer** : `src/components/features/admin/finances/previsionnel/` (`ForecastPage.tsx`, `ForecastTable.tsx`, `forecast-columns.tsx`, `forecast-table-widths.ts`, `month-detail.tsx`, `ForecastIndicators.tsx`, `CumulativeChart.tsx`, `AdjustmentFormDialog.tsx`, `ScenarioCards.tsx`, `ScenarioFormDialog.tsx`, `DeleteScenarioDialog.tsx`)
- **À modifier** : `prisma/seed.ts` (deux scénarios fictifs)
- **À créer** : `.claude/skills/verify/scripts/previsionnel.mjs` ; **à modifier** : `run_all.mjs` du même dossier, `.claude/skills/verify/SKILL.md`
- **À modifier** : `docs/knowledges/fiscalite-micro-entreprise.md` (plafonds des années passées et prorata de l'année de début d'activité), `docs/registre-traitements.md` (hors dépôt)
- **À créer ou à modifier** : les fichiers de test listés en § Tests à écrire

## Architecture approach

- **Modèles** (schema `finances`, `.claude/rules/prisma/data-modeling.md`) :
  - `ForecastAdjustment` : `month` (`@db.Date`, premier jour du mois, unique), `days` (demi-journées : multiples de 0,5), `dailyRate` (euros entiers, comme `MissionPhase.dailyRate`), `notes`
  - `ForecastScenario` : `name`, `daysPerWeek` (0,5 à 5, par demi-journées), `dailyRate` (euros entiers), `workingDays` (218 par défaut), `leaveDays` (25 par défaut), `notes`
  - `CHECK` : bornes ci-dessus, `days >= 0`, `dailyRate > 0`, `leaveDays <= workingDays` ; `AccountingRate.microCeilingCents > 0` quand il est renseigné
- **Année affichée** : l'année du jour par défaut. Le sélecteur (`PeriodSelect`) offre toujours l'année du jour, plus chaque année où une facture a été travaillée ou payée. Son choix est un état de l'écran : `ForecastPage`, composant client, rend l'en-tête, dont le titre et le sélecteur en dépendent. Au 1er janvier l'écran passe seul à la nouvelle année.
- **Ligne d'un mois** (`src/lib/finances/forecast.ts`, fonctions pures, jour de lecture en argument). La table montre toujours les douze mois.
  - produit réel : HT des factures dont le mois travaillé (`month`) est ce mois, plus les CRA à facturer du mois (`isReportToInvoice` : CRA sans facture, envoyé ou d'un mois écoulé ; jours × TJM de leur phase)
  - jours : jours des factures et des CRA, une facture à l'heure comptant ses heures ÷ 7, arrondies à la demi-journée
  - encaissé : HT des factures payées ce mois (`paidOn`)
  - cotisations et impôt : somme des retenues (`amounts.deductions`) des factures payées ce mois ; une facture sans taux à sa date est écartée de cette somme et du net, la ligne et l'indicateur étant marqués « partiel » ; net = encaissé − cotisations et impôt
  - état, dans cet ordre : « En attente » (une facture émise non payée), « À facturer » (un CRA à facturer), « Projeté » (une part projetée ou un ajustement non nul), « Encaissé » (tout est payé), aucun pour un mois sans activité
- **Projection**, mission par mission : dans l'année du jour, pour un mois à partir du mois du jour, chaque mission sans facture ni CRA à facturer ce mois-là se projette depuis ses phases qui couvrent le mois. Les missions sont celles de `MISSION_OPPORTUNITY_WHERE`, leurs phases signées ou non. Jours d'une phase dans le mois = jours vendus (`soldDays`) × jours du lundi au vendredi du mois couverts par la phase ÷ jours du lundi au vendredi de la phase, fériés compris dans les deux comptes, arrondis à la demi-journée par phase, le demi exact vers le haut ; produit = jours × TJM de la phase. Une phase sans jour du lundi au vendredi ou sans jours vendus ne projette rien.
- **Ajustement** : dans l'année du jour, tout mois à partir du mois du jour sans facture ni CRA à facturer peut recevoir des jours (31 au plus) et un TJM, qui remplacent la part projetée de ce mois, toutes missions confondues, même sans phase pour le couvrir. Le formulaire s'ouvre sur les jours projetés et le TJM de la phase qui en porte le plus. Un ajustement à 0 jour annule la projection du mois. « Revenir à la projection » le supprime. Il n'a plus d'effet dès que le mois porte une facture ou un CRA à facturer.
- **Encaissement attendu**, dans l'année du jour seulement : une facture émise non payée est attendue au mois de son échéance (`dueOn`), au mois du jour si l'échéance est passée ; un CRA à facturer et une part projetée sont attendus le mois suivant celui du travail, au mois du jour si ce mois est passé. Ce qui tombe l'année suivante sort de l'année affichée. L'attendu ne porte ni cotisations ni net. Dans la colonne « CA encaissé », un mois sans encaissé montre son attendu atténué, avec l'infobulle « Attendu, pas encore encaissé » ; le mois du jour qui a les deux montre l'encaissé et l'attendu dessous (`StackedCell`). Le pied et la courbe additionnent encaissé et attendu.
- **Plafond de la micro-entreprise** : un paramètre daté, saisi avec les taux de Comptabilité (`AccountingRate.microCeilingCents`, facultatif, champ « Plafond micro » de leur formulaire, affiché sous la date d'effet dans la carte des taux, vidé par un champ vide ou par `null` côté outil). Le taux appliqué à une facture ne le porte pas. Le plafond d'une année est le dernier plafond renseigné parmi les taux dont la date d'effet précède ou égale son 31 décembre ; sans valeur, l'indicateur reste vide et renvoie à la fiche de la société. La valeur légale se documente dans `docs/knowledges/fiscalite-micro-entreprise.md` : 83 600 € de recettes annuelles pour les prestations de services en 2026, 2027 et 2028, 77 700 € de 2023 à 2025 ([service-public](https://entreprendre.service-public.gouv.fr/vosdroits/F32353), relevé le 2026-12-24) ; le seed pose 83 600 € sur son taux de 2026. Part = (encaissé + attendu de l'année) ÷ plafond ; au-delà de 90 % l'indicateur passe en `warning`, au-delà de 100 % en `destructive`. Le régime ne se perd qu'après deux années de dépassement : l'écran mesure, il ne conclut pas.
- **Seuils de la franchise de TVA** : non repris. L'éditeur est assujetti, son régime se lit dans Comptabilité.
- **Scénario** (`src/lib/finances/scenarios.ts`) : une année type, toujours lue pour l'année qui suit le jour de lecture. Jours = (jours ouvrés − congés) × jours par semaine ÷ 5, arrondis à la demi-journée ; chiffre d'affaires = jours × TJM ; cotisations et provision d'impôt au taux en vigueur au 1er janvier de cette année (`rateAt`), arrondies à l'euro sur le total annuel ; net de l'année et par mois ; part du plafond de cette année. Les scénarios s'affichent sous la table de l'année du jour, sans effet sur les autres écrans. Sans taux en vigueur, cotisations, impôt et net restent vides.
- **Lecture réunie** (`src/server/queries/forecast.ts`, `.claude/rules/nextjs/data-fetching.md`) : factures, CRA à facturer, taux, phases de toutes les missions avec leur client, ajustements et scénarios, par les lectures de chaque domaine, sans requête recopiée ni les lectures de l'écran Facturation dont le prévisionnel n'a pas l'usage ; le serveur calcule les lignes de chaque année offerte au sélecteur.
- **Écritures** (`src/server/finances/forecast.ts`, `DomainResult`, `.claude/rules/prisma/locking.md`) : `saveForecastAdjustment(month, input)` (une ligne par mois, écrite ou remplacée), `deleteForecastAdjustment(month)`, `createForecastScenario`, `updateForecastScenario` (`lockRow`, `checkRowVersion`), `deleteForecastScenario`. Refus : ajustement d'un mois passé, d'une autre année, ou portant une facture ou un CRA à facturer.
- **Écran** (`.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`, `.claude/rules/nextjs/auth.md`) : `/admin/previsionnel`, une seule vue, titre « Prévisionnel `<année>` », sélecteur d'année en action d'en-tête (« 2027, année en cours »).
  - Indicateurs : CA encaissé (nombre de factures payées), CA produit (dont projeté), Net encaissé, Plafond micro (pourcentage, montant attendu sur le plafond).
  - Carte « Produit et encaissé, en cumulé » : deux aires non empilées sur douze mois, aux tokens `--primary` et `--info`, avec leur légende.
  - Table : Mois, État, Clients et Factures liées (un badge lié puis « +N »), Jours, CA produit, CA encaissé, Cotisations et impôt, Net ; recherche par mois et par client, filtre État, pied aux totaux ; crayon sur les seuls mois ajustables. Une part projetée s'affiche atténuée.
  - Vue détail d'un mois, ouverte par état local, sans lien : ses clients, ses jours, son produit, ses factures liées et encaissées, son encaissé ou son attendu, ses cotisations et son net ; « Modifier » sur un mois ajustable seulement.
  - Scénarios : une carte par scénario (jours facturés, CA encaissé et sa part du plafond, cotisations et impôt, net par mois), avec modification et suppression ; bouton « Nouveau scénario ».
- **Tests** : règles pures en unit, écritures et lecture réunie en intégration, données fictives (`.claude/rules/vitest/setup.md`, `.claude/rules/vitest/mocks-assertions.md`).

## Acceptance criteria

Lecture au 2027-03-15. Une mission chez « Acme », une phase du 2027-01-01 au 2027-06-30 à 600 € par jour, 100 jours vendus (129 jours ouvrés). Taux en vigueur : 25,00 % de cotisations, 2,00 % de provision d'impôt, plafond micro de 83 600 €. Factures : janvier, 17 jours, 10 200,00 € HT, payée le 2027-02-20 ; février, 15 jours, 9 000,00 € HT, émise le 2027-03-02, échéance le 2027-04-01, non payée. Aucun CRA pour mars.

### Scénario 1 : produit, encaissé et attendu
**GIVEN** la situation de départ
**WHEN** l'admin ouvre Prévisionnel
**THEN** janvier est « Encaissé » avec 10 200 € de produit et rien d'encaissé ce mois-là ; février est « En attente » avec 9 000 € de produit et 10 200 € d'encaissé, 2 754 € de cotisations et impôt, 7 446 € de net
**AND** avril affiche 19 800 € attendus, atténués : la facture de février et le mois de mars projeté

### Scénario 2 : mois projetés
**GIVEN** la situation de départ
**WHEN** l'admin lit mars à juin
**THEN** mars est « Projeté » à 18 jours et 10 800 €, avril à 17 jours et 10 200 €, mai à 16,5 jours et 9 900 €, juin à 17 jours et 10 200 €
**AND** juillet à décembre n'ont ni état ni montant, aucune phase ne les couvrant, mais gardent leur crayon

### Scénario 3 : ajustement d'un mois
**GIVEN** la situation de départ
**WHEN** l'admin ajuste avril à 12 jours et 650 € par jour
**THEN** avril affiche 12 jours et 7 800 € de produit, attendus en mai
**AND** « Revenir à la projection » lui rend 17 jours et 10 200 € ; janvier, facturé, n'offre aucun ajustement

### Scénario 4 : plafond de la micro-entreprise
**GIVEN** la situation de départ, sans ajustement
**WHEN** l'admin lit les indicateurs
**THEN** « CA produit » vaut 60 300 € dont 41 100 € projetés, « CA encaissé » 10 200 €
**AND** « Plafond micro » affiche 72 %, 60 300 € attendus sur 83 600 €

### Scénario 5 : scénario de l'année suivante
**GIVEN** les taux de la situation de départ
**WHEN** l'admin crée « Trois jours par semaine » : 3 jours par semaine, 600 € par jour, 218 jours ouvrés, 25 jours de congés
**THEN** sa carte, sous « Scénarios 2028 », affiche 116 jours, 69 600 € de CA soit 83 % du plafond micro, 18 792 € de cotisations et impôt, 4 234 € de net par mois
**AND** aucun autre écran ne change

### Scénario 6 : année passée
**GIVEN** des factures en 2026
**WHEN** l'admin choisit 2026 au sélecteur
**THEN** la table ne montre que du réel, sans mois projeté ni attendu, ni scénarios
**AND** « Plafond micro » se mesure sur l'encaissé de 2026

## Tests à écrire

### Unit
- `src/lib/finances/forecast.test.ts` :
  - ligne d'un mois : produit par mois travaillé, encaissé par mois de paiement, retenues, facture sans taux écartée et marquée, facture à l'heure convertie en jours, net, chaque état dans son ordre
  - projection : scénario 2, phase commençant ou finissant en cours de mois, deux missions dont l'une déjà facturée ce mois-là, phase non signée projetée, mois passé jamais projeté, CRA en brouillon du mois du jour sans effet, arrondi du demi exact (16,25 → 16,5), phase tenant sur un week-end
  - ajustement : remplace la part projetée, vaut sur un mois sans phase, 0 jour annule la projection, ignoré dès qu'une facture existe
  - attendu : facture au mois de son échéance, échéance passée ramenée au mois du jour, CRA ancien ramené au mois du jour, mois projeté au mois suivant, décembre reporté hors de l'année, mois du jour avec encaissé et attendu, aucune année passée
  - années du sélecteur : année du jour sans facture, facture travaillée une année et payée la suivante
  - indicateurs du scénario 4, cumul des deux séries
- `src/lib/finances/micro-ceiling.test.ts` :
  - dernier plafond renseigné au 31 décembre, taux plus récent au plafond vide ignoré, année antérieure au premier plafond sans valeur ; tons à 90 % et à 100 %
- `src/lib/finances/scenarios.test.ts` :
  - scénario 5, 2,5 jours par semaine (96,5 jours), cinq jours par semaine au-dessus du plafond, taux daté en cours d'année suivante ignoré, aucun taux en vigueur
- `src/lib/schemas/forecast.test.ts` :
  - demi-journées acceptées, quart de journée refusé, congés au-delà des jours ouvrés refusés
- `src/server/actions/forecast.test.ts` :
  - refus sans session avant toute lecture, refus du domaine posé sur son champ
- `src/config/admin-nav-items.test.ts` (ajout) : lien de Prévisionnel

### Integration
- `src/server/finances/schema.integration.test.ts` (ajouts) :
  - `CHECK` des deux tables, un ajustement par mois
- `src/server/finances/forecast.integration.test.ts` :
  - ajustement écrit, remplacé puis supprimé, ajustement d'un mois facturé ou passé refusé, scénario créé, modifié, `stale`, supprimé
- `src/server/queries/forecast.integration.test.ts` :
  - scénarios 1 à 4 de bout en bout depuis une mission, ses factures et ses taux semés ; année passée sans projection
- `src/server/comptabilite/accounting-rates.integration.test.ts`, `src/server/mcp/comptabilite/tools.integration.test.ts` (ajouts) :
  - plafond écrit et relu avec un taux, plafond absent accepté, plafond vidé, taux inséré sans la colonne (scripts de la recette), instantané de `tools/list`

## Edge cases

- **Jours fériés et congés** : la projection ne les connaît pas ; l'ajustement d'un mois les corrige.
- **Jours projetés et jours vendus** : la somme des mois arrondis peut s'écarter des jours vendus d'une demi-journée ; la projection ne déduit pas les jours déjà consommés.
- **Mois du jour sans CRA envoyé** : projeté en entier, jours déjà saisis en brouillon compris, jusqu'à l'envoi du CRA ou à la fin du mois.
- **Base sans facture, sans mission ou sans taux** : douze lignes vides, indicateurs à zéro, plafond vide.
- **Activité démarrée en cours d'année** : le plafond légal se réduit au prorata ; l'admin saisit le plafond qui s'applique.
- **Plafond non renseigné** : indicateur vide, scénarios sans part du plafond.
- **Facture payée une autre année que celle de son travail** : son produit et son encaissé tombent chacun dans leur année.
- **Ajustement dont la phase disparaît** : il reste, l'ajustement valant aussi sans phase.
- **Scénario au-dessus du plafond** : sa carte le dit (« au-dessus du plafond micro ») sans recalculer cotisations ni impôt selon un autre régime.
- **Passage au 1er janvier** : les scénarios se lisent pour la nouvelle année suivante, avec ses taux et son plafond.

## Architectural decisions

### Décision : d'où viennent les mois projetés

**Options envisagées :**
- **A. Des phases de mission**, ajustables mois par mois.
- **B. Saisis à la main** pour chaque mois à venir.
- **C. Moyenne des mois passés.**

**Choix : A**

**Rationale :**
- Une phase porte déjà ses dates, son TJM et ses jours vendus : rien à ressaisir.
- L'ajustement couvre les congés et les mois incomplets.

### Décision : seuils de la franchise de TVA

**Options envisagées :**
- **A. Non repris** : seul le plafond du régime micro se mesure.
- **B. Indicateur des seuils de TVA**, à côté du plafond.

**Choix : A**

**Rationale :**
- L'éditeur est assujetti : le seuil est franchi, le mesurer n'apprend rien.
- La maquette validée ne montre que le plafond micro.

### Décision : plafond du régime

**Options envisagées :**
- **A. Table datée dans le code.**
- **B. Paramètre daté en base**, saisi avec les taux de Comptabilité.
- **C. Écran de réglages à part.**

**Choix : B**

**Rationale :**
- Les taux datés existent déjà, avec leur écran, leur formulaire et leur entité d'outil : le plafond change au même rythme et s'y range sans rien inventer.
- Une valeur en base se corrige sans livraison, cas du prorata d'une première année compris.
- Demandé par le propriétaire le 2026-12-24.

### Décision : portée d'un scénario

**Options envisagées :**
- **A. Hypothèse isolée**, affichée sur sa carte.
- **B. Scénario actif**, qui alimenterait la trésorerie et le budget.

**Choix : A**

**Rationale :**
- Un scénario sert à comparer des rythmes et des tarifs ; mêlé au réel, il fausserait le disponible.
