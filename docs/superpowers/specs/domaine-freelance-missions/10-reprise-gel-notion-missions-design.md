---
feature: "Feature 5 : Domaine freelance Missions"
subproject: "reprise-gel-notion-missions"
goal: "Reprendre dans l'app le suivi de mission tenu dans Notion et le Drive (phases, pièces, CRA, chantiers), le charger en production sans toucher au CRM, geler les bases Notion du suivi et retirer leur version du toolkit."
status: "draft"
complexity: "L"
tdd_scope: "none"
execution: "inline"
model: "opus"
effort: "high"
depends_on: ["01-phases-cra-donnees-design.md", "02-chantiers-donnees-design.md", "05-onglet-cra-design.md", "08-bascule-commandes-missions-design.md", "09-jobs-missions-design.md"]
date: "2026-12-09"
---

# Reprise du suivi de mission Notion et gel

## Scope

Couvre :
- **Gel** des bases Notion du suivi de mission : les deux bases Chantiers, la base des CRA et les pages Missions des deux clients ;
- **Reprise des deux clients**, l'actif et l'archivé : phases, pièces contractuelles, outils du client, CRA avec leurs relevés, chantiers avec leurs éléments et leurs fichiers de livrable ;
- **Fusion** de l'opportunité en double du client archivé, geste fait dans l'admin ;
- **Chargement en production** des seules tables missions et de leurs fichiers ;
- **Toolkit** : sa version Notion du suivi retirée (branche et dossier `notion`).

Exclut :
- la facturation (Feature 6) et le CRM (reprise finale du sub-project `agents-internes/09`) ;
- les pages Notion hors du suivi (équipe, cibles, projets, documentations, négociation) ;
- toute synchronisation continue avec Notion.

### État livré

À la fin de ce sub-project, on peut :
- ouvrir en production la page de chaque mission reprise et y retrouver ses phases, ses pièces, ses chantiers et ses CRA, aux comptes du fichier de reprise ;
- exporter le PDF d'un CRA repris, avec ses relevés ;
- constater que le CRM de production n'a pas changé ;
- vérifier que les bases Notion du suivi sont verrouillées et que le toolkit n'a plus ni branche ni dossier `notion`.

## Dependencies

- `01-phases-cra-donnees-design.md` (statut: draft) : modèles et schémas des phases, pièces, CRA, outils du client ; clés et dépôt des fichiers (`contractDocumentKey`, `activityReportDocumentKey`, `putMissionFile`).
- `02-chantiers-donnees-design.md` (statut: draft) : modèles et schémas des chantiers et de leurs éléments ; `deliverableFileKey`.
- `05-onglet-cra-design.md` (statut: draft) : gabarit du contenu d'un CRA et titres de semaine (`weekHeading`).
- `08-bascule-commandes-missions-design.md` (statut: draft) : commandes de mission sur l'app, branche et dossier `notion` du toolkit que ce sub-project retire.
- `09-jobs-missions-design.md` (statut: draft) : menu des semaines à écrire du CRA (`craWeeksToWrite`), que les contrôles de la reprise relisent.

Hors de ce dépôt :
- la reprise finale du CRM (`agents-internes/09`) est jouée avant. Elle vide puis recharge opportunités et personnes, donc leurs identifiants, auxquels les missions se rattachent ;
- accès Notion par le MCP du plugin officiel, accès au Drive par son connecteur ;
- gestes du propriétaire : SSH au VPS et au conteneur de la base de production, Wrangler pour les buckets R2.

## Files touched

- **À créer puis supprimer** : `scripts/reprise-missions/index.ts`, `scripts/reprise-missions/import-file.ts`, `scripts/reprise-missions/write.ts`, `scripts/reprise-missions/tsconfig.tsx.json` (bâtis sur le script du `domaine-freelance-crm/20`, `git show 01297f4^:scripts/reprise-notion/<fichier>`)
- **À modifier puis rétablir** : `Justfile` (recette `reprise-missions` le temps du sub-project)
- **Hors dépôt, toolkit** : `index.yaml` (pages Missions, bases Chantiers et CRA annotées gelées ; entrée du skill de CRA du client retirée), `.claude/CLAUDE.md` (dernières mentions de la version Notion du suivi), branche `notion` (locale et distante) et dossier voisin `freelance-toolkit-notion` retirés

## Architecture approach

