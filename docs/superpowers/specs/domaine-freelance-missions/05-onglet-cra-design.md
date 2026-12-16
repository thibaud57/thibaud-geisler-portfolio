---
feature: "Feature 5 : Domaine freelance Missions"
subproject: "onglet-cra"
goal: "Livrer l'onglet CRA de la page mission, avec ses relevés par outil du client, son contenu pré-rempli depuis les chantiers et son export PDF, ainsi que les outils du client sur la fiche entreprise."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["01-phases-cra-donnees-design.md", "02-chantiers-donnees-design.md", "03-ecran-mission-phases-design.md", "04-ecran-chantiers-design.md"]
date: "2026-12-08"
---

# Onglet CRA d'une mission

## Scope

Couvre :
- la page CRA d'un client (sous-entrée « CRA » du menu) : table des CRA de la mission choisie, formulaire, détail interactif avec dépôt d'un relevé par outil attendu, suppression ;
- le contenu markdown à gabarit et son pré-remplissage sans agent depuis les chantiers ;
- l'export PDF qui assemble le contenu et les relevés ;
- le champ « Outils du client » de la card Relation de la fiche entreprise.

Exclut :
- la facture liée (Feature 6) ;
- le pré-remplissage par agent (sub-project 09) ;
- l'envoi du CRA par l'app : l'admin l'envoie lui-même et en note la date et les destinataires.

### État livré

À la fin de ce sub-project, `/verify` déroule le parcours suivant :
- déclarer deux outils sur la fiche d'Acme ;
- créer le CRA de mars avec ses destinataires et pré-remplir son contenu depuis les chantiers ;
- déposer une capture et un PDF pour les deux outils ;
- exporter le PDF et y retrouver le contenu puis les relevés.

## Dependencies

- `01-phases-cra-donnees-design.md` (statut: draft) : modèles `ActivityReport`, `ActivityReportDocument`, `CompanyTool`, règles (`proposedPhaseForMonth`, `expectedTools`, `missingTools`), fonctions de domaine et Server Actions des CRA (destinataires compris) et des documents, `setCompanyTools`, `findRecipientCandidatesForAdmin`, `ClientMission`.
- `02-chantiers-donnees-design.md` (statut: draft) : `findWorkstreamItemsInPeriod`, source du pré-remplissage.
- `03-ecran-mission-phases-design.md` (statut: draft) : page Mission, `loadMissionPage`, `missionHeaderProps`, en-tête et sélecteur de mission, menu par client actif, `CardTable`, `NumberField` décimal, `missionPagePath`.
- `04-ecran-chantiers-design.md` (statut: draft) : `DetailSection.meta` et la confirmation par popover d'une suppression dans un détail, repris par le détail d'un CRA.

## Références de design

