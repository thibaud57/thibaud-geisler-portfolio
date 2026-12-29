---
feature: "Feature 7 : Finances"
subproject: "reprise-gel-notion-finances"
goal: "Reprendre dans l'app, par les outils du domaine finances, le budget, les placements, les prêts et les comptes tenus dans Notion, contrôler les totaux contre Notion, geler les bases Budget et Portefeuille et retirer la reprise provisoire des fichiers en clair."
status: "approved"
complexity: "M"
tdd_scope: "none"
execution: "inline"
model: "opus"
effort: "high"
depends_on: ["01-fichiers-prives-chiffres-design.md", "02-budget-design.md", "03-dettes-design.md", "04-placements-design.md", "05-tresorerie-design.md", "06-previsionnel-design.md", "07-outils-mcp-finances-design.md"]
date: "2026-12-24"
---

# Reprise et gel des finances Notion

## Scope

Couvre le gel des bases Notion Budget et Portefeuille, la reprise en production de leurs lignes (dépenses récurrentes, placements et leurs relevés), des prêts et de leurs phases à venir, des comptes bancaires et des entreprises qu'ils citent, le dépôt des documents de prêt et des rapports annuels que le propriétaire fournit, la saisie du plafond de la micro-entreprise, le contrôle des totaux de l'app contre Notion, la fusion de la PR du freelance-toolkit et le retrait de la reprise provisoire des fichiers en clair (`01`). Exclut l'historique des échéances et des paliers passés d'un prêt, toute phase de prêt annoncée sans accord du prêteur, les scénarios du prévisionnel (Notion n'en porte aucun au format de l'app), les achats pro ponctuels (`domaine-freelance-comptabilite/07`), le contenu des pages Notion de règles et de simulations, qui restent vivantes, et toute synchronisation continue avec Notion.

### État livré

À la fin de ce sub-project, on peut : ouvrir Budget en production et y lire le minimum vital que la session a recalculé depuis les lignes Notion ; ouvrir Dettes, Investissement et Trésorerie et y retrouver chaque prêt avec son restant dû, chaque placement avec sa valeur et chaque compte avec son solde ; constater que les bases Budget et Portefeuille sont annotées gelées ; lancer l'app en dev sans la reprise des fichiers en clair et y ouvrir un fichier privé.

## Dependencies

- `01-fichiers-prives-chiffres-design.md` (statut: implemented) : la reprise au démarrage (`encryptExistingFiles`) que ce sub-project retire ; chiffrement des fichiers déposés.
- `02-budget-design.md` (statut: implemented) : dépenses, types d'entreprise `FOURNISSEUR` et `ETABLISSEMENT_FINANCIER`, coût par mois et minimum vital.
- `03-dettes-design.md` (statut: implemented) : prêts, phases, restants dus, documents.
- `04-placements-design.md` (statut: implemented) : placements, relevés et leur versé saisi.
- `05-tresorerie-design.md` (statut: implemented) : comptes bancaires.
- `06-previsionnel-design.md` (statut: implemented) : plafond de la micro-entreprise saisi avec les taux.
- `07-outils-mcp-finances-design.md` (statut: implemented) : les outils `finances_*` par lesquels tout s'écrit, le skill `finances-doc` et sa PR du toolkit.

Hors de ce dépôt :
- accès Notion par le MCP du plugin officiel ;
- serveurs MCP `finances`, `crm` et `comptabilite` de production déclarés sur le poste, chacun nommé comme son domaine, avec une clé qui porte ces domaines (`docs/PRODUCTION.md`, « Ouvrir un domaine à `agent-os` ») : gestes du propriétaire ;
- dossier du freelance-toolkit sur la branche `feat/finances-app` ;
- réponses du propriétaire que Notion ne porte pas : banque, solde et date de relevé de chaque compte, rapports annuels de chaque placement s'il les a, restant dû daté de chaque prêt, phase accordée ou non par le prêteur, montant à retenir quand les deux bases divergent.

## Files touched