- **Modèle** : la reprise du `domaine-freelance-crm/20` et sa reprise finale `agents-internes/09`. Une session Claude lit Notion et le Drive, puis écrit un fichier JSON et un relevé des points à trancher, hors de tout dépôt (`~/reprise-missions/`). Un script jetable valide le fichier par les schémas des formulaires et l'écrit en une transaction. La simulation est le mode par défaut. Le script refuse toute base autre que `localhost` / `portfolio_dev`. Ce spec n'en dit que les écarts.
- **Prérequis** :
  - les sub-projects 01 à 09 sont déployés en production ;
  - la reprise finale du CRM est jouée, ce que la première étape du plan constate (case de la reprise cochée et datée, script et recette retirés, bases CRM annotées gelées dans le toolkit) ;
  - les tables missions de production sont vides : la mission d'essai du 08 a été supprimée.
- **Gel d'abord** :
  - le propriétaire cesse de tenir son suivi dans Notion, donc dans le dossier `notion` du toolkit ;
  - il ajoute la propriété « Dernière modification » aux deux bases Chantiers et à la base des CRA, qui ne l'ont pas ;
  - il verrouille ces trois bases et les deux pages Missions ;
  - comme au `agents-internes/09`, le compte et la plus récente modification de chaque base sont relevés avant l'export, après l'export, puis avant `--write`. Un écart renvoie à l'export.
- **Quota Notion** : ces relevés passent par le mode `sql` de `notion-query-data-sources`, une requête par base, au quota partagé par tout l'espace de travail (`agents-internes/09` § Lecture de Notion). Deux relevés sont espacés d'une heure au moins. Quota atteint : arrêt, attente de son rétablissement, reprise à la requête interrompue, jamais un relevé estimé ou recopié d'un relevé précédent.
- **Fenêtre** : du gel au chargement, aucune écriture de mission dans l'admin de production, ni à la main ni par un job, car le chargement exige des tables vides. Le script se développe et s'essaie sur un fichier fictif avant le gel, hors de la fenêtre. Le suivi reprend dans l'app une fois le chargement fait. Une fin de semaine suffit.
- **Fusion du client archivé** (décision du propriétaire du 2026-12-09) : ses deux opportunités acceptées décrivent deux périodes d'une même relation. Avant la copie de la production, le propriétaire revoit la première dans l'admin (titre, période, rythme) et supprime la seconde. Une seule mission porte alors les deux phases et tous les chantiers, y compris ceux que Notion rattache aux deux périodes.
- **Production recopiée en dev** (procédure du `agents-internes/09`, Task 4), après la fusion : la reprise s'écrit sur les identifiants de production des opportunités, entreprises et contacts. La session les lit par les outils `crm_*` de production, en lecture seule.
- **Lectures** :
  - **Notion** : `notion-query-data-sources` en mode `view` pour les propriétés (hors quota), en mode `sql` pour la date de création des pages Chantiers que `view` ne rend pas (une requête par base Chantiers, au quota ci-dessus), `notion-fetch` pour les corps de page ;
  - **Drive** : la session en lit les métadonnées par son connecteur et dresse la liste des fichiers à reprendre. Le connecteur rend un contenu en base64 dans le contexte, intenable pour une présentation de 10 Mio. Le propriétaire télécharge donc les fichiers de la liste dans `~/reprise-missions/fichiers/` et la session contrôle chacun par sa taille contre les métadonnées du Drive ;
  - **conversions** (Google Docs et `.docx`) : faites en PDF par le propriétaire au téléchargement, seuls formats d'une pièce et d'un relevé (`MISSION_DOCUMENT_EXTENSIONS`). D'une pièce en double (PDF et Doc), le PDF est gardé. Un `.docx` qui double une pièce déjà en PDF se tranche au relevé ;
  - **captures téléversées dans Notion** : non reprises, leurs adresses expirent et le Drive en garde l'original.
- **Correspondances** :