- **Maquette** : onglet CRA de `isMissions` (card « Comptes-rendus d'activité »), modale `dlgCraForm`, vue détail d'un CRA (`rowClick` des `craRows`), confirmation `delete-cra`, card Relation de `isCompanyForm`.
- **Design system** : Card, Table, Badge, EmptyState, PaginationFooter, RowActionButton, DetailDialog, TitledBlock, MarkdownContent, Dialog, ConfirmDeleteDialog, Select, MultiSelectCombobox, DateField, OptionalDateField, Input, Button, Toast.
- **Règle de lecture** : `.claude/rules/design/claude-design.md`. Arbitrage appliqué : « CRA » (« Envoyé à », `docs/DESIGN.md` § Arbitrages).

## Files touched

- **À créer** : `src/app/admin/(protected)/missions/[companyId]/cra/page.tsx`
- **À créer** : `src/components/features/admin/missions/cra/ActivityReportsCard.tsx` (table, détail, formulaire)
- **À créer** : `src/components/features/admin/missions/cra/activity-report-columns.tsx`
- **À créer** : `src/components/features/admin/missions/cra/activity-report-detail.tsx` (`buildActivityReportDetail`)
- **À créer** : `src/components/features/admin/missions/cra/ActivityReportDocumentsBlock.tsx` (relevés par outil)
- **À créer** : `src/components/features/admin/missions/cra/ActivityReportFormDialog.tsx`
- **À créer** : `src/components/features/admin/missions/cra/DeleteActivityReportDialog.tsx`
- **À créer** : `src/components/features/admin/companies/CompanyToolsField.tsx` (badges et saisie libre)
- **À créer** : `src/lib/missions/activity-report-content.ts` (gabarit, semaines d'un mois, insertion d'une semaine, pré-remplissage)
- **À créer** : `src/lib/missions/activity-report-content.test.ts`
- **À créer** : `src/lib/missions/activity-report-pdf-blocks.ts` (markdown vers blocs du PDF, nom du fichier)
- **À créer** : `src/lib/missions/activity-report-pdf-blocks.test.ts`
- **À créer** : `src/server/missions/activity-report-pdf.tsx` (rendu du contenu, assemblage des relevés, pied de page)
- **À créer** : `src/app/admin/(protected)/api/activity-reports/[id]/pdf/route.ts` (`GET` : le PDF du CRA)
- **À créer** : `src/app/admin/(protected)/api/activity-reports/[id]/pdf/route.integration.test.ts`
- **À créer** : `src/testing/pdf.ts` (PNG et PDF de deux pages fictifs pour les tests)
- **À modifier** : `src/config/admin-nav-items.ts` (la sous-entrée « CRA » reçoit son `href`)
- **À modifier** : `src/config/admin-nav-items.test.ts` (sous-entrée « CRA » avec son `href`)
- **À modifier** : `src/lib/admin/routes.ts` (`missionReportsPath(companyId, opportunityId?)`)
- **À modifier** : `src/components/features/admin/detail/DetailDialog.tsx` (`DetailContent` gagne `linkActions`, des liens de téléchargement ; `DetailAction` et ses appelants restent inchangés)
- **À modifier** : `src/components/features/admin/companies/CompanyRelationCard.tsx` (champ « Outils du client »)
- **À modifier** : `src/server/actions/companies.ts` (l'enregistrement de la fiche écrit aussi ses outils par `setCompanyTools`)
- **À modifier** : `src/server/queries/companies.ts` (outils de la fiche dans sa lecture d'édition)
- **À modifier** : `package.json`, `pnpm-lock.yaml` (`@react-pdf/renderer` 4.9.2, `@cantoo/pdf-lib` 2.11.1)
- **À modifier** : `docs/VERSIONS.md` (les deux librairies, via le skill `versions-doc`)
- **À modifier** : `docs/PRODUCTION.md` (route d'export du CRA : rendu en mémoire à chaque appel, polices embarquées, via le skill `production-doc`)
- **À créer** : `src/lib/seo/fonts/Geist-SemiBold.ttf` (graisse SemiBold de la release officielle de Geist, licence OFL 1.1, à côté de `Geist-Regular.ttf`)

## Architecture approach

- **Fabrication du PDF dans le portfolio** (ADR-028) :
  - `@react-pdf/renderer` met le contenu en page ;
  - `@cantoo/pdf-lib` (fork maintenu de `pdf-lib`) assemble les relevés et pose le pied de page ;
  - rendu en TypeScript côté serveur, sans service ajouté.
  - ai-kit (règle d'entrée, ADR-002 d'ai-kit) et agent-os ne fabriquent aucun document. Le format légal des factures reste à la Feature 6.
- **Page CRA** :
  - route `/admin/missions/[companyId]/cra`, même structure que la page Mission (03) : `AdminFormPage`, `loadMissionPage(companyId, missionParam, now)`, puis le même `MissionHeader`, dont le nom du client est l'unique `h1`, puis la card « Comptes-rendus d'activité », sans les cards de faits ;
  - les props de l'en-tête viennent de `missionHeaderProps` avec `hrefOf = (id) => missionReportsPath(clientId, id)` : changer de mission depuis ce sélecteur reste sur l'onglet CRA ;
  - la sous-entrée « CRA » du menu mène à `missionReportsPath(companyId)`, sans `?mission=` : le menu ne connaît pas la mission choisie, comme pour la sous-entrée « Mission ».
- **Card** (`ActivityReportsCard`, maquette onglet CRA) :
  - titre « Comptes-rendus d'activité », bouton « Nouveau CRA » ;
  - description : « Un CRA par mois. Les jours travaillés sont la quantité facturée. », suivie de « Relevés attendus par ce client : `<outils>`. Ils se déclarent dans sa fiche entreprise. » quand le client ou un cocontractant déclare des outils, sinon de « Ce client n'impose aucun outil de relevé : à déclarer dans sa fiche entreprise. » (décision du propriétaire du 2026-12-11, phrase de la maquette) ;
  - table `CardTable` triée par mois décroissant, avec le pied commun de `CardTable` (sans le total de jours cumulés de la maquette) :
    - **Mois** (`formatMonthYear`, `font-medium`) ;
    - **Date d'envoi** (mono, ou « Brouillon » `text-muted-foreground`) ;
    - **Jours travaillés** (mono à droite, `formatDays`), même libellé que le formulaire et le détail, là où la maquette écrit « Jours » (décision du propriétaire du 2026-12-12) ;
    - **CRA** : lien « PDF » avec `FileDown` vers la route d'export ;
    - **Relevés** (en-tête « Relevés », là où la maquette écrit « Relevés de temps » : un relevé de présence n'est pas un relevé de temps) : un lien par relevé déposé (`ExternalLink` comme le fichier d'une pièce contractuelle, nom de l'outil, fichier ouvert dans un onglet par `buildGuardedAssetUrl`), puis, pour un CRA non envoyé, « `<outil>` manquant » au ton `warning` avec `CircleAlert` (`reportToolRows`) ;
    - **Actions** : `EditRowButton`, `DeleteActivityReportDialog`.
  - La colonne « Facture liée » de la maquette attend la Feature 6.
  - Icônes des liens décidées par le propriétaire le 2026-12-11 : `FileDown` pour le PDF, qui se télécharge, `ExternalLink` pour un relevé, qui s'ouvre (la maquette met `external-link` partout).
- **Détail** (`buildActivityReportDetail` sur `DetailDialog`, `useRowDetail` en mode adresse, `?detail=` à côté de `?mission=`). Comme au 04, les données de chaque CRA arrivent avec la page et aucun dialog ne s'ouvre par-dessus le détail.
  - **En-tête** : « `<client>` · CRA `<mois>` », sous-titre « Brouillon » ou « Envoyé le `<date>` », puis « · `<jours>` jours travaillés ».
  - **Bloc CRA** : mois, phase, jours travaillés, envoyé le et « Envoyé à » en pleine largeur (personnes avec leur entreprise).
  - **Bloc Relevés** (méta « déposés sur attendus », `ActivityReportDocumentsBlock`) :
    - une ligne par outil attendu, dans l'ordre d'`expectedTools`, puis les documents d'un outil retiré, sous leur `toolName` ; deux outils de même nom (client et cocontractant) restent deux lignes, suffixées du nom de leur entreprise (« Timesheet · Acme », « Timesheet · Globex ») ;
    - « manquant » ne vaut que pour un CRA non envoyé : un CRA envoyé ne montre que ses relevés déposés, un outil déclaré après coup ne le signale pas (règle pure `reportToolRows`) ;
    - ligne déposée : `Check` au ton `success`, nom de l'outil, puce du fichier (nom, taille, lien), « Remplacer » (`RefreshCw`, sélecteur natif, annulable dans le sélecteur ; absent pour le document d'un outil retiré, que le domaine refuserait) et « Retirer » (`X`, confirmation dans un popover comme la suppression d'un livrable au 04, puis `removeActivityReportDocumentAction`) ;
    - ligne manquante : `CircleAlert` au ton `warning`, « manquant », bouton « Déposer » (sélecteur natif, `depositActivityReportDocumentAction`, un fichier de 8 Mo au plus, image ou PDF) ;
    - un formulaire qui enverrait tous les relevés d'un coup dépasserait la limite des Server Actions, d'où le dépôt un par un.
  - **Bloc Contenu** : `markdownSection`.
  - **Pied** : « Fermer », « Exporter le PDF » (`outline`, `FileDown`, lien de téléchargement qui laisse le détail ouvert), « Modifier » (ferme le détail, ouvre le formulaire et rouvre le détail après l'enregistrement, comme au 04). `DetailContent` gagne `linkActions` (`key`, `label`, `icon`, `href`, `download?`), rendus en `Button` `outline` sur un lien après les actions et avant « Modifier » ; `DetailAction` ne change pas, aucun appelant à migrer.
- **Formulaire** (`ActivityReportFormDialog`, `dlgCraForm`, `FormDialog` + `FormDialogForm`, `RecordVersionField`) :
  - Disposition : Mois et Phase sur la première ligne, Jours travaillés et Date d'envoi sur la deuxième, là où la maquette place la date d'envoi à côté du mois : la phase proposée se remplit à côté du mois qui la déclenche (décision du propriétaire du 2026-12-12).
  - **Mois** : `MonthField`.
  - **Phase** : `SelectField` des phases de la mission qui couvrent le mois, préremplie par `proposedPhaseForMonth`, recalculée quand le mois change.
  - **Jours travaillés** : `NumberField` décimal, pas de 0,5.
  - **Date d'envoi** : `OptionalDateField`.
  - **Envoyé à** : `MultiSelectCombobox` des candidats (`findRecipientCandidatesForAdmin`, nom et entreprise), prérempli à la création avec les destinataires du CRA précédent.
  - **Contenu** : `MarkdownEditorField`, prérempli du gabarit à la création. Le bouton `outline` « Pré-remplir depuis les chantiers » (`WandSparkles`) applique `prefillActivityReportContent` au texte de l'éditeur pour le mois du formulaire. L'éditeur ne relit pas `value` après son montage : le bouton incrémente aussi l'`editorKey` du champ, qui remonte l'éditeur sur le texte pré-rempli.
  - Titres « Nouveau CRA » ou « Modifier le CRA de `<mois>` » (décision du propriétaire du 2026-12-11, là où la maquette écrit « Modifier le CRA `<mois>` »).
  - Les actions du 01 lisent `recipientIds` (`formData.getAll`) et enregistrent le CRA puis ses destinataires : le formulaire n'ajoute aucune action.
  - Erreurs rendues :
    - `month_taken` sur le mois ;
    - `phase_outside_month` et `phase_not_in_mission` sur la phase ;
    - `recipient_not_candidate` sur « Envoyé à » ;
    - `stale` par `STALE_RECORD_TOAST`.
  - La maquette porte encore « Facture liée » (Feature 6) et des cases « Pièces déposées » : elles sont remplacées par les relevés du détail et « Document CRA » devient le PDF exporté.
- **Gabarit du contenu** (`ACTIVITY_REPORT_TEMPLATE`, sections `#` comme les autres markdown de l'app) :
  - `# 🗓️ Présence` avec la ligne « Récap : » (texte libre : travaillés, off, sur site, télétravail selon le client) ;
  - `# 📅 Prestations réalisées`, une sous-section `## Semaine <n° ISO> : <JJ> au <JJ/MM>` par semaine ;
  - `# 📈 Avancement` ;
  - `# 🙋 Points & besoins`.
- **Semaines d'un mois** (`monthWorkWeeks`) : semaines ISO, jours ouvrés du lundi au vendredi tombant dans le mois. Une semaine à cheval ne compte que ses jours du mois et une semaine sans jour ouvré dans le mois est omise (comme la commande CRA d'aujourd'hui).
- **Pré-remplissage sans agent** (`prefillActivityReportContent`, pur). Il part du gabarit quand le contenu est vide.
  - **Semaines** : pour chaque semaine commencée à la date du jour et sans sous-section `## Semaine <n>`, il l'insère par `insertWeekSection`. Les puces viennent des notes datées de la semaine et des livrables passés En cours ou Fait dans la semaine, préfixés du titre du chantier : « `<chantier>` : `<note>` », « `<chantier>` : `<livrable>` (livré) » ou « (en cours) ».
  - **Points ouverts** : il ajoute sous « Points & besoins » chaque point ouvert à la fin du mois (à la date du jour pour le mois en cours : `openedOn` au plus tard à cette borne, non résolu avant elle) qui n'y figure pas encore.
  - Il ne modifie jamais une semaine déjà écrite.
  - **`insertWeekSection(content, week, body)`** (pur, exporté du même fichier) : insère la section `## <weekHeading(week)>` et son corps à sa place chronologique sous « # 📅 Prestations réalisées », ou la remplace quand une section de même numéro de semaine existe ; le titre `#` manquant est ajouté en fin de contenu. Le sub-project 07 le réutilise pour écrire une semaine.
  - **Données** : la page CRA charge une fois `findWorkstreamItemsInPeriod` sur la période de la mission (`phasesSpan`, à défaut la période de l'opportunité). Cette lecture du 02 rend aussi, par chantier, les points ouverts pendant la période (`openedOn` au plus tard à sa fin, non résolus avant son début) avec `openedOn` et `resolvedOn` : le filtre du mois se fait dans `prefillActivityReportContent`.
- **Export PDF** (`GET /admin/api/activity-reports/[id]/pdf`, Route Handler `nodejs`) :
  - **Requête** : session vérifiée comme la route d'assets gardée, 404 pour un CRA inconnu. Le PDF est fabriqué à chaque téléchargement, rien n'est stocké.
  - **Réponse** : `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="<AAAA-MM>_<Client>_CRA.pdf"`, `Cache-Control: no-store`.
  - **Page de garde et contenu** (`@react-pdf/renderer`, A4) :
    - en-tête : « Compte-rendu d'activité » et le mois ;
    - puis client, mission, consultant (entité légale de l'entreprise `MA_SOCIETE`, à défaut son nom), référence de la pièce de la phase s'il y en a une, jours travaillés ;
    - puis le contenu, converti par `markdownToPdfBlocks` (lexer de `marked`, déjà installé) : titres, paragraphes, listes, gras, italique, liens. Les glyphes emoji des titres sont retirés au rendu, faute de police emoji sans appel réseau.
    - Polices : Geist en TTF, le fichier déjà employé par les images OG plus sa graisse SemiBold.
  - **Relevés** (`@cantoo/pdf-lib`), dans l'ordre du bloc Relevés :
    - une image PNG ou JPEG tient sur sa page A4, centrée, sans déformation ; un WebP est d'abord converti en PNG par `sharp` (déjà installé) ;
    - un PDF ajoute ses pages telles quelles.
  - **Pied de page** (`@cantoo/pdf-lib`, sur toutes les pages après assemblage) : « CRA `<mois>` · `<client>` », sur une page de relevé « Relevé : `<outil>` », puis « `<n>` / `<total>` ».
  - Un relevé manquant n'empêche pas l'export ; le détail et la table le signalent.
- **Outils du client** (card Relation de la fiche entreprise, `CompanyToolsField`) :
  - badges des outils dans l'ordre de leur position, retirés d'une croix, saisie libre en fin de champ (Entrée pour ajouter, doublon sans tenir compte de la casse refusé) ;
  - aide « Chaque CRA attend un relevé par outil (capture ou PDF). » ;
  - enregistrés avec la fiche : le champ envoie chaque outil avec son id quand il existe (`{ id?, name }`), l'action d'entreprise appelle `setCompanyTools` après l'écriture de la fiche ; un outil retiré garde ses documents sous leur `toolName` (spec 01) ;
  - la maquette prévoit la donnée (`compFormOutils`) sans dessiner le champ.
- **Rules** : `.claude/rules/nextjs/api-routes.md`, `.claude/rules/nextjs/server-actions.md`, `.claude/rules/nextjs/server-actions-security.md`, `.claude/rules/nextjs/data-fetching.md`, `.claude/rules/nextjs/server-client-components.md`, `.claude/rules/nextjs/assets.md`, `.claude/rules/shadcn-ui/components.md`, `.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`, `.claude/rules/react/components.md`, `.claude/rules/typescript/conventions.md`, `.claude/rules/vitest/setup.md`, `.claude/rules/vitest/mocks-assertions.md`, `.claude/rules/pino/usage.md` (`activity_report_pdf:*`, ids et nombre de pages, jamais le contenu).

## Acceptance criteria

### Scénario 1 : outils déclarés sur la fiche
**GIVEN** la fiche d'Acme
**WHEN** l'admin ajoute « Timesheet » et « Présence » dans « Outils du client » et enregistre
**THEN** la card CRA de la mission d'Acme annonce « Relevés attendus par ce client : Timesheet et Présence. »

### Scénario 2 : CRA créé et pré-rempli
**GIVEN** la mission d'Acme, phase BDC T1 couvrant mars 2027, un chantier avec une note du 2027-03-03 et un livrable passé Fait le 2027-03-10 et un point ouvert, le 2027-03-17
**WHEN** l'admin crée le CRA de mars, 12 jours, puis clique « Pré-remplir depuis les chantiers »
**THEN** la phase proposée est BDC T1 et les destinataires sont ceux du CRA précédent
**AND** le contenu porte « Semaine 9 : 01 au 05/03 » avec la note, « Semaine 10 : 08 au 12/03 » avec le livrable « (livré) », « Semaine 11 : 15 au 19/03 », aucune semaine future et le point sous « Points & besoins »

### Scénario 3 : pré-remplissage relancé
**GIVEN** le CRA de mars dont la semaine 9 a été réécrite à la main
**WHEN** l'admin relance le pré-remplissage le 2027-03-24
**THEN** la semaine 9 reste telle quelle, la semaine 12 s'ajoute après la semaine 11

### Scénario 4 : relevés déposés
**GIVEN** le CRA de mars, outils Timesheet et Présence attendus
**WHEN** l'admin dépose une capture PNG pour Timesheet depuis le détail
**THEN** la table montre Timesheet en lien et « Présence manquant »
**AND** un fichier de 9 Mo est refusé avec le message du plafond

### Scénario 5 : export PDF
**GIVEN** le CRA de mars avec une capture PNG pour Timesheet et un PDF de deux pages pour Présence
**WHEN** l'admin clique « Exporter le PDF »
**THEN** le fichier `2027-03_Acme_CRA.pdf` se télécharge : le contenu, puis une page pour la capture, puis les deux pages du PDF
**AND** chaque page porte « CRA mars 2027 · Acme » et son numéro sur le total

### Scénario 6 : mois déjà pris
**GIVEN** un CRA de mars existant
**WHEN** l'admin crée un second CRA de mars
**THEN** le formulaire signale le mois déjà pris

### Scénario 7 : CRA envoyé
**GIVEN** le CRA de mars en brouillon
**WHEN** l'admin renseigne la date d'envoi
**THEN** la table montre la date à la place de « Brouillon » et le détail « Envoyé le … »

## Tests à écrire

### Unit
- `src/lib/missions/activity-report-content.test.ts` :
  - semaines de mars 2027 : semaines 9 à 13, bornes « 01 au 05/03 » à « 29 au 31/03 »
  - semaine à cheval : jours du mois seulement ; mois qui commence un samedi : la semaine du week-end omise
  - `insertWeekSection` : semaine insérée entre deux semaines écrites, après la dernière, avant la première ; semaine de même numéro remplacée sans toucher les autres ; titre `# 📅 Prestations réalisées` ajouté quand il manque
  - pré-remplissage : contenu vide parti du gabarit, semaines passées ajoutées dans l'ordre, semaine écrite intacte, semaine future omise, point ouvert ajouté une seule fois, point ouvert en juin absent du CRA de mars, point résolu en mai présent dans celui de mars
  - relevés d'un CRA (`reportToolRows`) : « manquant » sur un CRA non envoyé, aucun sur un CRA envoyé, homonymes suffixés de leur entreprise
  - puces : note et livrable préfixés du chantier, « (livré) » et « (en cours) »
- `src/lib/missions/activity-report-pdf-blocks.test.ts` :
  - titres sans glyphe emoji, paragraphes, listes, gras et liens convertis en blocs
  - nom du fichier : `2027-03_Acme_CRA.pdf`, client à espaces et accents rendu sûr (« Société Générique » donne `Societe-Generique`)

### Integration
- `src/app/admin/(protected)/api/activity-reports/[id]/pdf/route.integration.test.ts` (base réelle, R2 mocké par les fichiers de `src/testing/pdf.ts`) :
  - CRA inconnu : 404
  - PDF rendu : `application/pdf`, nom de fichier attendu, nombre de pages = pages du contenu + 1 par image + pages des PDF joints
  - relevé WebP converti et assemblé
  - relevé manquant : export rendu sans sa page

## Edge cases

- **Mois sans phase qui le couvre** : la liste des phases est vide, le formulaire le dit (« Aucune phase ne couvre ce mois ») et l'enregistrement est refusé par le domaine (`phase_outside_month`).
- **Mois couvert par deux phases** : les deux sont proposées, celle qui couvre le 1er en premier (`proposedPhaseForMonth`).
- **Relevé PDF chiffré ou illisible** : l'export ne casse pas ; la page de ce relevé est remplacée par une page « Relevé `<outil>` illisible : à joindre à part » et l'événement est loggé en `warn`.
- **Outil retiré après dépôt** : le document reste dans le CRA et dans le PDF, sous son `toolName`.
- **Contenu vide à l'export** : la page de garde porte l'en-tête seul, suivie des relevés.
- **Pré-remplissage sans chantier** : seul le gabarit est posé, avec les semaines passées vides.

## Architectural decisions

### Décision : où fabriquer le PDF du CRA

**Options envisagées :**
- **A. Dans le portfolio, `@react-pdf/renderer` et `@cantoo/pdf-lib`** : TypeScript côté serveur, aucun service ajouté ; pas de PDF/A-3.
- **B. Gotenberg partagé sur le VPS** : templates HTML/CSS, assemblage et PDF/A, un service de plus sur un VPS à la RAM comptée.
- **C. Service WeasyPrint** : Python, templates HTML/CSS et PDF/A-3 natif, un service à créer et maintenir.
- **D. Dans ai-kit ou agent-os** : écarté, ai-kit n'admet que l'accès à un modèle (ADR-002 d'ai-kit) et agent-os exécute des sessions Claude Code, pas des rendus sans IA.

**Choix : A** (ADR-028)

**Rationale :**
- Le CRA n'a aucun format légal ; le Factur-X éventuel des factures se tranche à la Feature 6.
- Les relevés PDF se recollent sans service ni réseau.
- Décidé par le propriétaire le 2026-12-08.

### Décision : gabarit du contenu

**Options envisagées :**
- **A. Quatre sections, comme Notion** : Présence (récap libre), Prestations par semaine, Avancement, Points & besoins.
- **B. Trois sections** : récap des jours calculé, plus de place pour sur site, télétravail ou jours off.

**Choix : A**

**Rationale :**
- La forme du récap change d'un client à l'autre.
- Décidé par le propriétaire le 2026-12-08.

### Décision : pré-remplissage sans agent

**Options envisagées :**
- **A. Ajoute les semaines manquantes** : rien d'écrit n'est touché, se relance chaque semaine.
- **B. Réécrit tout le contenu** après confirmation.

**Choix : A**

**Rationale :**
- Reprend le fonctionnement hebdomadaire de la commande CRA d'aujourd'hui (une semaine écrite n'est pas dupliquée).
- Décidé par le propriétaire le 2026-12-08.

### Décision : moment de fabrication du PDF

**Options envisagées :**
- **A. À chaque téléchargement** : toujours à jour, rien à stocker.
- **B. Figé à l'envoi** : le PDF reçu par le client est gardé, un champ de plus et une régénération à chaque modification.

**Choix : A**

**Rationale :**
- Aucun stockage ni état de plus.
- Décidé par le propriétaire le 2026-12-08.
