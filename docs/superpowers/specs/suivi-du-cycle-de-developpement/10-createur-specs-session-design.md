---
feature: "Feature 9 : Suivi du cycle de développement"
subproject: "createur-specs-session"
goal: "Donner sa page à une session de specs : l'échange avec elle, son avancement, ses sources et son résultat, puis poser les cartes des specs qu'elle a écrites."
status: "approved"
complexity: "L"
tdd_scope: "full"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["01-projets-fiche-journal-design.md", "02-cartes-donnees-mcp-design.md", "03-ecran-kanban-design.md", "04-runs-de-carte-design.md", "05-fil-run-dev-design.md", "06-webhook-pull-request-design.md", "09-createur-specs-lancement-design.md"]
date: "2026-12-22"
---

# Page d'une session de specs

## Scope

Couvre la page d'une session (échange, réponses, retouche, arrêt, relance), sa pull request, les cartes de ses specs, la spec rattachée à la carte qui l'a demandée, puis dans la liste la colonne « Résultat » et l'indicateur « PR à relire ». Exclus : l'édition des documents dans l'app, qui restent dans le dépôt ; leur relecture, qui se fait sur la pull request ; toute évolution d'`agent-os`, dont la retouche et la liste des specs produites existent déjà.

### État livré

À la fin de ce sub-project, on peut : ouvrir la session « Alertes », répondre à ses questions une à une, la voir ouvrir sa pull request et poser deux cartes en Backlog, lui demander une retouche en une phrase, puis merger et retrouver les cartes en « Prêt ».

## Dependencies

- `01-projets-fiche-journal-design.md` (statut: approved) : projets, en-tête d'une page de fiche
- `02-cartes-donnees-mcp-design.md` (statut: approved) : création d'une carte, un sub-project par carte
- `03-ecran-kanban-design.md` (statut: approved) : fiche d'une carte, adresse d'un fichier du dépôt
- `04-runs-de-carte-design.md` (statut: approved) : refus traduits, abandon, run qu'une carte peut lancer
- `05-fil-run-dev-design.md` (statut: approved) : chaîne de runs, tâches, sous-agents, images, réponses
- `06-webhook-pull-request-design.md` (statut: approved) : enregistrement et état d'une pull request
- `09-createur-specs-lancement-design.md` (statut: approved) : sessions, liste, carte d'origine

## Références de design

- **Maquette** : page d'une session (`specSessionView`), colonne « Résultat » et indicateurs de `specLaunchView`
- **Design system** : `Breadcrumb`, `Card`, `Bubble`, `Message`, `Trace`, `Questionnaire`, `Attachment`, `Prompt Input`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`, `.claude/rules/shadcn-ui/admin.md`

## Files touched

**Données et domaine**
- **À modifier** : `prisma/schema.prisma` (modèle `DevSpecTurn`, `DevSpecSession.pullRequestId`, `DevCard.specSessionId`) ; **à créer** : sa migration
- **À modifier** : `src/lib/agent-jobs/thread.ts`, `thread.test.ts` (réponses données sur un questionnaire)
- **À créer** : `src/lib/dev/produced-specs.ts`, `produced-specs.test.ts` (specs produites vers cartes)
- **À modifier** : `src/server/dev/spec-sessions.ts`, `src/server/dev/dev-runs.ts`, `src/server/dev/pull-requests.ts`, `src/lib/dev/pull-requests.ts`, `src/lib/dev/card-runs.ts`, `src/lib/dev/spec-sessions.ts` et leurs tests, `src/server/dev/card-runs.ts`, `prisma/seed.ts`
- **À modifier** : `src/server/queries/dev-spec-sessions.ts`, `src/server/queries/dev-cards.ts` (lien vers une spec pas encore mergée)

**Écrans**
- **À créer** : `src/app/admin/(protected)/dev/specs/[id]/page.tsx`, `loading.tsx`
- **À créer** : `src/components/features/admin/dev/specs/` : `SpecSessionPage.tsx`, `SessionConversation.tsx`, `SessionResultCard.tsx`, `SessionSourcesCard.tsx`
- **À modifier** : `SpecSessionsTable.tsx`, `spec-session-table-widths.ts`, `SpecSessionIndicators.tsx` (même dossier)
- **À modifier** : `src/components/features/admin/agents/ThreadQuestionnaire.tsx`, `ThreadContentItem.tsx` (réponses données)
- **À modifier** : `src/server/actions/dev-spec-sessions.ts`, `dev-spec-sessions.types.ts`, `dev-spec-sessions.test.ts` (retouche)
- **À modifier** : `src/components/features/admin/agents/ActiveRunsPanel.tsx`, `src/components/features/admin/dev/cards/use-dev-card-run.tsx` (une session s'ouvre sur sa page), `dev-card-detail.tsx`, `src/lib/admin/routes.ts`, `src/lib/admin/toasts.ts`

**Recette et docs**
- **À modifier** : `src/testing/prisma.ts`, `src/testing/test-tables.ts`, `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/scripts/_agent-os.mjs`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`

