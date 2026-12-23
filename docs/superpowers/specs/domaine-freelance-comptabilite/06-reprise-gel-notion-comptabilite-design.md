---
feature: "Feature 6 : Domaine freelance Comptabilité"
subproject: "reprise-gel-notion-comptabilite"
goal: "Reprendre dans l'app les factures et les déclarations URSSAF et TVA tenues dans Notion avec leurs PDF du Drive, en contrôlant les montants calculés contre les formules Notion, les charger en production et geler les trois bases de comptabilité."
status: "implemented"
complexity: "M"
tdd_scope: "none"
execution: "inline"
model: "opus"
effort: "high"
depends_on: ["05-outils-mcp-comptabilite-design.md"]
date: "2026-12-22"
---

# Reprise et gel de la comptabilité Notion

## Scope

Couvre le gel des bases Notion Facturation, Déclarations URSSAF et Déclarations TVA, la reprise de toutes leurs fiches avec les PDF de facture et les justificatifs du Drive, le contrôle au centime des montants calculés par l'app contre les formules Notion, le chargement en production des seules tables comptables et de leurs fichiers et l'annotation du gel dans le freelance-toolkit. Exclut la saisie des taux de la société et du régime de TVA daté (gestes du propriétaire dans l'admin avant la reprise), le CRM et les missions (inchangés) et toute synchronisation continue avec Notion.

### État livré

À la fin de ce sub-project, on peut : ouvrir Facturation en production et y retrouver chaque facture de la base Notion avec son PDF et des montants égaux au centime à ceux de Notion ; ouvrir Déclarations et y retrouver chaque déclaration URSSAF et TVA avec ses dates, son justificatif et ses montants déclarés ; constater que le CRM et les missions de production n'ont pas changé et que les trois bases Notion sont annotées gelées.

## Dependencies

- `05-outils-mcp-comptabilite-design.md` (statut: implemented) : les outils `comptabilite_*` et la PR du toolkit qui bascule le skill `comptabilite-doc`, fusionnée après le chargement ; par lui, les modèles, schémas, stockages et écrans des sub-projects 01 à 04.

Hors de ce dépôt :
- la reprise des missions (`domaine-freelance-missions/10`) est faite : les CRA auxquels les factures se rattachent existent en production ;
- accès Notion par le MCP du plugin officiel, accès au Drive par son connecteur ;
- gestes du propriétaire : téléchargement des fichiers du Drive, SSH au VPS et au conteneur de la base de production, Wrangler pour le bucket R2.

## Files touched

- **À créer puis supprimer** : `scripts/reprise-comptabilite/index.ts`, `scripts/reprise-comptabilite/import-file.ts`, `scripts/reprise-comptabilite/write.ts`, `scripts/reprise-comptabilite/check-amounts.ts`, `scripts/reprise-comptabilite/tsconfig.tsx.json` (bâtis sur le script du `domaine-freelance-crm/20`, `git show 01297f4^:scripts/reprise-notion/<fichier>` ; celui des missions n'a jamais été commité, son plan en garde les interfaces)
- **À modifier puis rétablir** : `Justfile` (recette `reprise-comptabilite` le temps du sub-project)
- **Hors dépôt, toolkit** : `index.yaml` (les trois bases annotées « gelée le AAAA-MM-JJ, lecture seule », la page Comptabilité restant la référence vivante des règles et des échéances ; exception « création d'entreprise pour la Comptabilité » de la base Entreprises retirée), `.claude/CLAUDE.md` (dernières mentions de Notion comme source de la comptabilité), `.claude/skills/missions-doc/SKILL.md` (ligne « Mission N », qui ne vaut plus pour la comptabilité)

## Architecture approach

- **Modèle** : la reprise de `domaine-freelance-missions/10`, elle-même bâtie sur `domaine-freelance-crm/20` et `agents-internes/09`. Une session Claude lit Notion et le Drive, puis écrit un fichier JSON et un relevé des points à trancher, hors de tout dépôt (`~/reprise-comptabilite/`). Un script jetable valide le fichier par les schémas des formulaires, contrôle les montants, puis l'écrit en une transaction. La simulation est le mode par défaut. La reprise se joue dans une base locale à part, `portfolio_reprise`, supprimée à la fin : aucune base de dev n'est vidée ni ne reçoit de donnée réelle. Le script refuse toute base autre que `localhost` / `portfolio_reprise`. Ce spec n'en dit que les écarts.
- **Prérequis** :
  - les sub-projects 01 à 05 sont déployés en production ; la PR du toolkit qui bascule le skill (05) reste ouverte, non fusionnée : jusqu'au chargement, le skill écrit encore dans Notion ;
  - la session a écrit en production les taux datés de la société de l'éditeur, par `comptabilite_create` après une proposition acceptée, une ligne par période que la base Notion distingue. Une ligne de taux exige les deux taux : une année dont la provision n'est pas arrêtée prend celle que porte la formule Notion pour cette année, à corriger ensuite dans l'admin, ce qui recalcule ses factures (01) ;
  - le régime de TVA daté de la même société est à jour, corrigé dans l'admin sinon ;
  - les tables comptables de production (`Invoice`, `UrssafDeclaration`, `VatDeclaration`) sont vides.
- **Gel d'abord** : le propriétaire cesse de tenir sa comptabilité dans Notion, la session écrit « Gelée le AAAA-MM-JJ, lecture seule » dans la description des trois bases, sur son accord. Le verrou de l'interface, qu'aucun outil ne pose, reste à sa main et facultatif. Les bases tiennent en quelques dizaines de lignes : la session les relit en entier juste avant `--write` et compare chaque valeur à l'export, un écart y renvoie. Avant le gel, la session vérifie que chaque exercice de TVA antérieur au régime saisi dans l'app a ses lignes dans Notion (CA12 et acomptes, « À déclarer » compris) : ces périodes n'entrent dans l'app que par la reprise.
- **Fenêtre** : jusqu'au gel, la comptabilité continue dans Notion par le skill, jamais dans l'app, dont les tables restent vides (ni saisie dans l'admin, ni proposition de l'assistant). Du gel au chargement, aucune écriture comptable nulle part. La PR du toolkit se fusionne après le chargement. Le script se développe et s'essaie sur un fichier fictif avant le gel.
- **Production recopiée en dev** (procédure de `agents-internes/09`, Task 4), après la saisie des taux : la reprise s'écrit sur les identifiants de production des missions, CRA et entreprises, que la session lit par les outils `missions_*` et `crm_*` de production, en lecture seule.
- **Lectures** :
  - **Notion** : `notion-query-data-sources` en modes `rows` et `view` pour les propriétés, hors quota. Les valeurs des formules n'en sortent qu'en références (constaté le 2026-12-23) : leur code se lit par `notion-fetch` (`formulaCode://`) et se rejoue tel quel, en flottants ;
  - **Drive** : la session lit les métadonnées des PDF de facture et des justificatifs par le connecteur et dresse la liste des fichiers. Le propriétaire les télécharge dans `~/reprise-comptabilite/fichiers/` ; la session contrôle chacun par sa taille contre les métadonnées.
- **Correspondances** :

| Source Notion | App |
|---|---|
| Facture : `Facture` (titre, seul à nommer le client final), client (cocontractant), « Mission N », Mois, Année | CRA du mois de la mission (`activityReportId`), retrouvé par l'opportunité de ce cocontractant et ce mois, le titre départageant deux missions d'un même cocontractant ; un mois sans CRA ou un cocontractant différent de celui de la phase passe au relevé |
| Facture : N° Facture, Date d'émission, Date de paiement, Unité, Quantité, TJM | `number`, `issuedOn`, `paidOn`, `unit`, `quantity`, `dailyRate` |
| Facture : case TVA, Taux TVA % (fraction décimale, 0,2 pour 20 %), Base HT soumise à TVA (euros) | `vatRateBp` : nul si la case est décochée, sinon le taux × 10 000 (0 pour l'autoliquidation) ; une case cochée sans taux, ou un taux sans case, passe au relevé. `vatBaseCents` : la base × 100 |
| Facture : Notes ; Lien facture (Drive) | `notes` ; PDF déposé sous `freelance/comptabilite/factures/` |
| Facture : ACRE, N° séq., Statut, formules | non repris : l'ACRE vient des taux datés, le rang se lit dans le numéro, le statut se déduit ; le statut saisi et les formules servent aux contrôles |
| Déclaration URSSAF : Mois, Année, Date déclaration, Date échéance, Date prélèvement, Notes, Lien justificatif | `UrssafDeclaration` : `month`, `declaredOn`, `dueOn`, `debitedOn`, `notes`, justificatif sous `freelance/comptabilite/declarations/` |
| Déclaration URSSAF : CA déclaré, Cotisations dues | `declaredRevenueEuros`, `declaredContributionsEuros`, montants figés d'une période déclarée, repris tels quels |
| Déclaration URSSAF : Période (titre), ACRE, Factures liées, Statut | non repris : déduits par l'app, comparés par les contrôles |
| Déclaration TVA : Période (titre), Année, Type | `kind`, `periodStart`, `periodEnd`. La base n'a ni mois ni date de période : ils se lisent dans le titre selon le type (« Exercice AAAA », « <Mois> AAAA », « TN AAAA », « Acompte <Mois> AAAA »), recoupés avec Année ; un titre non reconnu passe au relevé |
| Déclaration TVA : Factures liées, Acomptes imputés, Statut | non repris : déduits par l'app, comparés par les contrôles |
| Déclaration TVA de type « Acompte 3514 » | `VatDeclaration` `ACOMPTE_3514` sur son mois ; `depositCents` = la valeur que Notion range dans « TVA collectée » pour un acompte |
| Déclaration TVA de type « CA12 annuelle », « CA3 mensuelle », « CA3 trimestrielle » | `VatDeclaration` du type et de la période ; TVA déductible, dates, justificatif, notes. Période déclarée : `declaredBaseCents` et `declaredCollectedCents` prennent les valeurs Notion telles quelles, une valeur absente restant nulle ; période « À déclarer » : rien de figé. Un acompte ne fige rien : son à reverser est son `depositCents` |

- **Contrôle des montants** (`check-amounts.ts`, en simulation comme en écriture) : pour chaque facture, HT, TVA, TTC, cotisations, net après cotisations, provision et net réel calculés par `invoiceAmounts` du 01, aux taux datés de sa société, comparés au centime aux valeurs des formules Notion ; pour chaque déclaration URSSAF, CA et cotisations calculés par le 03 comparés aux montants Notion ; pour chaque déclaration TVA, base, collectée, acomptes imputés et à reverser calculés par le 03 comparés de même, qu'elle soit déclarée ou non ; factures liées d'une période comparées aux relations Notion ; acomptes liés à une CA12 dans Notion comparés à ceux que l'app impute (tous ceux de l'exercice). Le fichier de reprise porte donc, pour chaque déclaration comme pour chaque facture, les valeurs Notion à comparer, même « À déclarer ». Chaque écart passe au relevé avec ses deux valeurs ; le propriétaire tranche (taux à corriger dans l'admin, saisie Notion erronée, écart d'arrondi accepté). Un écart accepté sur une période déclarée reste visible dans l'app comme `drift`.
- **Contrôle des statuts** : le statut que l'app déduit de chaque facture et de chaque déclaration se compare au `Statut` saisi dans Notion ; une ligne « Payée », « Déclarée » ou « Prélevée » sans sa date passe au relevé, la date n'étant jamais inventée.
- **Règles de reprise** : aucune date ni aucun montant inventé ; chaque ligne Notion donne une fiche, « À déclarer » comprise ; une facture « À établir » (sans numéro ni date d'émission) ne se reprend pas, elle se liste au relevé et le CRA de son mois la rend « À établir » dans l'app ; un TJM Notion différent de celui de la phase du CRA se signale, la facture gardant le TJM facturé ; un lien de facture ou de justificatif hors du Drive, un TJM ou un CA déclaré non entier, un acompte sans montant passent au relevé ; une échéance URSSAF absente prend la règle de l'app (`urssafDefaultDueOn`) et se note au relevé ; une période déclarée sans montant passe au relevé ; une facture que le modèle ne porte pas (hors mission, seconde facture d'un même mois, avoir) aussi, avec deux issues : créer la mission ou le CRA dans l'admin de production avant la copie, ou l'exclure, son rang apparaissant alors comme trou de numérotation. Les notes se reprennent telles quelles (données de la base privée, jamais dans le dépôt).
- **Script** (`scripts/reprise-comptabilite/`, recette `reprise-comptabilite` du `Justfile`, lancé par `tsx` et son tsconfig comme au `domaine-freelance-missions/10`) :
  - **validation** : un taux de TVA strictement entre 0 et 1, fraction Notion non convertie, est refusé ; chaque facture passe par `invoiceCreateSchema`, chaque fiche de déclaration par `urssafDeclarationInputSchema` ou `vatDeclarationInputSchema`, étendus de ce que l'admin ne saisit pas (montants figés, chemin local d'un fichier) ; chaque référence résout un identifiant présent dans la base (CRA, phase) ;
  - **écriture directe** par Prisma dans une transaction, sans passer par les gardes de période des services : les fiches d'un exercice antérieur au régime en vigueur n'entrent pas dans ses règles et restent listées comme fiches stockées (03) ;
  - **simulation** : toute l'écriture se joue dans sa transaction, les comptes et le contrôle des montants y sont relus, puis tout est annulé ; aucun fichier n'est déposé ;
  - **`--write`** : refuse si une table comptable contient une ligne ou si le bucket n'est pas celui de dev ; dépose les fichiers par les stockages du 01 et du 03 sous leurs clés, puis écrit en une transaction ; si elle échoue, les objets déposés sont retirés.
- **Chargement en production** : procédure de `domaine-freelance-missions/10` restreinte aux tables `Invoice`, `UrssafDeclaration`, `VatDeclaration` : dump de ces seules tables en dev, restauration dans la base de production vide de ces tables, copie des objets `freelance/comptabilite/` du bucket de dev vers celui de production par Wrangler (gestes du propriétaire), puis relevé des comptes en production contre le fichier de reprise.
- **Fin** : script et recette retirés du dépôt ; dans le toolkit, PR du skill fusionnée, bases annotées gelées, exception de la base Entreprises retirée, `CLAUDE.md` sans Notion comme source de la comptabilité.

## Acceptance criteria

### Scénario 1 : simulation
**GIVEN** le fichier de reprise et ses fichiers locaux, en dev, tables comptables vides
**WHEN** le propriétaire lance `just reprise-comptabilite` sans option
**THEN** le script rend les comptes par table, la liste des écarts de montants et des fiches non placées et ne laisse aucune ligne ni aucun fichier

### Scénario 2 : écriture en dev
**GIVEN** une simulation sans écart non tranché
**WHEN** le propriétaire lance `just reprise-comptabilite --write`
**THEN** chaque facture et chaque déclaration existe en dev, avec son fichier sous `freelance/comptabilite/`
**AND** les montants de chaque facture égalent au centime les formules Notion, sauf les écarts acceptés au relevé

### Scénario 3 : écriture refusée
**GIVEN** une table comptable de dev qui contient déjà une ligne, ou un bucket qui n'est pas celui de dev
**WHEN** le propriétaire lance `--write`
**THEN** le script refuse et n'écrit rien

### Scénario 4 : production
**GIVEN** les tables comptables chargées en production et leurs fichiers copiés
**WHEN** le propriétaire ouvre Facturation et Déclarations en production
**THEN** les comptes égalent ceux du fichier de reprise, les PDF et justificatifs s'ouvrent et le CRM et les missions n'ont pas changé

### Scénario 5 : gel
**GIVEN** la reprise chargée
**WHEN** le propriétaire ouvre les trois bases Notion
**THEN** leur description et le toolkit les disent gelées, sans exception de création d'entreprise pour la Comptabilité

## Edge cases

- **Mois facturé sans CRA** : passe au relevé ; la reprise des missions ayant créé les CRA facturés, c'est le signe d'une correspondance à corriger, pas un CRA à inventer.
- **Facture mixte** (sortie de franchise en cours de mois) : `vatBaseCents` repris de la base HT soumise ; son contrôle de montants vérifie le prorata.
- **Écart d'arrondi entre les cotisations par facture et celles du mois** : attendu, accepté au relevé, visible en `drift` sur la période.
- **Montant calculé différent du montant imprimé** : Notion calcule en flottants, l'app en entiers et un demi-centime exact peut s'arrondir autrement (facture à l'heure). Le PDF Indy tranche un écart entre Notion et l'app ; s'il contredit l'app, arrêt avant toute écriture : la décision « source des montants » du 01 se rouvre.
- **Lien Drive mort ou fichier absent** : la fiche se reprend sans fichier, le manque passe au relevé.
- **Taux non saisi pour une période** : le contrôle des montants le signale avant toute écriture, le propriétaire le saisit dans l'admin puis relance la copie de production en dev.
- **Facture encaissée l'année suivant sa prestation** : la formule Notion choisit la provision d'après l'année de prestation, l'app d'après la date d'encaissement (01). L'écart est attendu, il se note au relevé et s'accepte.

## Architectural decisions

### Décision : taux et régime daté

**Options envisagées :**
- **A. Écrits avant la reprise par les règles de l'app** : taux par `comptabilite_create` sur proposition acceptée, régime dans l'admin.
- **B. Repris par le script** depuis les constantes des formules Notion.

**Choix : A**

**Rationale :**
- Les règles de l'app les valident et le contrôle des montants vérifie ensuite qu'ils reproduisent les formules Notion.
- Une provision révisée se corrige dans l'admin, sans relancer la reprise.
- Décidé par le propriétaire le 2026-12-22, la saisie des taux confiée à la session le 2026-12-23.

### Décision : écriture de la reprise

**Options envisagées :**
- **A. Script jetable par Prisma**, validé par les schémas, comme la reprise des missions.
- **B. Par les outils `comptabilite_*`** d'une session, fiche par fiche.

**Choix : A**

**Rationale :**
- Une seule transaction, une simulation complète et un contrôle des montants avant toute écriture.
- Les fiches d'un exercice antérieur au régime en vigueur ne passent pas ses gardes de période, qu'une écriture par les outils appliquerait.