| Source | App |
|---|---|
| Callout d'une période sous son titre « Mission `<n>` » de la page Missions | `MissionPhase` : libellé, début, fin, TJM, cocontractant (l'ESN d'une régie, le client en direct). Jours vendus et libellé définitif donnés par le propriétaire au relevé, Notion ne les portant pas. Pour une phase sans pièce reconnue, le relevé propose : déposer la pièce retrouvée, enregistrer une pièce sans fichier à la date réelle de l'accord, ou laisser la phase « À signer » |
| Contrat, contrat-cadre, NDA, feuille de mission du Drive | `ContractDocument` de l'entreprise signataire : nature, référence et date de signature tirées du callout ou du nom, nature tranchée au relevé ; pièce de sa phase (`documentId`) quand elle se reconnaît |
| Outils des relevés d'un client | `CompanyTool` de l'entreprise dont les CRA attendent ce relevé, tranchée au relevé. C'est le client quand le relevé de temps vient d'un outil du freelance : la liste dit quels documents chaque CRA attend |
| Ligne de la base des CRA (client actif) | `ActivityReport` : mois, jours travaillés, date d'envoi, phase qui couvre le mois |
| Corps d'un CRA | `content` au gabarit du 05 : la ligne « Récap » sous « 🗓️ Présence », chaque « Semaine N » sous « 📅 Prestations réalisées » au titre de `weekHeading`, puis « 📈 Avancement » et « 🙋 Points & besoins ». Les sections des relevés deviennent des documents |
| Capture mensuelle d'un outil dans le Drive | `ActivityReportDocument` du CRA de son mois, relié à son outil |
| Destinataires des CRA (liste du skill du client sur la branche `notion`) | `recipients`, personnes du CRM ; une personne absente se crée dans l'admin de production avant la copie |
| Mois facturé du client archivé, sans CRA dans Notion | `ActivityReport` envoyé (décision du propriétaire du 2026-12-09) : jours tirés des heures de la facture du mois (base Facturation), à 7 heures par jour comme le callout de sa phase, arrondis au demi-jour le plus proche, chaque arrondi au relevé ; date d'envoi à la date de la facture ; contenu réduit au gabarit et à sa ligne « Récap » ; relevé de temps PDF du mois en document |
| Chantier | `Workstream` : titre, statut, priorité et types aux mêmes libellés, estimation, `takenOn` à la date de demande, sinon à la date de création de la page |
| Corps : Contexte, Ressources, sections libres, callouts | `details` sous leurs titres ; tâches récurrentes sous « 🔁 Activités récurrentes » ; placeholder `<…>` omis |
| Corps : cases à cocher | `WorkstreamTask` : sous-titre en `group`, case imbriquée aplatie avec sa case parente en `group`. Une case cochée prend la date de la note qui l'annonce, à défaut la date de dernière modification de la page |
| Corps : livrables 📌 🔄 ⏸️ ✅ | `WorkstreamDeliverable` : `PREVU`, `EN_COURS`, `EN_PAUSE`, `FAIT`. Un lien devient `url`, un fichier du Drive devient un fichier de livrable sur le chantier désigné au relevé. `statusChangedOn` prend la date de dernière modification de la page |
| Corps : points ouverts « (depuis JJ/MM/AAAA) » | `WorkstreamOpenPoint`, `openedOn` à cette date, à défaut `takenOn` |
| Corps : notes datées (trois formats de date relevés) | `WorkstreamNote` ; une note sans date passe au relevé |
| Mention d'un autre chantier de la même mission | `WorkstreamLink` |

- **Règles de reprise** :
  - aucune date n'est inventée : une date absente prend la date réelle la plus proche qu'indique le tableau, jamais celle de la reprise ;
  - un chantier « Fait » qui garde des cases ouvertes, des livrables non faits ou des points ouverts est listé au relevé, où le propriétaire tranche chantier par chantier. Trois réponses sont possibles : « garder », par défaut et tel quel ; « solder », où les cases se cochent, les livrables passent `FAIT` et les points se résolvent (résolution « Soldé à la reprise »), à la date de dernière modification de la page ; « retirer l'élément » ;  - le Google Doc d'un CRA n'est pas repris : l'app génère le PDF depuis le contenu et les relevés (ADR-028), le Drive garde la version envoyée.
- **Script** (`scripts/reprise-missions/`, recette `reprise-missions` du `Justfile`, lancé comme au `20` par `tsx` et son tsconfig) :
  - **validation** : chaque fiche passe par le schéma de son formulaire (`missionPhaseInputSchema`, `contractDocumentInputSchema`, `companyToolsInputSchema`, `activityReportInputSchema`, `activityReportRecipientsSchema`, `workstreamInputSchema`, `taskInputSchema`, `deliverableInputSchema`, `openPointInputSchema`, `openPointResolutionSchema`, `noteInputSchema`). Le schéma d'import les étend de ce que l'admin pose seul : `doneOn`, `statusChangedOn`, `resolvedOn`, chemin local d'un fichier. Chaque référence résout une clé du fichier ou un identifiant présent dans la base. Les fichiers sont contrôlés en extension et en taille, aux plafonds des 01 (8 Mo pour une pièce ou un relevé) et 02 (32 Mio pour un livrable) ;
  - **simulation** : toute l'écriture se joue dans sa transaction, les comptes y sont relus, puis tout est annulé. Aucun fichier n'est déposé ;
  - **`--write`** : refuse si une table missions contient une ligne ou si le bucket n'est pas celui de dev. Il dépose les fichiers par `putMissionFile` sous les clés des 01 et 02, puis écrit en une transaction. Si elle échoue, les objets déposés sont retirés.
