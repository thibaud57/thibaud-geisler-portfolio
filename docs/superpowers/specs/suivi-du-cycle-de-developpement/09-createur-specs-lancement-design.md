---
feature: "Feature 9 : Suivi du cycle de développement"
subproject: "createur-specs-lancement"
goal: "Lancer depuis l'admin une session de rédaction sur un projet (document, découpage d'une feature, spec rapide), avec sa consigne et ses sources, depuis l'écran « Specs & docs » ou depuis une carte sans spec."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "sonnet"
effort: "high"
depends_on: ["01-projets-fiche-journal-design.md", "02-cartes-donnees-mcp-design.md", "03-ecran-kanban-design.md", "04-runs-de-carte-design.md", "05-fil-run-dev-design.md", "07-audits-depots-design.md"]
date: "2026-12-22"
---

# Lancement d'une session de specs

## Scope

Couvre l'écran « Specs & docs » (liste des sessions), le formulaire de lancement avec ses sources, l'enregistrement d'une session et le lancement d'une spec rapide depuis une carte. Exclus : la page d'une session, sa pull request, ses cartes et sa retouche (`createur-specs-session`) ; la conservation des sources, qui servent à la session seule ; toute évolution d'`agent-os`, dont les trois sessions existent déjà.

### État livré

À la fin de ce sub-project, on peut : ouvrir « Specs & docs », lancer le découpage d'une feature du projet « Agent de veille » avec une consigne, un PDF et une URL, la voir « En file » dans la liste puis suivre son fil. Depuis une carte sans spec, on lance sa spec rapide en choisissant sa feature.

## Dependencies

- `01-projets-fiche-journal-design.md` (statut: approved) : projets et leur dépôt, leur suppression
- `02-cartes-donnees-mcp-design.md` (statut: approved) : carte, référence d'un sub-project
- `03-ecran-kanban-design.md` (statut: approved) : fiche d'une carte, projets proposés à un formulaire
- `04-runs-de-carte-design.md` (statut: approved) : bouton de lancement d'une carte
- `05-fil-run-dev-design.md` (statut: approved) : fil d'un run de dev, panneau des runs actifs
- `07-audits-depots-design.md` (statut: approved) : lecture groupée des runs, listes groupées par projet, indicateurs

## Références de design

- **Maquette** : `isSpecs`, liste (`specLaunchView`) et formulaire « Nouvelle session »
- **Design system** : `DataTable`, `FactCard`, `Dialog`, `Select`, `Combobox`, `Textarea`, `FileDropZone`, `InputGroup`, `Attachment`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`, `.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`

## Files touched

**Données et domaine**
- **À modifier** : `prisma/schema.prisma` (enums `DevSpecSessionType`, `DevDocument` ; modèle `DevSpecSession`), `prisma/seed.ts` ; **à créer** : sa migration
- **À modifier** : `src/lib/ids.ts`, `src/server/agent-os/client.ts`, `client.test.ts` (`listFeatures`)
- **À créer** : `src/lib/dev/spec-sessions.ts`, `spec-sessions.test.ts` (libellés, titre d'une session, consigne et adresses réunies)
- **À créer** : `src/lib/schemas/dev-spec-session.ts`, `dev-spec-session.test.ts`
- **À créer** : `src/server/dev/spec-sessions.ts`, `spec-sessions.integration.test.ts`, `src/server/queries/dev-spec-sessions.ts`
- **À modifier** : `src/server/record-version.ts` (`DevSpecSession` verrouillable), `src/server/queries/dev-cards.ts` (session active d'une carte), `src/server/dev/dev-runs.ts` et ses tests (sessions dans la lecture groupée), `src/server/dev/dev-projects.ts` et ses tests, `src/server/actions/dev-projects.ts`, `dev-projects.types.ts`, `src/server/mcp/dev/delete-refusals.ts`, `src/server/mcp/dev/entities/dev-project.ts` (refus `has_sessions`), `src/server/queries/active-runs.ts`, `src/lib/agent-jobs/active-runs.ts` et ses tests, `src/lib/schemas/active-runs.ts`, `src/lib/dev/card-runs.ts` et ses tests, `src/server/dev/card-runs.ts`

**Écrans**
- **À modifier** : `src/config/admin-nav-items.ts`, `src/lib/admin/routes.ts`, `src/lib/admin/toasts.ts` et leurs tests
- **À créer** : `src/server/actions/dev-spec-sessions.ts`, `dev-spec-sessions.types.ts`, `dev-spec-sessions.test.ts`
- **À créer** : `src/app/admin/(protected)/api/dev/projects/[id]/features/route.ts` (features d'un dépôt, lues par le formulaire)
- **À créer** : `src/app/admin/(protected)/dev/specs/page.tsx`, `loading.tsx`
- **À créer** : `src/components/features/admin/dev/specs/` : `SpecSessionsTable.tsx`, `spec-session-table-widths.ts`, `SpecSessionIndicators.tsx`, `NewSpecSessionDialog.tsx`, `SourcesField.tsx`
- **À modifier** : `src/components/features/admin/form/FileDropZone.tsx` (plusieurs fichiers), `src/lib/assistant/attachments.ts` et ses tests (refus de nombre commun à l'assistant et aux sources)
- **À créer** : `src/components/features/admin/agents/PromptAttachmentItem.tsx` (ligne d'une pièce) ; **à modifier** : `ChatPrompt.tsx` (même dossier)
- **À modifier** : `src/components/features/admin/dev/cards/use-dev-card-run.tsx`, `dev-card-detail.tsx`, `use-dev-card-detail.tsx`, `src/components/features/admin/agents/ActiveRunsPanel.tsx`, `src/components/features/admin/dev/projects/DeleteDevProjectDialog.tsx`

**Recette et docs**
- **À modifier** : `src/testing/prisma.ts`, `src/testing/test-tables.ts`, `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/scripts/_agent-os.mjs`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`