## Architecture approach

- **Une page, pas une fenêtre** : une session est un échange de plusieurs questions, comme sur la maquette. Le panneau des runs et la carte y mènent ; la fenêtre du 05 reste aux cartes et aux audits
- **Échange** : la consigne du propriétaire, puis le fil commun (`agents-internes/10`), lu par `reduceThread` sur les runs de tous les tours : texte gardé en entier, étapes d'outils et sous-agents, images (chacune retirée à la réponse qui la suit), messages du propriétaire en bulle, questions avec la réponse donnée. Le message en cours se tape et « Le run travaille… » s'affiche au pied
- **Répondre** : une question par ses options ou la saisie, plusieurs par le questionnaire. Ici ou sur Telegram, la première réponse compte
- **Retouche** : sur une session terminée, la saisie devient « Demander une retouche… ». `agent-os` reprend la même session sur la même branche et met à jour la pull request. Chaque retouche est un tour de la session (`DevSpecTurn`), avec son message ; celle demandée depuis Telegram se lit dans l'échange comme les autres, par son événement `message`. Les tours suivent la date de création d'`agent-os`
- **Session en échec ou arrêtée** : la saisie reste ouverte, seul moyen de répondre à une question restée en texte. `agent-os` relance le même run avec le message : aucun tour de plus, le message est gardé sur le tour. S'il le refuse (`not_retouchable`), seul « Relancer » reste
- **Saisie pendant le travail** : active en `hold`, l'envoi retenu. Elle se ferme une fois la pull request mergée ou fermée (« La pull request est close : lancez une nouvelle session. »). Une session abandonnée n'a plus de saisie
- **À droite** : « Avancement » (tâches de la session), « Sources » (noms gardés au lancement), « Résultat » (pull request et son état, specs écrites, cartes)
- **Pull request** : rattachée à la fin du run par l'adresse qu'il rend. Le webhook du 06 enregistre aussi les branches `docs/…` d'un dépôt suivi, pour qu'un merge lu avant la fin du run ne se perde pas
- **Cartes** : posées à la fin d'un découpage ou d'une spec rapide, une par spec produite :
  - titre et objectif de la spec, type Feature, priorité Moyenne, « Backlog », ses dépendances dans les notes ;
  - une spec dont le sub-project a déjà une carte n'en crée pas : une retouche n'ajoute que les nouvelles ;
  - une session lancée depuis une carte rattache la spec à **cette** carte, sans en créer d'autre ;
  - une spec dont la référence ne suit pas le format des cartes est écartée