- **À supprimer** : `src/server/assets/encrypt-existing-files.ts`, `src/server/assets/encrypt-existing-files.test.ts`
- **À modifier** : `src/instrumentation.ts` (appel de `encryptExistingFiles` retiré)
- **À modifier** : `src/server/assets/private-files.ts` et son test (exports restés sans appelant après le retrait : `isEncryptedPrivateFile`, `PRIVATE_FILE_HEADER_BYTES`)
- **À modifier** : `src/testing/r2.ts` (`fakeBucket` : branches que seul le test retiré exerçait)
- **À modifier** : `.claude/rules/nextjs/assets.md` (un objet posé en clair dans un dossier privé n'est plus chiffré par personne : un fichier privé n'entre que par l'app ou ses outils)
- **À modifier** : `docs/PRODUCTION.md` (§ Niveaux : événements `private_files:encrypted` et `private_files:encryption_failed` retirés)
- **À modifier** : `.claude/skills/verify/SKILL.md` (ligne de flux des fichiers privés sans `encrypt-existing-files.ts` ni contrôle du second démarrage ; § Image de production sans l'attendu `private_files:encryption_failed`)
- **Hors dépôt, poste** : `~/reprise-finances/` (`reprise.json`, `releve.md`, `fichiers/`), les deux premiers supprimés à la fin
- **Hors dépôt, Notion** : description des bases Budget et Portefeuille, un callout en tête des pages qui portent des chiffres repris
- **Hors dépôt, toolkit** : PR `feat/finances-app` (`07`) fusionnée

## Architecture approach

- **Modèle** : la reprise de `domaine-freelance-comptabilite/06` pour le gel, la fenêtre, le fichier de reprise et le relevé des points à trancher. Écart : rien ne s'écrit par un script, tout passe par les outils de production sur propositions acceptées (cf. Architectural decisions). Les procédures et le contrat d'une proposition sont ceux du skill `finances-doc` et du `.claude/CLAUDE.md` du toolkit (§ Écritures dans l'app), lus sur la branche de sa PR : la reprise les exerce avant leur fusion, un défaut s'y corrige dans la même PR.
- **Calendrier** : le sub-project se joue après la release qui porte 01 à 07, depuis le checkout principal du portfolio. À la clôture de l'epic, ce spec est encore `approved` et le `TODO` de `encrypt-existing-files.ts` en place : les deux sont attendus, la clôture continue. Son diff de code part ensuite sur une branche `refactor/retrait-reprise-fichiers`, par une PR titrée `refactor(assets):` : sans release propre (`docs/PRODUCTION.md` § Convention Commits), il atteint la production avec la release suivante.
- **Prérequis** :
  - les sub-projects 01 à 07 sont en production et les serveurs MCP de production répondent sur le poste (`finances_query` authentifié) ;
  - les tables du schema `finances` de production sont vides, fiches d'essai de `07` supprimées (`docs/PRODUCTION.md`, « Ouvrir un domaine à `agent-os` », point 8) : la session le constate par `finances_query` sur chaque entité avant le premier lot, une fiche présente arrête la reprise ;
  - pour le retrait du module : le dernier démarrage de production et le dernier `just dev` ne journalisent aucun `private_files:`.
- **Gel d'abord** : le propriétaire cesse de tenir Budget et Portefeuille dans Notion, la session écrit « Gelée le AAAA-MM-JJ, lecture seule » dans la description des deux bases, sur son accord. Les bases sont petites : la session les relit en entier juste avant la première écriture et compare chaque valeur au fichier de reprise, un écart y renvoie. Les pages de règles et de simulations (stratégie de prêt, stratégie de versement, trésorerie) restent vivantes : celles qui portent un chiffre repris reçoivent en tête un callout qui renvoie ce chiffre à l'app, daté du gel, sans autre changement.
- **Fenêtre** : de la mise en production au gel, les finances continuent dans Notion et rien ne se saisit dans les écrans de finances. Du gel à la fin des contrôles, aucune écriture hors de la reprise.
- **Lectures Notion** : `notion-query-data-sources` en mode `rows`, toutes les lignes, contenu de page compris. Les formules n'en sortent pas : leur code se lit par `notion-fetch` et se rejoue pour les contrôles. Les pages se lisent pour les prêts, les comptes et les établissements.
- **Fichier de reprise et relevé** (`~/reprise-finances/`, hors de tout dépôt) : `reprise.json` porte chaque fiche à écrire, sa source Notion et les valeurs Notion à comparer ; `releve.md` liste les points à trancher, chacun avec ses valeurs en cause. Le propriétaire tranche chaque point avant le lot qu'il concerne. Aucune date ni aucun montant ne s'invente : une valeur obligatoire que ni Notion, ni un document, ni le propriétaire ne donne laisse sa fiche hors de la reprise, listée au relevé.
- **Correspondances**, base Budget : chaque ligne reçoit une seule destination.

| Source Notion | App |
|---|---|
| `Name`, `Amount`, contenu de la page | dépense : nom, montant, notes (200 caractères au plus, le surplus au relevé) |
| `Frequency` | fréquence : `Monthly` → `MENSUEL`, `Quarterly` → `TRIMESTRIEL`, `Annual` → `ANNUEL`, `Weekly` → `HEBDOMADAIRE`, `Biannual` → `SEMESTRIEL` ; `Lifetime` passe au relevé (achat unique, hors budget) |
| `First Payment`, `End Subcription Date` | premier prélèvement et fin, laissés vides quand la ligne n'en porte pas |
| `Subscription Type` : usage | `Business` → `PRO`, sinon `PERSO` ; `Business` avec `Personal` passe au relevé, une dépense étant perso ou pro |
| `Subscription Type` : nature | `Insurance` → `ASSURANCE`, `House` → `LOGEMENT`, `Entertainment` et `Sport` → `LOISIRS` ; les autres étiquettes ne disent pas la nature : la session propose la catégorie d'après le nom, le propriétaire la valide au relevé |
| `Subscription Type` : `Non-recurring` | sans effet : la ligne porte une fréquence et se reprend comme une dépense ordinaire (`02`) |
| `URL` | entreprise liée de type `FOURNISSEUR` (cf. Entreprises) |
| Ligne `Invest` | pas une dépense : son montant est le versement mensuel du placement de même titre, le jour de son `First Payment` le jour de versement ; le rapprochement des deux lignes se valide au relevé |
| Ligne dont le montant est la mensualité ou l'assurance d'un prêt | pas une dépense : ces montants viennent des phases du prêt et servent au contrôle |
| Formules (`Monthly Cost`, `Annual Cost`, `Next Charge`, etc.) | non reprises : recalculées par l'app, rejouées pour les contrôles |

- **Correspondances**, base Portefeuille :

| Source Notion | App |
|---|---|
| `Actif`, `Véhicule` | placement : nom, support ; un support vide passe au relevé, le champ étant obligatoire |
| `Catégorie` | `Actions` → `ACTIONS`, `Crypto` → `CRYPTO`, `Épargne sécurité` → `EPARGNE`, `Retraite` → `RETRAITE`, `Matières premières` → `OR` quand le placement est de l'or, au relevé sinon |
| `Statut` | `En cours` → `EN_COURS`, `En pause` → `EN_PAUSE` ; `Terminé` → `EN_PAUSE` sans versement quand le placement garde une valeur, `CLOTURE` quand il est soldé, proposé au relevé ; `À acheter` passe au relevé |
| `% Cible` (fraction) | part cible en pourcentage entier, sur les seuls placements investis ; une part non entière passe au relevé |
| `DCA Mensuel (€)` | versement mensuel, son jour venant de la ligne `Invest` du Budget, sinon du propriétaire |
| `Valeur (€)`, `Dernière MAJ` | un relevé du placement à cette date |
| Établissement (titre, page de stratégie, sinon le propriétaire) | entreprise de type `ETABLISSEMENT_FINANCIER` |
| Formules et totaux | non repris : servent aux contrôles |

- **Relevés d'un placement** : un relevé par date connue, écrits du plus ancien au plus récent : la valeur Notion à sa « Dernière MAJ » et chaque valeur de fin d'année que le propriétaire fournit. Le versé (`paidIn`) ne s'écrit que lu sur un rapport ou donné par le propriétaire, jamais sur le plus ancien relevé ; absent, le gain de la période reste inconnu (`04`).
- **Prêts** (pages de stratégie, documents de prêt, réponses du propriétaire) :
  - champs : nom, type (`IMMOBILIER`, `CONSOMMATION`, `ENTRE_PROCHES`), sens, capital, début et jour de prélèvement lus sur l'offre de prêt, sinon donnés par le propriétaire ; taux, mensualité hors assurance et assurance de l'amortissement en cours ; restant dû daté donné par le propriétaire ;
  - `finances_create` écrit le prêt avec une phase d'amortissement sans fin depuis son début et son premier restant dû (`03`). Un prêt en différé ou suspendu au jour de la reprise se crée aux conditions de l'amortissement à reprendre, puis reçoit sa phase `DIFFERE` ou `SUSPENSION` par `loan-phase` ;
  - un palier prévu au contrat devient une phase d'amortissement à venir, sans fin, les paliers écrits dans l'ordre des dates : seuls un différé et une suspension portent une fin. La date d'un palier que la source ne donne qu'en rang d'échéance se calcule depuis la première échéance et se valide au relevé ;
  - une phase que la source annonce sans accord du prêteur ne se reprend pas : elle reste dans Notion avec ses simulations ;
  - le restant dû au 31 décembre de l'année précédente, quand le propriétaire le donne, s'écrit en second restant dû : sans lui, « Remboursé dans l'année » part du capital (`03`) ;
  - un prêt dont la contrepartie est une personne prend `ENTRE_PROCHES` et `counterpartyName`, sans entreprise ; sans échéancier, son taux vaut 0, sa mensualité celle de sa ligne du Budget, son jour de prélèvement se demande ;
  - un prêt sans restant dû daté ne se crée pas.
- **Placements** : la reprise prend la dernière valeur du Portefeuille à sa date, sans attendre la fin d'année (décision du propriétaire du 2026-12-26). La valeur au 31 décembre s'ajoute ensuite par un relevé de plus, au fil de l'app ou de l'assistant.
- **Comptes** : un compte par rôle que la page de comptabilité décrit (`PRO`, `PERSO`, `PROVISION`), au solde et à la date que le propriétaire donne ; sans solde, le compte ne se crée pas. Un livret se reprend une seule fois : compte de type `PROVISION` s'il reçoit la provision d'impôt, placement sinon ; présent des deux côtés, il passe au relevé.
- **Entreprises** : `crm_search` avant toute création (`.claude/CLAUDE.md` du toolkit, « Résoudre une recherche »). Un établissement manquant se crée par `crm_create` : `name`, `slug` tiré du nom, `types` (`ETABLISSEMENT_FINANCIER`, ou `FOURNISSEUR` pour la dépense dont la ligne porte une `URL`), `websiteUrl`, `details` à `null` pour ne pas poser le gabarit de prospection ; un `slug` déjà pris passe au relevé. Son logo se récupère par `crm_fetch_company_logo`, un échec se note au relevé sans bloquer. Une entreprise déjà au CRM se réutilise telle quelle.
- **Plafond de la micro-entreprise** (`06`) : écrit par `comptabilite_update` (`microCeiling`) sur le premier taux en vigueur de chaque année dont le plafond change, l'année de début d'activité au prorata ; la valeur légale se relit sur service-public le jour de la reprise, le propriétaire valide chaque valeur au relevé.
- **Ordre et lots** : entreprises, comptes, dépenses, prêts puis leurs phases et restants dus, placements puis leurs relevés, plafond, fichiers. Une proposition par lot d'une dizaine d'écritures au plus, d'une seule entité, détail d'abord dans le fil (`.claude/CLAUDE.md` du toolkit, « Proposition d'écriture ») ; la récupération d'un logo compte pour une écriture, soit cinq entreprises et leurs logos par lot ; trois suppressions au plus par proposition, chacune portant sa ligne dans la question. Après chaque lot, la session relit les fiches écrites et les compare au fichier de reprise avant le lot suivant. Une erreur d'outil se traite selon la rule (« Erreur d'un outil après Accepter »).
- **Corrections** : une fiche fausse se corrige par `finances_update` ou se supprime par `finances_delete`, sur proposition, avant le lot des fichiers. Ensuite, un prêt qui porte un document et un relevé qui porte un rapport ne se suppriment plus qu'à l'écran (`07`).
- **Fichiers** : les documents de prêt et les rapports annuels que le propriétaire range dans `~/reprise-finances/fichiers/` se déposent par `finances_upload`, une ligne de proposition par dépôt, une fois les contrôles passés. Un fichier au-delà du plafond de l'outil se dépose à l'écran.
- **Contrôles**, chaque écart passant au relevé avec ses deux valeurs et sa raison :
  - chaque ligne de Budget a une destination et une seule, les comptes par destination retombent sur le nombre de lignes ;
  - chaque fiche relue égale son entrée du fichier de reprise ;
  - coût par mois de chaque dépense lu par `finances_fetch` contre la formule Notion rejouée, pour les lignes mensuelles, trimestrielles et annuelles ; une ligne hebdomadaire ou semestrielle suit la règle de l'app (`02`), son écart avec Notion se note sans se trancher ;
  - minimum vital : la session le calcule par la règle de l'app (`02`, `03` : coûts par an des dépenses reprises et mensualités des prêts, divisés par 12 et arrondis une fois) depuis les montants Notion ; le propriétaire lit l'indicateur de Budget, vue Tout, aucun outil ne le rendant (`07`) ; les deux chiffres sont égaux. La somme des `Monthly Cost` hors `Invest`, arrondis ligne à ligne, et le chiffre que la page de trésorerie écrit se comparent pour information ;
  - mensualité et assurance de la phase du jour de chaque prêt, sommées, contre les lignes de prêt du Budget ;
  - versement mensuel de chaque placement contre sa ligne `Invest` et son `DCA Mensuel (€)` ;
  - relevé daté « Dernière MAJ » de chaque placement contre sa `Valeur (€)`, part cible contre son `% Cible` ; le total des parts se lit pour information, l'app ne l'imposant pas.
- **Retrait de la reprise provisoire des fichiers** (`01`, ADR-029) : `encryptExistingFiles`, son test, son appel dans `register()` et ce qu'ils étaient seuls à employer disparaissent une fois le prérequis tenu. La lecture stricte ne change pas : un objet privé en clair reste refusé, et plus rien ne le chiffre après coup. Il se vérifie en dev, puis en production à la release qui le porte.
- **Fin** : PR `feat/finances-app` du toolkit fusionnée, `reprise.json` et `releve.md` supprimés du poste.

## Acceptance criteria

### Scénario 1 : relevé avant toute écriture
**GIVEN** les deux bases gelées et relues
**WHEN** la session a lu Notion et écrit `reprise.json` et `releve.md`
**THEN** chaque ligne de Budget porte une seule destination (dépense, prêt, placement, non reprise avec sa raison) et chaque ligne de Portefeuille un placement ou sa raison
**AND** aucun outil d'écriture n'a été appelé

### Scénario 2 : lot accepté
**GIVEN** le lot des comptes, sans point ouvert au relevé
**WHEN** la session propose de créer « Compte pro » chez Globex Banque (solde 4 200 € au 2027-02-01) et le propriétaire accepte
**THEN** `finances_fetch` rend le compte aux valeurs du fichier de reprise

### Scénario 3 : lot refusé
**GIVEN** la même proposition
**WHEN** le propriétaire refuse
**THEN** aucun compte n'existe et la session répond « Rien n'a été écrit »

### Scénario 4 : un montant saisi une seule fois
**GIVEN** une ligne Budget « PEA Acme » étiquetée `Invest`, 500 € par mois depuis un 5 du mois, et une ligne Portefeuille « PEA Acme » au `DCA Mensuel (€)` de 500 €
**WHEN** la reprise est écrite
**THEN** aucune dépense « PEA Acme » n'existe et le placement « PEA Acme » porte 500 € par mois le 5
**AND** la vue Versements du Budget l'affiche

### Scénario 5 : prêt à palier
**GIVEN** un prêt immobilier chez Globex Banque (200 000 € depuis le 2024-06-05, prélèvement le 5, taux 3,45, mensualité 980 €, assurance 40 €, restant dû 187 500 € au 2027-02-05) dont le contrat porte la mensualité à 1 150 € le 2029-06-05
**WHEN** la session crée le prêt puis sa phase d'amortissement du 2029-06-05, sans fin, le 2027-03-15
**THEN** `finances_fetch` rend deux phases, la première arrêtée au 2029-06-04
**AND** la mensualité du moment vaut 1 020 €

### Scénario 6 : contrôles de la session
**GIVEN** la reprise écrite, avant le lot des fichiers
**WHEN** la session relit chaque fiche
**THEN** chaque coût par mois, chaque relevé daté « Dernière MAJ » et chaque part cible égale sa valeur Notion
**AND** chaque écart figure au relevé avec ses deux valeurs et sa raison

### Scénario 7 : minimum vital lu à l'écran
**GIVEN** le minimum vital calculé par la session depuis les montants Notion, noté au relevé
**WHEN** le propriétaire ouvre Budget, vue Tout, en production
**THEN** l'indicateur affiche ce chiffre

### Scénario 8 : tables non vides
**GIVEN** une dépense présente en production avant le premier lot
**WHEN** la session lit chaque entité par `finances_query`
**THEN** elle s'arrête et nomme la fiche, sans rien écrire

### Scénario 9 : gel
**GIVEN** la reprise contrôlée
**WHEN** le propriétaire ouvre les bases Budget et Portefeuille
**THEN** leur description les dit gelées, avec la date

### Scénario 10 : reprise provisoire retirée
**GIVEN** un dernier démarrage de production et un dernier `just dev` sans aucun `private_files:` au log
**WHEN** l'app tourne en dev depuis la branche sans `encryptExistingFiles`
**THEN** une facture, une facture d'achat, une pièce contractuelle et le PDF d'un CRA s'ouvrent, l'objet brut d'un fichier déposé porte la marque `TGPF`
**AND** un objet privé en clair reste refusé à la lecture

## Edge cases

- **Montants divergents entre Budget et Portefeuille** pour un même versement : au relevé, le propriétaire donne le montant retenu.
- **Versement décrit comme une fourchette** par une page : le placement n'en porte qu'un, celui que le propriétaire retient.
- **Ligne sans `First Payment`** : dépense reprise sans premier prélèvement, son prochain prélèvement reste vide.
- **Coût annuel au demi-centime exact** : Notion et l'app peuvent l'arrondir autrement, écart accepté au relevé.
- **Phase sans mensualité en cours au jour de la reprise** : les mensualités de l'app diffèrent des lignes du Budget, restées à la mensualité pleine ; l'écart se note avec sa raison.
- **Date de prêt connue au mois seulement** : le jour se lit sur l'offre de prêt ou se demande, il ne se complète pas.
- **Charge citée par une page et absente de la base Budget** : listée au relevé, le propriétaire décide d'en faire une dépense.
- **Rapport annuel sans versements lisibles** : relevé écrit sans versé, complété ensuite.
- **Relevé plus ancien retrouvé après la reprise** : il s'ajoute par l'écran ou l'assistant, hors de ce sub-project.
- **Reprise interrompue entre deux lots** : la session relit les fiches écrites, les rapproche du fichier de reprise par leur libellé et reprend au premier lot non écrit.
- **Fichier privé en clair apparu après le retrait** (branche antérieure à `01`, objet copié à la main) : refusé à la lecture, il se redépose par l'app.

## Architectural decisions

### Décision : écriture de la reprise

**Options envisagées :**
- **A. Script jetable par Prisma**, validé par les schémas des formulaires, joué dans une base locale à part puis chargé en production par dump, comme la reprise de la comptabilité.
- **B. Par les outils `finances_*`, `crm_*` et `comptabilite_*` de production**, lot par lot sur propositions acceptées.

**Choix : B**

**Rationale :**
- Aucune garde du domaine n'est à contourner : la comptabilité devait écrire des périodes antérieures à son régime, ici chaque fiche passe les règles des formulaires.
- Le volume est celui d'une saisie : quelques dizaines de fiches, sans relation à résoudre en masse.
- Les établissements et les fournisseurs se créent dans la table des entreprises du CRM, déjà remplie en production : un chargement par dump ne la fusionne pas.
- Ni script ni donnée réelle ne transitent par le dépôt ou par une base de dev.
- Sans transaction ni simulation : le relevé tranché avant chaque lot, la relecture après chaque lot et des tables vides au départ en tiennent lieu.

### Décision : fournisseur d'une dépense

**Options envisagées :**
- **A. Une entreprise par dépense dont la ligne Notion porte une `URL`**, créée au CRM avec son logo.
- **B. Dépenses reprises sans entreprise**, liées ensuite à la main.

**Choix : A**

**Rationale :**
- Le Budget se lit par les logos, dans Notion comme dans la maquette (`02`).
- Ces entreprises rejoignent la liste Entreprises du CRM, où le filtre par type les isole.

### Décision : historique d'un prêt

**Options envisagées :**
- **A. Situation du jour et phases à venir** : restant dû daté, amortissement en cours, paliers du contrat, différé ou suspension accordés.
- **B. Historique complet** : chaque palier passé depuis le premier jour.

**Choix : A**

**Rationale :**
- L'app déduit la suite du dernier restant dû relevé (`03`) : les phases passées ne changent ni la date de fin ni le minimum vital.
- Les sources ne datent pas les paliers passés.