## Architecture approach

- **`DevSpecSession`** : projet (`Restrict`), type (`DOCUMENT`, `DECOUPAGE`, `SPEC_RAPIDE`), feature et si elle est nouvelle, document, titre et slug d'une spec rapide, consigne, carte d'origine (`SetNull`), puis le run : `runId` unique, état, raison d'échec, abandon, date de création chez `agent-os` (qui ordonne les sessions). Les noms des sources sont gardés pour la page de la session, jamais leur contenu ni leur lien vers `agent-os`
- **Trois sessions**, celles d'`agent-os` :

| Session | Ce qu'elle demande en plus de Projet et Feature |
|---|---|
| Rédiger un document | le document : BRAINSTORM, ARCHITECTURE, DESIGN, PRODUCTION ou VERSIONS |
| Découper une feature | rien |
| Spec rapide | un titre et une consigne, tous deux obligatoires |

- **« Spec rapide »** au lieu du « Ticket rapide » de la maquette : c'est le mot qu'emploie déjà Telegram et une carte n'est pas un ticket. Son titre, absent de la maquette, nomme la branche et la session
- **Feature** : liste lue par `agent-os` dans la BRAINSTORM du dépôt, MVP puis Post-MVP, plus « Nouvelle feature » et son nom. Sans BRAINSTORM, seule « Nouvelle feature » est proposée. Pour un découpage, première feature sans carte présélectionnée. `agent-os` tire la branche du nom : une nouvelle feature doit donner un slug non vide, une fois retirés « Feature N : », les parenthèses et la suite d'un tiret long
- **Lecture des features** par une route et non une Server Action : le formulaire la relit à chaque changement de projet (`.claude/rules/nextjs/server-actions.md`)
- **Sources** : cinq fichiers au plus, par le dépôt de pièces des saisies (`usePromptAttachments`, `src/hooks/use-prompt-attachments.ts`), réemployé tel quel. Les adresses rejoignent la fin de la consigne, seul canal qu'`agent-os` leur donne ; le compteur porte sur les deux, 1500 caractères au plus
- **Saisie** : `agent-os` n'accepte aucun caractère de contrôle ni invisible hors du retour à la ligne. La consigne est normalisée avant sa mesure (CRLF vers LF, tabulations et invisibles vers une espace), le titre et le nom d'une nouvelle feature tiennent sur une ligne
- **Lancement** : projets non archivés qui ont un dépôt. Refus d'`agent-os` traduits : session déjà au travail sur les mêmes documents, branche déjà poussée, pull request ouverte, pièce expirée, quota. La clé d'idempotence part avec le formulaire et n'est oubliée qu'au succès
- **Depuis une carte** : sans sub-project ni issue Sentry, « Lancer » devient « Rédiger la spec ». Il ouvre le même formulaire, déjà rempli : spec rapide, projet, titre de la carte, notes en consigne. La feature, qu'une carte ne connaît pas, reste à choisir. Sans notes, la consigne aussi est à écrire. La carte d'origine est gardée dans l'app seule (`agent-os` refuse une carte sur ces runs), `createur-specs-session` lui rattachera la spec produite. Une carte n'a qu'une session active
- **Liste** : groupée par projet, quatre indicateurs, colonnes Session, Type, Mise à jour et État de la maquette. « Résultat » et « PR à relire » arrivent avec la pull request. Un clic ouvre le fil jusqu'à ce que la page de session existe. Ce fil a ses textes de file, d'échec et d'arrêt, qui renvoient au panneau des runs, seul endroit d'où relancer une session
- **Titre d'une session** : ce qu'elle produit, sans le nom du projet (document : son fichier ; découpage : la feature ; spec rapide : son titre, sinon le slug d'une session lancée hors de l'admin, qui n'a pas de titre)
- **Lecture des runs** : la page commune couvre aussi les sessions, y compris celles lancées hors de l'admin sur un dépôt suivi (nom du dépôt comparé sans la casse). Une retouche demandée sur Telegram (`parent_run_id`) est ignorée ici, `createur-specs-session` la rattache à sa session. Une session abandonnée hors de l'admin ou dont `agent-os` a purgé le run est soldée, sa carte se libère

## Acceptance criteria

### Scénario 1 : découper une feature
**GIVEN** le projet « Agent de veille », dont la BRAINSTORM a la feature « Alertes » au Post-MVP
**WHEN** le propriétaire lance « Découper une feature » sur « Alertes », avec une consigne, un PDF et une adresse
**THEN** `agent-os` reçoit la feature exacte, la pièce déposée et la consigne suivie de l'adresse
**AND** la session « Alertes » est en tête de son groupe, « En file » ou « En cours »

### Scénario 2 : nouvelle feature
**GIVEN** un projet dont le dépôt n'a pas de BRAINSTORM
**WHEN** le propriétaire ouvre le formulaire sur ce projet
**THEN** seule « Nouvelle feature » est proposée et son nom est obligatoire

### Scénario 3 : depuis une carte
**GIVEN** la carte C-31 « Alerte envoyée deux fois », notes remplies, sans sub-project ni issue Sentry
**WHEN** le propriétaire clique « Rédiger la spec »
**THEN** le formulaire s'ouvre sur une spec rapide, avec le projet, le titre et les notes de la carte, la feature à choisir
**AND** une fois lancée, la fiche de la carte montre la session en cours à la place du bouton

### Scénario 4 : trop de texte
**GIVEN** une consigne et trois adresses qui dépassent ensemble 1500 caractères
**WHEN** le propriétaire lance la session
**THEN** le formulaire garde tout et dit de raccourcir, rien n'est envoyé

### Scénario 5 : fichier refusé
**GIVEN** un fichier `.docx`
**WHEN** le propriétaire le dépose
**THEN** il est marqué « Format non pris en charge » et ne part pas avec la session

### Scénario 6 : branche déjà poussée
**GIVEN** un découpage de la même feature déjà poussé sur GitHub
**WHEN** le propriétaire en lance un second
**THEN** un message dit que la branche existe déjà et invite à reprendre sa session ou à supprimer la branche

## Tests à écrire

### Unit
- `src/lib/dev/spec-sessions.test.ts` : titre d'une session par type ; consigne et adresses réunies, sans adresse aucun ajout ; notes d'une carte normalisées puis tronquées
- `src/lib/schemas/dev-spec-session.test.ts` : champs exigés par type ; consigne tapée normalisée avant sa mesure ; borne commune à la consigne et aux adresses ; titre et nom de feature sur une ligne et de slug non vide ; adresse sans `http` refusée
- `src/lib/dev/card-runs.test.ts` : une carte sans référence propose la spec, plus rien pendant sa session
- `src/server/actions/dev-spec-sessions.test.ts` : chaque refus d'`agent-os` rend son message sans perdre la saisie

### Integration
- `src/server/dev/spec-sessions.integration.test.ts` (`agent-os` simulé) :
  - enregistre la session avec son run, rien si `agent-os` refuse
  - une seule session active par carte
  - rattache une session lancée hors de l'admin, avec sa feature
  - complète une session que la lecture a déjà rattachée
  - solde une session purgée ou abandonnée ailleurs et libère sa carte
  - refuse de supprimer un projet qui a une session

## Edge cases

- **`agent-os` injoignable à l'ouverture** : « Features indisponibles pour le moment. », lancement impossible, saisie gardée
- **Fermer le formulaire pendant un envoi** : l'envoi s'arrête, `agent-os` purge lui-même une pièce orpheline
- **Notes de carte trop longues** : tronquées à la borne, dit sous le champ
- **Projet qui a une session** : il ne se supprime plus, « Ce projet a des sessions : archivez-le. », même règle que pour ses cartes
- **Second lancement pendant que le premier travaille** : « Une session travaille déjà sur ces documents »
- **Session purgée par `agent-os` avant sa fin** : soldée comme abandonnée, sa carte peut en relancer une
- **Feature renommée entre-temps** : la session part sur le titre lu à l'ouverture, la commande tranche
- **Adresse tapée non ajoutée** : le lancement s'arrête, le champ dit « Cliquez sur « Ajouter » ou videz le champ »

## Architectural decisions

### Décision : adresses des sources

**Options envisagées :**
- **A. À la fin de la consigne** : le contrat d'`agent-os` ne change pas, la borne de 1500 caractères est partagée
- **B. Un champ à part chez `agent-os`** : une borne propre, mais une évolution du contrat pour un texte que la session lit de la même façon

**Choix : A**

**Rationale :**
- La commande lit les adresses où qu'elles soient dans le message
- Trois ou quatre adresses laissent plus de 1000 caractères de consigne
