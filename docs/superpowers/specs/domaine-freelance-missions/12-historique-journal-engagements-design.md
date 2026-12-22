---
feature: "Feature 5 : Domaine freelance Missions"
subproject: "historique-journal-engagements"
goal: "Tenir un journal privé par engagement (opportunité acceptée, tous contrats), lister tout le parcours dans une page Historique d'où se rouvre aussi le suivi d'une mission terminée, ouvrir le journal aux outils MCP du CRM et y reprendre les bilans tenus dans Notion."
status: "implemented"
complexity: "XL"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "xhigh"
depends_on: ["01-phases-cra-donnees-design.md", "02-chantiers-donnees-design.md", "03-ecran-mission-phases-design.md", "04-ecran-chantiers-design.md", "07-outils-mcp-missions-design.md", "10-reprise-gel-notion-missions-design.md"]
date: "2026-12-17"
---

# Historique et journal des engagements

## Scope

Ajoute le journal privé d'un engagement : une fiche 1 pour 1 avec une opportunité acceptée, quel que soit son contrat (CDI, stage, alternance, freelance), qui porte le rôle de sortie, le mois de fin hors freelance, un bilan markdown à sections (champ « Détails » à gabarit, comme les fiches du CRM) et des notes datées. S'y ajoutent la page Historique, la fiche d'un engagement, l'entrée « Historique » du menu, la ligne « Journal » de la vue détail d'une opportunité acceptée, la suppression du journal, les outils MCP du journal (entités `engagement-journal` et `engagement-note` du serveur `crm`), le contexte de l'assistant et les liens du fil d'un run, puis la reprise en production des bilans tenus dans Notion et des sections « Mon expérience » des fiches entreprise, et le gel de la base Notion. Exclus : un domaine MCP propre au journal, une génération du bilan par un job d'agent, toute écriture sur le projet public, la partie technique d'un engagement (stack, réalisations, impact), qui reste dans l'étude de cas.

### État livré

À la fin de ce sub-project, on peut :
- ouvrir « Historique » sous « Suivi mission » et voir une alternance fictive (Initech, terminée), un CDI fictif (Acme via Globex, terminé) et une mission freelance fictive terminée (Umbrella), la plus récente en tête ;
- sur la fiche du CDI, écrire le rôle de sortie, le mois de fin et le bilan prérempli par le gabarit, ajouter une note datée, la modifier et la supprimer par les actions de sa ligne, puis supprimer le journal et voir la cellule Journal de sa ligne revenir vide (`EmptyValue`) ;
- depuis la ligne de la mission terminée, rouvrir son suivi (phases, CRA, chantiers) ;
- par `crm_create` puis `crm_update` avec `detailsSection`, écrire la seule section « Ressenti » du bilan d'un CDI fictif, lui ajouter une note par `crm_create` (entité `engagement-note`) et relire le tout dans la fiche ;
- en production, ouvrir l'Historique où chaque engagement repris est « Rempli », sans section « Mon expérience » restée sur les fiches entreprise.

## Dependencies

- `01-phases-cra-donnees-design.md` (statut: implemented) : phases de mission, période d'une mission (`missionPeriod`, `phasesSpan`)
- `02-chantiers-donnees-design.md` (statut: implemented) : notes datées des chantiers (`WorkstreamNote`, `noteInputSchema`), modèle du journal et de ses notes
- `03-ecran-mission-phases-design.md` (statut: implemented) : page Mission d'un client (en-tête, cartes de faits) et lien « Suivi de mission » (`missionHrefOf`), qui rouvre une mission terminée
- `04-ecran-chantiers-design.md` (statut: implemented) : bloc Notes et lignes d'éléments (`ItemRow`) de la vue détail d'un chantier
- `07-outils-mcp-missions-design.md` (statut: implemented) : modèle des entités MCP (`defineEntity`) et de leurs notes datées, règles de suppression d'un chantier
- `10-reprise-gel-notion-missions-design.md` (statut: implemented) : modèle de reprise d'une base Notion puis de son gel

Hors de ce dépôt :
- accès Notion par le MCP du plugin officiel ;
- écriture en production par les outils MCP, chaque écriture après une Proposition acceptée par le propriétaire.

## Références de design