- **Chargement en production** :
  - **contrôle** : les tables missions de production sont toujours vides (comptes notés au relevé) et le préfixe `freelance/missions/` de `portfolio-admin` aussi ;
  - **dump** : `pg_dump --data-only` des seules tables missions de dev (`ContractDocument`, `MissionPhase`, `CompanyTool`, `ActivityReport`, sa table de destinataires, `ActivityReportDocument`, `Workstream` et ses cinq tables d'éléments). Les noms Prisma ont une casse mixte : chaque `-t` les cite entre guillemets doubles (`freelance."Workstream"`) ;
  - **chargement** : `pg_restore --data-only --single-transaction` en production, avant les fichiers. Une clé étrangère absente annule tout et aucun objet n'est alors copié ;
  - **fichiers** : objets `freelance/missions/` copiés de `portfolio-admin-dev` vers `portfolio-admin` après le chargement et relus par hash ;
  - **retour arrière** : un chargement reconnu faux avant la reprise du suivi dans l'app s'annule par un `TRUNCATE` de toutes les tables missions en une seule instruction, sans `CASCADE`, puis par le retrait des objets du préfixe `freelance/missions/`. Il n'est permis que si le contrôle d'avant chargement a noté des tables vides et si les comptes de production sont encore ceux du dump ; sinon il effacerait des saisies et la correction passe par l'admin ;
  - aucun redéploiement : les lectures de l'admin ne passent par aucun cache.
- **Contrôles** :
  - en dev puis en production : comptes par modèle égaux à ceux du fichier ;
  - les deux pages de mission relues : phases, jours consommés égaux à la somme des CRA, pièces, chantiers ;
  - PDF d'un CRA par client exporté avec ses relevés ;
  - menu du CRA (09) : aucune semaine pour la mission archivée, seulement les semaines non écrites de la mission active ;
  - en production, une fiche du CRM modifiée après la copie garde sa modification.
- **Toolkit**, après la validation en production :
  - branche et dossier `notion` retirés comme au `agents-internes/09`, Task 7 : ce sont ceux que le 08 a recréés pour le suivi de mission, ceux du CRM étant déjà retirés ;
  - `index.yaml` : entrées du suivi gardées, annotées gelées et en lecture seule ; entrée qui cite le skill de CRA propre au client actif (supprimé par le 08) retirée ;
  - dernières mentions de la version Notion du suivi retirées du `CLAUDE.md` ;
  - commit et PR selon la convention du toolkit (propriétaire).
- **Données personnelles**, faits transmis à la session qui tient le registre (Traitement 7, finalité étendue aux missions par le 01) : destinataires des CRA repris à leur date ; bases Notion du suivi gelées et gardées.
- **Retrait** : script, recette, `~/reprise-missions/` et dumps supprimés en fin de sub-project. Le dépôt n'en garde que l'historique git.

## Acceptance criteria

### Scénario 1 : gel avant l'export
**GIVEN** les bases Chantiers et CRA ouvertes, munies de « Dernière modification »
**WHEN** le propriétaire les verrouille avec les pages Missions
**THEN** le compte et la plus récente modification de chaque base, relevés avant l'export, après l'export puis avant `--write`, sont identiques

### Scénario 2 : la simulation arrête une fiche invalide
**GIVEN** un fichier d'essai où un chantier fictif « Refonte du moteur de recherche » de la mission Acme n'a aucun type
**WHEN** le script tourne en simulation
**THEN** le rapport nomme la clé du chantier et le champ refusé et `--write` refuse tant que l'erreur reste

### Scénario 3 : CRA d'une mission via une ESN
**GIVEN** une ligne de CRA fictive de mars 2027 pour Acme via Globex : 19,5 jours, envoyée le 2027-04-01, deux captures d'outils et un corps à « Semaine 9 » et « Semaine 10 »
**WHEN** le script écrit (`--write`)
**THEN** le CRA de mars porte 19,5 jours, la date d'envoi, la phase qui couvre mars, le gabarit du 05 avec « ## Semaine 9 : 01 au 05/03 » et un relevé par outil
**AND** son PDF s'exporte avec les deux relevés

### Scénario 4 : client sans CRA
**GIVEN** une mission fictive Initech terminée, sans CRA dans Notion, une facture et un relevé de temps PDF par mois
**WHEN** le script écrit
**THEN** chaque mois facturé a un CRA envoyé à la date de sa facture, aux jours de la facture, avec son relevé
**AND** le menu du CRA de la mission ne propose aucune semaine

### Scénario 5 : chargement sans toucher au CRM
**GIVEN** les tables missions de production vides et une fiche entreprise modifiée en production après la copie
**WHEN** le dump des tables missions y est chargé et les fichiers copiés
**THEN** les deux pages de mission de production montrent les comptes contrôlés en dev
**AND** la fiche entreprise garde sa modification

### Scénario 6 : toolkit sans version Notion
**GIVEN** la reprise validée en production
**WHEN** la branche et le dossier `notion` sont retirés
**THEN** `git worktree list` et `git branch -a` du toolkit ne les montrent plus et `index.yaml` annote les bases du suivi gelées

### Scénario 7 : script retiré
**GIVEN** la reprise terminée
**WHEN** le sub-project se clôt
**THEN** `scripts/reprise-missions/` et la recette `reprise-missions` n'existent plus dans le dépôt

## Edge cases

- **Semaine à cheval sur deux mois dans un CRA Notion** : chaque CRA garde son texte sous le titre de ses seuls jours (règle du 05). Une semaine qu'un seul des deux CRA porte reste absente de l'autre, déjà envoyé.
- **Heures d'un mois qui ne tombent pas sur un demi-jour** : arrondies au plus proche, l'écart listé au relevé. Un total au-delà des jours vendus de la phase s'y signale aussi.
- **Mois partagé entre deux phases** (trou ou changement de phase dans le mois) : un CRA n'a qu'une phase, le propriétaire la choisit au relevé.
- **Chantier sans priorité, sans type ou sans date** : priorité et type au relevé, date par la règle du tableau.
- **Capture absente pour un mois** : le CRA est repris sans ce relevé, que l'écran montre « manquant ».
- **Destinataire absent du CRM** : la personne se crée dans l'admin de production avant la copie, sinon le CRA est repris sans elle et le relevé le dit.
- **Écriture de mission en production pendant la fenêtre** : le contrôle d'avant chargement échoue. La fiche est retirée ou la reprise se refait sur une nouvelle copie.
- **Opportunité acceptée sans suivi dans Notion** (ancienne mission salariée via une ESN) : rien n'est repris, elle reste une opportunité acceptée sans phase.

## Architectural decisions

### Décision : transfert vers la production

**Options envisagées :**
- **A. Tables missions seules** : production recopiée en dev, reprise écrite et relue en dev, puis seules les tables missions (vides en production) et leurs fichiers partent. Le CRM de production n'est pas touché.
- **B. Dump complet, comme au `agents-internes/09`** : toute la base de dev remplace la production. Il faut geler toute écriture dans l'admin, CRM compris, entre la copie et le chargement.
- **C. Outils `missions_*` en production** : ni script ni dump, mais des centaines d'appels sous proposition et les pièces comme tous les fichiers à déposer à la main, le MCP n'en gérant pas.

**Choix : A** (décision du propriétaire du 2026-12-09)

**Rationale :**
- Les tables missions sont neuves et vides en production et le CRM y vit déjà : seules elles ont à partir.
- La copie de dev garde les identifiants de production, donc chaque rattachement se vérifie avant l'envoi.

### Décision : périodes du client archivé

**Options envisagées :**
- **A. Une mission, deux phases** : l'opportunité en double se fond dans la première et chantiers et CRA se rattachent à une seule mission.
- **B. Deux missions** : chaque opportunité garde sa phase et un chantier porté par les deux périodes doit en choisir une.

**Choix : A** (décision du propriétaire du 2026-12-09)

**Rationale :**
- Dans l'app, un renouvellement chez le même client est une phase, pas une nouvelle opportunité. Le double vient de Notion, qui appelait « Mission » chaque période.
- Les chantiers à cheval sur les deux périodes restent entiers.

### Décision : CRA du client archivé

**Options envisagées :**
- **A. CRA envoyés depuis les relevés** : un CRA par mois facturé, avec les jours de la facture et le relevé de temps.
- **B. Aucun CRA** : les phases restent à zéro jour consommé et le menu du CRA (09) liste toutes les semaines de la mission comme à écrire.

**Choix : A** (décision du propriétaire du 2026-12-09)

**Rationale :**
- Ce client ne demandait qu'un relevé de temps : le CRA de l'app porte ce relevé, ce qui suffit à la forme propre à chaque client.
- Les jours consommés des phases sont justes et la mission terminée ne réclame rien.