- **Gardé dans l'app** : les tours et la pull request. Chaque carte retient la session qui a écrit sa spec. Le résultat se lit sur ces cartes, il reste donc là après la purge d'`agent-os`
- **« Prêt » au merge** : un run part de `develop`, donc une spec non mergée ne peut pas encore être implémentée. Au merge de la pull request de la session, ses cartes en « Backlog » passent « Prêt ». D'ici là, ou si elle est fermée sans merge, la fiche dit « Spec pas encore mergée. » à la place de « Lancer »
- **Liens vers une spec** : le fichier sur `develop` une fois mergée, la pull request sinon, fermée comprise
- **Arrêter, relancer, abandonner** : comme une carte. Abandonner une retouche rend la session à son état terminé d'avant ; abandonner le premier run la laisse en liste, sans action
- **Liste** : colonne « Résultat » (« PR #191 », nombre de cartes dessous), indicateur « PR à relire »

## Acceptance criteria

### Scénario 1 : répondre à la session
**GIVEN** la session « Alertes » en attente, avec deux questions
**WHEN** le propriétaire répond aux deux dans le questionnaire
**THEN** la session repart, l'échange garde les questions et les réponses données

### Scénario 2 : cartes d'un découpage
**GIVEN** la même session terminée, deux specs produites, `alertes/01-schema` et `alertes/02-ecran`
**WHEN** le propriétaire ouvre sa page ou le Kanban
**THEN** deux cartes sont en « Backlog », au titre de chaque spec, la seconde notée comme dépendant de la première
**AND** « Résultat » montre la pull request, les deux specs et les deux cartes

### Scénario 3 : retouche
**GIVEN** cette session terminée, sa pull request ouverte
**WHEN** le propriétaire écrit « Ajoute une spec pour l'e-mail de résumé »
**THEN** le message rejoint l'échange, la session reprend sur la même branche
**AND** à sa fin, une seule carte de plus est posée

### Scénario 4 : merge
**GIVEN** les trois cartes en « Backlog »
**WHEN** la pull request de la session est mergée
**THEN** elles passent « Prêt » et la saisie se ferme

### Scénario 5 : spec d'une carte existante
**GIVEN** une spec rapide lancée depuis C-31
**WHEN** elle se termine
**THEN** C-31 porte le sub-project de la spec, ses liens Spec et Plan
**AND** aucune autre carte n'est créée

### Scénario 6 : session d'un document
**GIVEN** une session « ARCHITECTURE.md » terminée
**WHEN** le propriétaire ouvre sa page
**THEN** « Résultat » montre la pull request, sans parler de cartes

### Scénario 7 : session ancienne
**GIVEN** une session terminée depuis 40 jours, purgée chez `agent-os`
**WHEN** le propriétaire l'ouvre
**THEN** la consigne, les sources et le résultat sont là, avec « L'échange n'est gardé que 30 jours. »

### Scénario 8 : session en échec
**GIVEN** une session en échec, sa dernière question restée en texte
**WHEN** le propriétaire écrit sa réponse
**THEN** le message rejoint l'échange et le même run repart

## Tests à écrire

### Unit
- `src/lib/agent-jobs/thread.test.ts` : une question répondue garde sa réponse, choix ou texte libre
- `src/lib/dev/produced-specs.test.ts` :
  - spec vers carte, dépendances en notes, titre absent remplacé par le slug
  - specs déjà portées par une carte écartées
  - référence hors du format des cartes écartée
- `src/lib/dev/pull-requests.test.ts` : une branche `docs/…` est enregistrée sans carte
- `src/server/actions/dev-spec-sessions.test.ts` : refus d'une retouche traduits, message gardé

### Integration
- `src/server/dev/spec-sessions.integration.test.ts` :
  - pose les cartes une seule fois, même sous deux lectures simultanées
  - une retouche n'ajoute que les nouvelles specs
  - rattache la spec à la carte d'origine, même déplacée entre-temps
  - enregistre une retouche demandée hors de l'admin
  - relance le même run avec le message, sans tour de plus
  - une retouche abandonnée, ici ou ailleurs, rend la session à son état terminé
- `src/server/dev/pull-requests.integration.test.ts` :
  - merge d'une session : cartes en « Backlog » vers « Prêt », les autres inchangées
  - merge reçu avant la fin du run : état final correct

## Edge cases

- **Sub-project de la spec déjà pris par une autre carte**, pour une spec rapide lancée depuis une carte : la carte d'origine reste sans référence, « Résultat » nomme l'autre carte
- **Carte d'origine supprimée** : la spec crée une carte, comme un découpage
- **Session terminée sans rien écrire** : « Rien à relire », ni pull request ni carte
- **Spec retirée par une retouche** : sa carte reste, le propriétaire décide
- **Spec ancienne, sans carte, retouchée par une session** : elle reçoit une carte, le propriétaire la supprime
- **Carte d'une spec supprimée** : la spec quitte « Résultat », elle reste dans la pull request
- **Projet déplacé vers un autre dépôt** : la session garde ses liens

## Points à trancher avant l'implémentation

Nés du fil commun (`agents-internes/10`), à poser au propriétaire avant la première tâche :

- **`DevSpecTurn.resumes`** : l'événement `message` d'`agent-os` porte déjà le texte envoyé, rien ne lirait plus ce champ. Le retirer du modèle ?
- **Trombone d'une session** : la saisie commune en a un, `requestFollowUp` ne transporte aucune pièce. Transmettre les pièces ou masquer le trombone ?
- **Saisie d'une session en échec ou arrêtée** : `runPromptModeOf` la ferme, la spec la garde ouverte. Quelle variante du mode pour une session ?
- **Images de l'échange** : la spec retire chacune à la réponse qui la suit, une première version les gardait toutes. Laquelle retenir ?

Nés du lancement des sessions (`createur-specs-lancement`) :

- **Fil d'un échec remplacé ou abandonné** : il dit « relancez depuis le panneau des runs », qui ne le liste plus. Quel texte, ou une relance depuis la page de la session ?
- **Run et session d'une même carte** : une session ne regarde que les sessions de sa carte et un run que ses runs. Faut-il les exclure dans les deux sens ?

## Architectural decisions

### Décision : quand poser les cartes

**Options envisagées :**
- **A. À la fin de la session, « Prêt » au merge** : le propriétaire voit le découpage dans le Kanban en le relisant, rien ne se lance trop tôt
- **B. Au merge seulement** : aucune carte pour une spec refusée, mais rien à voir dans le Kanban pendant la relecture
- **C. À la fin de la session, sans suite au merge** : chaque carte à passer « Prêt » à la main

**Choix : A**

**Rationale :**
- « Backlog » puis « Prêt » disent exactement où en est une spec : écrite, puis disponible
- Une retouche ajoute ses cartes au même endroit