- **Maquette** : maquette officielle « Espace admin », mise à jour le 2026-12-17 et validée par le propriétaire : liste `isHistorique`, fiche `isEngagement`, modale « Modifier le journal » (rendue en formulaire en page, décision du propriétaire du 2026-12-22), confirmation de suppression du journal, entrée « Historique » du groupe « Suivi mission », actions au survol des lignes d'éléments (vue détail d'un chantier et notes de la fiche)
- **Design system** : `DataTable`, `TitleCell`, `StackedCell`, `CompanyLogoTile`, `Card` (`CardAction`), `Badge`, `RowActionButton`, `ConfirmDeleteDialog`, `FormPage`, `DetailsCard`, `FormCard`, `TableCard`, `MarkdownEditorField`, `MarkdownContent`, `RelatedLinksCard`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`, `.claude/rules/shadcn-ui/admin.md`

## Files touched

- **À modifier** : `prisma/schema.prisma` (modèles `EngagementJournal` et `EngagementNote`, schéma `freelance` ; relation `journal` d'`Opportunity`)
- **À créer** : `prisma/migrations/<horodatage>_engagement_journal/migration.sql` (généré par `prisma migrate dev`)
- **À modifier** : `src/lib/crm/details-templates.ts` (`ENGAGEMENT_DETAILS_TEMPLATE`)
- **À créer** : `src/lib/crm/engagements.ts` (période, état du journal et ses glyphes, tri de l'historique, libellés propres au journal)
- **À modifier** : `src/lib/record-version.ts` (`journalVersion`, à côté de `companyVersion`)
- **À créer** : `src/lib/schemas/engagement-journal.ts` (saisie du journal ; la note reprend `noteInputSchema`)
- **À modifier** : `src/lib/schemas/opportunity.ts` (champ de mois exporté et paramétré par son message, partagé par `startMonth` et `endMonth`)
- **À modifier** : `src/lib/ids.ts` (`engagementNoteIdSchema`, `EngagementNoteId`)
- **À créer** : `src/server/crm/engagement-journals.ts` (écriture et suppression du journal et des notes, gardes)
- **À créer** : `src/server/queries/engagements.ts` (liste de l'historique, fiche d'un engagement, note par identifiant)
- **À créer** : `src/server/actions/engagements.ts`, `src/server/actions/engagements.types.ts` (Server Actions du journal et des notes, états de formulaire)
- **À modifier** : `src/lib/admin/routes.ts` (`ADMIN_HISTORY_PATH`, `engagementPagePath`, `engagementJournalEditPath`, `engagementNotePath`)
- **À modifier** : `src/config/admin-nav-items.ts` (entrée « Historique » au pied du groupe « Suivi mission »)
- **À modifier** : `src/components/layout/admin/AdminSidebar.tsx` (rendu des entrées au pied du groupe des clients)
- **À modifier** : `src/lib/admin/page-title.ts` (titre « Historique »)
- **À créer** : `src/app/admin/(protected)/historique/page.tsx`, `loading.tsx`, `src/app/admin/(protected)/historique/[id]/page.tsx`, `loading.tsx`, `src/app/admin/(protected)/historique/[id]/modifier/page.tsx`, `loading.tsx` (journal édité en page), `src/app/admin/(protected)/historique/note/[id]/page.tsx`
- **À créer** : `src/components/features/admin/engagements/EngagementsViewPage.tsx`, `EngagementsTable.tsx`, `engagement-table-widths.ts` (Historique)
- **À créer** : `src/components/features/admin/engagements/EngagementPage.tsx`, `EngagementFacts.tsx`, `EngagementFollowUp.tsx`, `EngagementJournalCard.tsx`, `EngagementJournalForm.tsx`, `DeleteEngagementJournalDialog.tsx`, `EngagementNotesCard.tsx`, `EngagementLinksCard.tsx` (fiche)
- **Composants partagés**, rendu des écrans existants inchangé :
  - **À créer** : `src/components/features/admin/display/CompanyPageHeader.tsx` (en-tête de la page Mission rendu commun : logo, nom, badge « via », sous-titre, état, actions)
  - **À modifier** : `src/components/features/admin/missions/MissionHeader.tsx` (compose `CompanyPageHeader` avec le sélecteur de mission)
  - **À créer** : `src/components/features/admin/display/FactCard.tsx` (carte de fait de `MissionFacts`, avec `TextValue` et `RhythmValue`) ; **à modifier** : `src/components/features/admin/missions/MissionFacts.tsx`
  - **À créer** : `src/components/features/admin/display/ItemRow.tsx` (parties communes de `missions/workstreams/ItemRow.tsx` : lignes, actions au survol, édition en ligne, suppression) ; **à créer** : `src/components/features/admin/missions/workstreams/AddGroupedItemForm.tsx` (ajout groupé des tâches et livrables, propre aux chantiers) ; **à supprimer** : `src/components/features/admin/missions/workstreams/ItemRow.tsx` ; **à modifier** : `WorkstreamTasksBlock.tsx`, `WorkstreamDeliverablesBlock.tsx`, `WorkstreamOpenPointsBlock.tsx`, `WorkstreamNotesBlock.tsx`, `cra/ActivityReportDocumentsBlock.tsx`
  - **À créer** : `src/components/features/admin/display/DatedNotesBlock.tsx` (bloc des notes datées, actions injectées) ; **à modifier** : `src/components/features/admin/missions/workstreams/WorkstreamNotesBlock.tsx` (le compose avec les actions du chantier), `src/server/actions/workstream-items.types.ts` (état d'une note générique sur le code de son parent introuvable)
- **À modifier** : `src/components/features/admin/opportunities/opportunity-detail.tsx` (ligne « Journal » d'une opportunité acceptée)
- **À modifier** : `src/server/crm/opportunities.ts`, `src/server/actions/opportunities.ts`, `src/server/actions/opportunities.types.ts`, `src/components/features/admin/opportunities/DeleteOpportunityDialog.tsx`, `src/server/mcp/crm/entities/opportunity.ts`, `src/server/actions/opportunities.test.ts` (refus `has_journal`, message par code)
- **À créer** : `src/server/mcp/crm/entities/engagement-journal.ts`, `src/server/mcp/crm/entities/engagement-note.ts`
- **À modifier** : `src/server/mcp/crm/registry.ts`, `src/server/mcp/crm/delete-refusals.ts`, `src/server/mcp/crm/domain.ts` (descriptions : le journal a des Détails), `src/server/mcp/crm/day-fields.ts` (`endMonth` en `YYYY-MM`), `src/server/mcp/crm/tools-list.snapshot.json` (régénéré par `src/server/mcp/crm/validation.test.ts`)
- **À déplacer** : `src/server/mcp/missions/paging.ts` vers `src/server/mcp/paging.ts` (pagination commune aux deux domaines) ; **à modifier** : les entités du domaine `missions` qui l'importent
- **À modifier** : `src/lib/schemas/assistant.ts` (`engagement-journal` dans `ASSISTANT_ENTITIES`), `src/components/features/admin/agents/ThreadContentItem.tsx` (liens « Fiche écrite » d'un journal et d'une note)
- **À modifier** : `src/testing/prisma.ts` (fabriques du journal et des notes), `src/testing/test-tables.ts` (`EngagementJournal`, `EngagementNote`)
- **À créer** : `src/components/features/admin/detail/page-record.tsx` (`PageRecordPublisher`, publieur commun) ; **à supprimer** : `src/components/features/admin/missions/MissionRecordPublisher.tsx` ; **à modifier** : `src/app/admin/(protected)/missions/[companyId]/page.tsx`, `src/app/admin/(protected)/missions/[companyId]/cra/page.tsx`
- **À créer** : `src/server/actions/_support/note-save.ts`, `src/server/actions/_support/note-form-state.ts` (enregistrement et état communs des notes datées) ; **à modifier** : `src/server/actions/workstream-items.ts`, `src/server/actions/workstream-items.test.ts`
- **À modifier** : `src/lib/missions/missions.ts` (`isFreelanceContract`, `viaCompanyOf`), `src/lib/missions/mission-view.ts`, `src/lib/crm/details-sections.ts` (`splitDetailsSections`), `src/lib/date-time.ts`, `src/lib/admin/toasts.ts`, `src/server/mcp/crm/dates.integration.test.ts` ; **à créer** : `src/testing/form-data.ts`
- **À créer** : `.claude/skills/verify/scripts/historique-experiences.mjs` ; **à modifier** : `.claude/skills/verify/scripts/run_all.mjs`
- **À créer** : `src/lib/crm/engagements.test.ts`, `src/server/crm/engagement-journals.integration.test.ts`, `src/server/queries/engagements.integration.test.ts`, `src/server/actions/engagements.test.ts`
- **À modifier** : `src/config/admin-nav-items.test.ts`, `src/lib/admin/page-title.test.ts`, `src/lib/admin/routes.test.ts`, `src/lib/assistant/page-context.test.ts`, `src/server/mcp/crm/tools.integration.test.ts`, `src/server/mcp/crm/delete-refusals.test.ts`
- **À modifier** : `docs/DESIGN.md` (§ Icônes : glyphes de l'état du journal ; § Mapping Composants : bloc de notes datées, lignes d'éléments, en-tête et cartes de faits partagés, ligne d'une liste qui ouvre la page d'une fiche)
- **À modifier** : `docs/registre-traitements.md` (Traitement 7 : données, finalité et destinataires du journal)
- **À modifier** : `.claude/skills/verify/SKILL.md` (flux de l'Historique, de la fiche, de la suppression et des outils du journal)
- **Hors dépôt** : base Notion des projets clients verrouillée ; toolkit, `index.yaml` (base annotée gelée). La maquette officielle et sa copie locale portent déjà les écrans (synchronisées avant ce sub-project, journal dans `.design-sync/NOTES.md`)

## Architecture approach

- **Modèle** (`.claude/rules/prisma/schema-migrations.md`, `.claude/rules/prisma/data-modeling.md`) :
  - `EngagementJournal` a pour clé l'identifiant de son opportunité (`opportunityId`, clé primaire et étrangère, `onDelete: Restrict`), avec `exitRole` (texte), `endMonth` (`@db.Date`, premier du mois, comme `startMonth`), `details` (markdown) et les horodatages ;
  - `EngagementNote` reprend `WorkstreamNote` (`date` en `@db.Date`, `text`), rattachée au journal en `onDelete: Cascade` et indexée sur sa clé ;
  - aucune donnée de l'opportunité n'est recopiée : entreprise, ESN, contrat, rôle d'entrée (`role`), rythme, mode de travail et démarrage se lisent sur l'opportunité
- **Engagement** : une opportunité `ACCEPTEE`, quel que soit son contrat. Le mot « mission » reste réservé au freelance suivi (`.claude/rules/shadcn-ui/admin-textes.md`) : l'interface dit « expérience » et « journal », le code, les routes et les outils MCP gardent `engagement` (décision du propriétaire du 2026-12-17, DESIGN.md § Arbitrages)
- **Libellés** (« un même mot pour une même donnée ») : les données de l'opportunité gardent leurs libellés (`OPPORTUNITY_FIELD_LABELS` : « Rôle », « Contrat », « Rythme », « Mode de travail », « ESN », « Démarrage ») ; le journal ajoute « Rôle de sortie », « Mois de fin », « Bilan », « Notes », « Période », « Journal » ; état « Rempli »
- **Bilan** : champ `details` à gabarit, comme les fiches du CRM. `ENGAGEMENT_DETAILS_TEMPLATE` (`src/lib/crm/details-templates.ts`, à côté des autres gabarits) : titres de niveau 1 « 👥 Rôle et équipe », « 🛠️ Technique », « 💬 Ressenti », « 💰 Rémunération », « 🚪 Départ », « 🎙️ Pitch ». Aucune section de notes : elles vivent datées dans la carte Notes de la fiche. « 🛠️ Technique » porte le détail technique privé, un sous-titre par projet (stack, réalisations, impact) ; l'étude de cas du projet en reste la version publique (décision du propriétaire du 2026-12-22). Un journal naît avec ce gabarit (formulaire, outil ou première note) : une section se remplace donc toujours par le mécanisme commun des `details` (`resolveDetailsSection`)
- **Gardes d'écriture** (`src/server/crm/engagement-journals.ts`, transaction qui verrouille d'abord la ligne de l'opportunité, `.claude/rules/prisma/locking.md`) :
  - journal et notes ne s'écrivent que sur une opportunité acceptée ;
  - `endMonth` est refusé sur un contrat freelance, dont la fin vient des phases, et avant `startMonth` ;
  - le formulaire porte la version de la fiche (`RecordVersionField`) : le `updatedAt` du journal, une valeur fixe tant qu'il n'existe pas ; une fiche changée depuis l'ouverture est refusée, comme pour les fiches qu'un agent peut écrire. Les notes ont leurs propres écritures et ne changent pas la version
- **Suppression** (règle de l'app, `outils-de-l-app-pour-les-agents/09` et `domaine-freelance-missions/07`, appliquée comme pour un chantier ; décision du propriétaire du 2026-12-17) :
  - **opportunité** : refus de structure `has_journal` tant qu'elle porte un journal, distinct de `has_mission_data`, pour sa suppression comme pour un statut qui quitte « Acceptée » (décision du propriétaire du 2026-12-17), le changement de contrat restant libre ; message de l'admin « Supprimez d'abord le journal de cette expérience. », message de l'outil en anglais qui renvoie au propriétaire pour un journal écrit et à `crm_delete` (entité `engagement-journal`) pour un journal vide ; l'action et l'outil choisissent leur message par code ;
  - **journal, dans l'admin** : `ConfirmDeleteDialog` ; ses notes partent avec lui et la confirmation le dit ; l'opportunité reste au CRM et le journal revient à écrire ;
  - **journal, par un agent** : refusé tant qu'il porte un rôle de sortie, un mois de fin, un bilan écrit ou des notes (« only the owner deletes it, from the admin ») ; un journal vide se supprime, et la réponse nomme les notes emportées (`CascadeItem`, toujours vide sauf course) ;
  - **note** : se supprime, par un agent avec son texte exact
- **Période** (fonction pure, `src/lib/crm/engagements.ts`) : en freelance (`isMissionOpportunity`), `missionPeriod` (phases, sinon `startMonth` et `durationMonths`), et à défaut de durée de `startMonth` sans fin ; hors freelance, de `startMonth` à `endMonth`. En cours : début passé et fin absente ou à venir. Le début de la période sert au tri ; la durée s'écrit par `formatProjectDuration` (`src/lib/projects.ts`, mois inclus, « 3 ans 6 mois »), jusqu'au mois courant sans fin
- **État du journal** : « Rempli » dès qu'un texte non blanc existe hors des titres du bilan, à écrire sinon ; « Rempli » se montre en badge à glyphe (`CircleCheck`, DESIGN.md § Icônes), un journal à écrire se rend vide : `EmptyValue` dans la liste, `EmptyNote` « Aucun bilan pour l'instant. » sur la fiche (décision du propriétaire du 2026-12-17)
- **Historique** (`.claude/rules/shadcn-ui/admin.md`, vues d'une liste ; même gabarit que la liste des opportunités) : une seule vue, sans sous-entrée, de toutes les opportunités acceptées, début décroissant, sans début en dernier. Recherche (intitulé, entreprise, ESN, rôles), facette Contrat. Colonnes Engagement (`TitleCell`, `CompanyLogoTile` en tête, client final, « via » l'ESN en sous-titre), Contrat (badge à glyphe), Rôle (entrée, sortie dessous par `StackedCell` quand elle diffère de l'entrée, casse et espaces de bord ignorés), Période (dates, durée dessous), Journal (badge « Rempli », `EmptyValue` à écrire), Suivi (lien « Suivi de mission » puis un lien par projet public, à son titre, l'un sous l'autre ; décision du propriétaire du 2026-12-17), Actions (`actionsColumn` : crayon « Modifier le journal de <entreprise> », corbeille « Supprimer le journal de <entreprise> », désactivée sans journal). Largeurs dans `engagement-table-widths.ts`, multiples de 8 mesurés sur les données. Le clic sur la ligne ouvre la page de la fiche, comme la page Mission, et non une vue détail : DESIGN.md (ligne « Table de liste ») porte cet écart, appliqué par la maquette
- **Fiche** (`/admin/historique/<id de l'opportunité>`, gardée par `getCurrentUser()`, `.claude/rules/nextjs/data-fetching.md`), même gabarit que la page Mission :
  - en-tête `CompanyPageHeader` : logo, client final suivi du badge « via » l'ESN, intitulé de l'opportunité, état « En cours » visible ;
  - rangée de cartes de faits (`FactCard`) : Rôle (entrée, sortie dessous quand elle diffère), Période (dates, durée dessous), Contrat, Rythme (mêmes lignes que la page Mission) ;
  - pour une mission suivie (freelance avec au moins une phase), deux cards en lecture, « Phases » (libellé, période, TJM, jours, montant, statut) et « Chantiers » (titre, statut, prise en charge), chacune avec le lien `MISSION_LINK_LABEL` en en-tête ; aucune des deux sinon ;
  - carte « Journal » (description « Bilan personnel de l'engagement, privé. ») : bilan rendu par `MarkdownContent`, actions dans son en-tête (`CardAction`) : « Modifier » (outline, `Pencil`), lien vers le formulaire en page, et la corbeille « Supprimer le journal » (outline, `icon-sm`, passée en déclencheur de `ConfirmDeleteDialog`) ;
  - **Journal en page** (`/admin/historique/<id>/modifier`, gardé par `getCurrentUser()`) : `FormPage` sous un fil d'Ariane, Bilan en `DetailsCard` prérempli du gabarit, card « Expérience » en colonne droite, sur deux colonnes : Rôle de sortie et, hors freelance, Mois de fin s'y saisissent ; Rôle, Démarrage, Contrat, Mode de travail, Jours par semaine, Jours sur site et le mois de fin d'un freelance (tiré de ses phases) s'y relisent en `ReadOnlyField`, « Non renseigné » à défaut ; l'enregistrement et « Annuler » ramènent à la fiche ; le crayon de l'Historique y mène aussi ;
  - carte « Notes » : `DatedNotesBlock`, le bloc des notes de chantier (`ItemRow`) ;
  - carte « Fiches rattachées » (`RelatedLinksCard`, liens sans date donc sans en-tête de mois, marqueurs à glyphe) : `MISSION_LINK_LABEL` (nombre de phases, de CRA et de chantiers) pour une mission suivie, chaque projet public (« Projet public · <statut> »), l'opportunité, la fiche entreprise
- **Composants partagés** (« un rôle, une définition ») : l'en-tête de la page Mission (`CompanyPageHeader`), sa carte de fait (`FactCard`), les parties communes des lignes d'éléments (`ItemRow`) et le bloc des notes datées (`DatedNotesBlock`, générique sur le code de son parent introuvable) passent dans `src/components/features/admin/display/`, employés par la page Mission, la vue détail d'un chantier, l'onglet CRA et la fiche d'un engagement, rendu des écrans existants inchangé ; l'ajout groupé des tâches et livrables reste propre aux chantiers
- **Projets publics** : projets de type `CLIENT` dont `ClientMeta.companyId` est le client ou l'intermédiaire de l'opportunité, lus sans table de lien ; rien n'est écrit sur le projet, qui reste la projection choisie pour le site
- **Menu** : la variante `missionClients` de l'union `AdminNavGroup` gagne `footerItems` (entrées statiques), rendu par `AdminSidebar` après les clients actifs, ou après « Aucun client actif ». « Historique » y entre avec le glyphe Lucide `History`, active sur la liste et les fiches. `adminPageTitleOf` rend « Historique »
- **Lien depuis le CRM** : la vue détail d'une opportunité acceptée ajoute la ligne « Journal » vers sa fiche, après « Suivi de mission », au texte du client final comme celle-ci (l'intitulé de l'opportunité sans client)
- **Entités MCP** (modèle : `src/server/mcp/missions/entities/workstream-note.ts`, `defineEntity`, `writeRecord`, `deleteRecord` ; descriptions en anglais, `.claude/rules/modelcontextprotocol-server/input-schema.md`) :
  - **`engagement-journal`**, identifiant = celui de l'opportunité acceptée : `fetch` (faits de l'opportunité, `exitRole`, `endMonth` en `YYYY-MM`, `details`, identifiants des notes ; un engagement sans journal répond introuvable et renvoie à `crm_create`) ; `query` (ordre de l'Historique, `order` qui l'inverse, filtre `contract`) ; `create` (`opportunityId`, champs optionnels, refusé sur un journal existant) ; `update` par le socle commun (`updateSchemaOf` : `fields.exitRole`, `fields.endMonth`, `fields.details`, ou `detailsSection` ; un journal absent renvoie à `crm_create`) ; `delete` nommé par l'intitulé de l'opportunité, refusé selon la règle de suppression ;
  - **`engagement-note`** : `create` (`opportunityId`, `text`, `date` du jour par défaut, journal créé s'il manque), `update`, `query` par `opportunityId`, `delete` nommé par le texte entier ;
  - les gardes et refus sont ceux des écritures de l'admin, rendus en message de l'outil ; les descriptions du domaine (`domain.ts`) comptent le journal parmi les fiches à Détails, et chaque entité documente ses champs, son tri et sa clé de suppression (`docs`) ; la pagination (`pageOf`) devient commune aux domaines `crm` et `missions`
- **Domaine** : entités du domaine `crm`. Toute clé qui le porte lit et écrit le journal (décision du propriétaire du 2026-12-17)
- **Assistant** : la fiche déclare sa fiche (`engagement-journal`, identifiant de l'opportunité) par le publieur commun `PageRecordPublisher` (`src/components/features/admin/detail/page-record.tsx`), comme la page Mission
- **Fil d'un run** : « Fiche écrite » mène à la fiche de l'engagement ; pour une note, par `/admin/historique/note/<id>`, qui redirige vers la fiche de son engagement ou rend 404
- **Reprise** (production, par les outils MCP ; aucune donnée réelle dans le dépôt). Dernières tâches du plan, chaque écriture suspendue à la Proposition acceptée du propriétaire, sans document de procédure dans le dépôt ; le plan vérifie d'abord que `crm_create` accepte une opportunité `ACCEPTEE` au démarrage passé et sans phase :
  - une session lit les fiches de la base Notion des projets clients et les sections « Mon expérience » des fiches entreprise, puis écrit hors dépôt un relevé par engagement : faits, bilan aux sept sections du gabarit, notes datées et écarts entre les sources ;
  - le propriétaire tranche chaque écart (date, rôle, effectif, stack) avant toute écriture ;
  - par Propositions acceptées, dans l'ordre : opportunités acceptées des engagements d'avant le CRM, opportunités existantes à compléter, journaux, puis retrait des sections « Mon expérience » des fiches entreprise ;
  - la partie technique d'une fiche Notion (stack, réalisations, impact) va sous « 🛠️ Technique », un sous-titre par projet ; ses liens restent à l'étude de cas ;
  - la base Notion des projets clients est ensuite verrouillée, et le toolkit l'annote gelée, comme les bases du suivi au sub-project 10
- **Données personnelles** : le journal porte la rémunération et le ressenti du propriétaire, et peut nommer des collègues. Le registre des traitements les ajoute au Traitement 7 (relations professionnelles) : collègues cités parmi les personnes concernées, finalité « bilan personnel des engagements », conservation « à définir », destinataires ceux qui lisent le CRM par ses outils

## Acceptance criteria

### Scénario 1 : historique de tout le parcours
**GIVEN** une alternance acceptée chez Initech (octobre 2020, fin septembre 2021), un CDI accepté chez Acme via Globex (avril 2022, fin octobre 2025) et une mission freelance acceptée chez Umbrella dont les phases couvrent janvier à juin 2026, plus une opportunité refusée
**WHEN** le propriétaire ouvre « Historique » sous « Suivi mission »
**THEN** la page liste 3 engagements, Umbrella en tête puis Acme puis Initech
**AND** la ligne Acme montre « via Globex », le badge CDI, la période « avr. 2022 → oct. 2025 » et sa durée
**AND** l'opportunité refusée n'y figure pas

### Scénario 2 : écrire le journal d'un CDI
**GIVEN** le CDI Acme sans journal
**WHEN** le propriétaire ouvre sa fiche puis « Modifier » sur la carte Journal
**THEN** l'éditeur montre les six titres du gabarit
**AND** après saisie du rôle de sortie, du mois de fin et d'un ressenti, la fiche montre le rôle de sortie, la fin et le bilan rendu
**AND** la ligne Acme de l'Historique passe à « Rempli »

### Scénario 3 : notes datées
**GIVEN** la fiche de la mission Umbrella sans journal
**WHEN** le propriétaire ajoute une note datée du 20 juin 2026
**THEN** la note s'affiche et le journal existe désormais, bilan au gabarit
**AND** le crayon puis la corbeille de sa ligne la modifient puis la suppriment, sans erreur

### Scénario 4 : rouvrir une mission terminée
**GIVEN** la mission Umbrella terminée, absente du menu « Suivi mission »
**WHEN** le propriétaire clique « Suivi de mission » sur sa ligne de l'Historique
**THEN** la page Mission d'Umbrella s'ouvre sur cette mission, avec ses phases, ses CRA et ses chantiers

### Scénario 5 : fin d'une mission freelance
**GIVEN** la fiche de la mission Umbrella
**WHEN** le propriétaire ouvre le formulaire du journal
**THEN** le formulaire n'a pas de champ de mois de fin
**AND** la fin affichée est celle de la dernière phase, 30 juin 2026

### Scénario 6 : supprimer un journal
**GIVEN** le journal Acme rempli, avec deux notes
**WHEN** le propriétaire supprime l'opportunité Acme depuis le CRM
**THEN** la suppression est refusée : « Supprimez d'abord le journal de cette expérience. »
**AND** la corbeille de la ligne Acme de l'Historique, confirmée, supprime le bilan et les deux notes, et la cellule Journal de la ligne revient vide (`EmptyValue`)

### Scénario 7 : lien depuis l'opportunité
**GIVEN** l'opportunité acceptée Acme dans le CRM
**WHEN** le propriétaire ouvre sa vue détail
**THEN** la ligne « Journal » mène à la fiche de l'engagement

### Scénario 8 : écrire un journal par les outils
**GIVEN** un CDI accepté fictif chez Acme, sans journal, et une clé du domaine `crm`
**WHEN** un agent appelle `crm_create` (entité `engagement-journal`, `opportunityId`, `exitRole`), puis `crm_update` avec `detailsSection` « Ressenti »
**THEN** `crm_fetch` rend le rôle de sortie et un bilan dont seule la section « Ressenti » est remplie
**AND** la fiche de l'admin montre le même bilan

### Scénario 9 : note datée par les outils
**GIVEN** une mission freelance fictive acceptée chez Umbrella, sans journal
**WHEN** un agent appelle `crm_create` (entité `engagement-note`, `opportunityId`, `text`)
**THEN** la note est datée du jour et le journal existe
**AND** `crm_query` (entité `engagement-note`, `opportunityId`) la liste

### Scénario 10 : refus des agents
**GIVEN** une opportunité fictive refusée, la mission Umbrella et le journal rempli d'Acme
**WHEN** un agent écrit un journal sur la première, un mois de fin sur la seconde, puis demande `crm_delete` du journal d'Acme
**THEN** chaque appel est refusé avec son motif, sans rien écrire
**AND** le journal vide d'un autre engagement se supprime avec l'intitulé exact de son opportunité

### Scénario 11 : contexte et fil
**GIVEN** la fiche de l'engagement Acme ouverte
**WHEN** le propriétaire écrit à l'assistant
**THEN** le message envoyé nomme la fiche `engagement-journal` d'Acme
**AND** dans le fil d'un run qui a écrit une note, « Fiche écrite » ouvre la fiche de son engagement

### Scénario 12 : reprise en production
**GIVEN** les relevés de reprise validés par le propriétaire
**WHEN** les Propositions sont acceptées et écrites
**THEN** l'Historique de production liste chaque engagement repris, avec un journal « Rempli »
**AND** aucune fiche entreprise ne garde de section « Mon expérience »
**AND** la base Notion des projets clients est verrouillée

## Tests à écrire

### Unit
- `src/lib/crm/engagements.test.ts` :
  - la période d'une mission freelance va du début de sa première phase à la fin de sa dernière
  - sans phase, la période d'une mission freelance suit `startMonth` et `durationMonths`, sans fin si la durée manque
  - la période d'un CDI va de `startMonth` à `endMonth`, un CDI sans fin est en cours, un engagement au démarrage futur ne l'est pas
  - l'historique trie par début décroissant, les engagements sans début en dernier
  - un journal vide, réduit au gabarit ou aux sections vidées est à écrire, un bilan écrit, sous un titre ou hors titre, est « Rempli »
- `src/lib/admin/page-title.test.ts` : rend « Historique » pour la liste et pour une fiche
- `src/config/admin-nav-items.test.ts` : le groupe « Suivi mission » se termine par l'entrée « Historique »
- `src/lib/assistant/page-context.test.ts` : la fiche d'un engagement nomme la fiche `engagement-journal` et son identifiant
- `src/server/mcp/crm/delete-refusals.test.ts` : un journal avec un rôle de sortie, un mois de fin, un bilan écrit ou des notes est refusé, un journal vide ne l'est pas
- `src/server/actions/opportunities.test.ts` : la suppression d'une opportunité qui porte un journal rend le message `has_journal`

### Integration
- `src/server/crm/engagement-journals.integration.test.ts` :
  - crée le journal d'un CDI accepté avec le gabarit à sa première écriture, puis le met à jour
  - refuse le journal d'une opportunité non acceptée
  - refuse un mois de fin sur un contrat freelance, et un mois de fin avant le démarrage
  - refuse un enregistrement sur une version périmée de la fiche
  - ajouter une note sur un engagement sans journal crée le journal ; une note se modifie et se supprime
  - supprimer un journal emporte ses notes et laisse l'opportunité
  - une opportunité qui porte un journal ne se supprime pas (`has_journal`) et ne quitte pas le statut acceptée
- `src/server/mcp/crm/tools.integration.test.ts` :
  - `crm_create` puis `crm_fetch` d'un journal rendent les faits de l'opportunité et le bilan au gabarit
  - `crm_update` avec `detailsSection` ne change que la section visée
  - `crm_create` d'une note sur un engagement sans journal crée le journal
  - refuse un journal sur une opportunité non acceptée, un second `crm_create` du même journal, et le `crm_delete` d'un journal rempli ; supprime un journal vide
  - la liste des outils correspond au snapshot régénéré
- `src/server/queries/engagements.integration.test.ts` :
  - liste les opportunités acceptées de tout contrat, sans les autres statuts, dans l'ordre de l'historique
  - donne le lien de suivi à une mission freelance suivie seulement
  - rattache les projets clients dont l'entreprise est le client ou l'intermédiaire de l'opportunité
- `src/server/actions/engagements.test.ts` :
  - enregistre le journal et revalide l'Historique et la fiche
  - renvoie l'erreur du champ pour un mois de fin refusé

## Edge cases

- **Opportunité acceptée sans contrat** : traitée hors freelance (fin lue sur le journal), sans badge de contrat
- **Engagement sans démarrage ni phase** : en fin de liste, période « Non renseignée »
- **Mission freelance sans client ni intermédiaire** : pas de lien de suivi (`missionHrefOf` nul), le journal reste disponible
- **Deux engagements chez la même entreprise** : chacun liste les mêmes projets publics
- **Opportunité acceptée qui porte un journal** : son statut ne quitte pas « Acceptée » tant que le journal existe (refus « Supprimez d'abord le journal de cette expérience. ») ; une opportunité jamais acceptée refuse toute écriture du journal
- **Mois de fin d'un CDI devenu freelance** : il n'est plus lu, la fin vient des phases
- **Dernière note supprimée** : le journal reste, son bloc Notes vide
- **Journal supprimé puis note ajoutée** : le journal renaît au gabarit
- **Engagement sans fiche Notion** (mission courte, stage) : la reprise crée l'opportunité et un journal réduit aux faits connus, à écrire jusqu'à ce que le propriétaire le complète
- **Deux fiches entreprise pour un engagement via une ESN** : leurs deux sections « Mon expérience » se fondent dans le même journal
- **Note supprimée puis lien du fil** : `/admin/historique/note/<id>` rend 404

## Architectural decisions

### Décision : où vit le vécu d'un engagement

**Options envisagées :**
- **A. Journal 1 pour 1 avec l'opportunité acceptée** : rien n'est ressaisi ; les engagements d'avant le CRM se saisissent en opportunités acceptées
- **B. Fiche engagement autonome rattachée à l'entreprise** : indépendante du CRM, mais l'entreprise, le contrat, le rôle et les dates se ressaisissent à côté de l'opportunité
- **C. Colonnes du journal sur `Opportunity`** : pas de table, mais des champs sans sens avant l'acceptation, et un formulaire et des outils d'opportunité qui portent un texte privé

**Choix : A** (décision du propriétaire du 2026-12-17)

**Rationale :**
- L'opportunité acceptée porte déjà les faits de l'engagement, pour le freelance comme pour le CDI
- Le vécu est propre à une période et à un contrat : il ne tient ni sur la fiche entreprise, ni sur le projet public, qui montre ce que le propriétaire choisit de dire

### Décision : clé du journal

**Options envisagées :**
- **A. Identifiant de l'opportunité comme clé primaire** : une seule adresse pour la fiche, que le journal existe ou non, et le même identifiant pour les outils et les liens
- **B. Identifiant propre et `opportunityId` unique** : convention des autres modèles, mais deux identifiants pour une même fiche

**Choix : A**

**Rationale :**
- La relation est 1 pour 1 et le journal n'a pas de vie hors de son opportunité
- La page s'ouvre avant la première écriture, par l'identifiant de l'opportunité

### Décision : forme du bilan

**Options envisagées :**
- **A. Champ `details` à gabarit, comme les fiches du CRM** : même éditeur, même rendu, même remplacement de section par les agents (`detailsSection`)
- **B. Champ propre et remplacement de section dédié** : un second mécanisme pour le même rôle

**Choix : A** (demande du propriétaire du 2026-12-17 : réutiliser l'existant)

**Rationale :**
- Le bilan joue le rôle des Détails d'une fiche : un texte à sections qu'un agent complète section par section
- Le socle des outils (`updateSchemaOf`, `resolveDetailsSection`) le prend en charge sans code nouveau

### Décision : suppression du journal

**Options envisagées :**
- **A. Comme un chantier** : dans l'admin, confirmation et notes emportées ; refusée aux agents tant que le journal n'est pas vide ; l'opportunité refusée tant qu'elle porte un journal
- **B. Jamais supprimé** : le bilan se vide, mais l'admin perd une action que toutes les autres fiches ont
- **C. Refus tant qu'il a des notes**, même dans l'admin : supprimer chaque note d'abord

**Choix : A** (décision du propriétaire du 2026-12-17)

**Rationale :**
- C'est la règle de l'app : ce qu'une fiche possède part avec elle, ce qui la référence la retient, et les agents ne suppriment pas une trace
- Les notes appartiennent au journal comme celles d'un chantier

### Décision : projets publics d'un engagement

**Options envisagées :**
- **A. Dérivés par entreprise** : aucun lien à tenir, mais deux engagements chez la même entreprise partagent leurs projets
- **B. Lien explicite entre journal et projets** : exact, mais une table et un sélecteur de plus pour un cas qu'aucun engagement ne présente

**Choix : A**

**Rationale :**
- Chaque engagement repris a un projet client rattaché à son client ou à son ESN
- Le lien explicite s'ajoutera le jour où deux engagements partageront une entreprise

### Décision : exposition du journal aux agents

**Options envisagées :**
- **A. Entités du domaine `crm`** : l'IA aide à remplir le journal comme les autres fiches, mais toute clé du CRM lit la rémunération et le ressenti
- **B. Aucun outil MCP** : rien ne sort vers un agent, mais la reprise et toute aide de l'IA se font à la main dans l'admin

**Choix : A** (décision du propriétaire du 2026-12-17)

**Rationale :**
- Le journal est une section à remplir comme une autre, et l'aide de l'IA en est l'usage attendu
- Les clés sont déjà limitées par domaine : le propriétaire choisit quelles clés portent le CRM

### Décision : reprise par les outils ou par script

**Options envisagées :**
- **A. Outils MCP, une Proposition par écriture** : une dizaine de fiches, chaque texte relu par le propriétaire avant écriture
- **B. Script jetable chargé en production**, comme au sub-project 10 : utile au volume, mais un fichier à charger sur le serveur pour quelques fiches

**Choix : A**

**Rationale :**
- Le volume est faible et chaque bilan porte des écarts que le propriétaire tranche fiche par fiche
- Les outils de ce sub-project rendent le script inutile
