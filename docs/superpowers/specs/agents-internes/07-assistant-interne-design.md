---
feature: "Feature 4 : Agents internes"
subproject: "assistant-interne"
goal: "Ouvrir depuis l'admin une fenêtre flottante d'assistant qui garde sa conversation, connaît la page en cours et propose ses écritures, avec une page qui liste les conversations."
status: "implemented"
complexity: "XL"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["04-client-agent-os-design.md", "05-jobs-fil-de-run-design.md", "06-jobs-ecrans-design.md"]
date: "2026-11-27"
---

# Assistant interne

## Scope

Ajoute l'assistant à l'admin : bouton d'en-tête, fenêtre flottante partagée avec le fil des jobs, conversation enregistrée côté portfolio, page en cours passée dans le message, questions, propositions et accords, arrêt d'un tour, « Nouvelle », page Conversations (reprise, suppression, expiration à 30 jours). Le trombone et le repli de la dictée viennent en deux tâches conditionnelles, en dernier, chacune après la livraison de son amont. Exclut les jobs (`05`, `06`), Telegram comme seconde interface (Post-MVP d'`agent-os`), les images sortantes d'une session.

### État livré

À la fin de ce sub-project, on peut : depuis la liste des leads, ouvrir l'assistant, écrire « ajoute Jane Doe de chez Acme », répondre à ses questions, accepter sa proposition et trouver le lead créé ; la page Conversations liste l'échange, « Reprendre » rouvre son fil et un nouveau message poursuit la même session.

## Dependencies

- `04-client-agent-os-design.md` (statut: draft) : `startConversation`, `sendConversationMessage`, `stopRun`, `openRunEvents`, relais `/admin/api/runs/[id]/events`, faux `agent-os`
- `05-jobs-fil-de-run-design.md` (statut: draft) : `FloatingPanel`, fournisseur de la fenêtre, `reduceThread`, `useRunEvents`, rendu du fil, `ChatPrompt`, `useDictation`, `StreamingMarkdown`, `ThreadProposal`, `answerJobRun`, `decideJobRun`, primitives de chat
- `06-jobs-ecrans-design.md` (statut: draft) : vue Sourcing et `ADMIN_SOURCING_PATH`, nommée dans la ligne de contexte de la page

Hors de ce dépôt :
- **Issues des questions et des accords** : les événements `answer` et `decision` d'`agent-os`, traduits par la dernière tâche du `05` ; le `07` reprend `reduceThread` dans l'état où le `05` le laisse, sans les attendre
- **Trombone** : la feature « Pièces jointes des sessions » d'`agent-os` (spec `pieces-jointes-des-sessions/01`, draft) : route `POST /attachments` et `MessageIn.attachments`. La tâche du trombone vient après sa PR et le rafraîchissement de la copie du contrat.
- **Repli de la dictée** : la route `POST /transcriptions` d'`agent-os` (spec `transcription-audio/01`, release v1.3.0), qui transcrit par `ai-kit` un WebM Opus de 2 Mio au plus. La tâche du repli vient après sa mise en production et le rafraîchissement de la copie du contrat.

## Références de design

- **Maquette** : bouton d'en-tête de l'assistant (`toggleAssistant`), `assistantPanel` (conversation neuve, reprise, tour en cours, tour arrêté, « Nouvelle »), `chatYou`, `chatAgent`, `chatMd`, `traceLine`, `chatPrompt` (trombone, micro, « Arrêter » pendant un tour), `chatScroller`, `chatAsk`, `chatProposal`, `PROPOSAL_OUTCOMES`, menu de l'avatar (« Conversations »), `isConversations`, `conversationsShell`, confirmation `delete-conversation`, données `conversations`
- **Design system** : `FloatingPanel`, `Message`, `Bubble`, `MessageScroller`, `Marker`, `Questionnaire`, `Trace`, `Item`, `InputGroup`, `Attachment`, `DataTable`, `TitleCell`, `EmptyState`, `AlertDialog`, `DropdownMenu`, `Tooltip`, `Button`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`

## Files touched

- **À modifier** : `prisma/schema.prisma` (enum `AssistantTurnOutcome`, modèles `AssistantConversation` et `AssistantTurn`)
- **À créer** : `prisma/migrations/<horodatage>_assistant_conversations/migration.sql`
- **À créer** : `src/server/assistant/conversations.ts`, `src/server/assistant/conversations.integration.test.ts` (conversation, tours, règlement d'un tour, expiration, suppression)
- **À créer** : `src/server/assistant/settle.ts`, `src/server/assistant/settle.integration.test.ts` (règlement d'un tour depuis `agent-os`)
- **À créer** : `src/server/queries/conversations.ts` (liste de la page, fil d'une conversation)
- **À modifier** : `src/lib/ids.ts` (identifiant d'une conversation)
- **À créer** : `src/server/actions/assistant.ts`, `assistant.types.ts`, `assistant.test.ts` (envoyer, arrêter, régler un tour, lire une conversation, supprimer)
- **À créer** : `src/lib/assistant/page-context.ts`, `page-context.test.ts` (ligne de contexte de la page en cours)
- **À créer** : `src/lib/assistant/conversations.ts`, `conversations.test.ts` (échéance de 30 jours, extrait de réponse, nombre de messages, réponse assemblée des événements `text`, issue d'un tour)
- **À créer** : `src/lib/schemas/assistant.ts` (message envoyé)
- **À créer** : `src/lib/admin/page-title.ts` (titre d'une page de l'admin depuis son chemin), **à modifier** : `src/components/layout/admin/AdminPageTitle.tsx` (lit ce titre)
- **À modifier** : `src/lib/admin/routes.ts` (`ADMIN_CONVERSATIONS_PATH`), `src/config/admin-account-items.ts` (« Conversations »)
- **À modifier** : `src/components/layout/admin/AdminHeader.tsx` (bouton de l'assistant)
- **À renommer** : `src/components/features/admin/agents/JobThreadProvider.tsx` en `AgentPanelProvider.tsx` (fenêtre : fil d'un job ou assistant) ; **à modifier** : `src/app/admin/(protected)/layout.tsx` et chaque fichier qui importe `useJobThread` (chemin d'import seul)
- **À créer** : `src/components/features/admin/agents/ThreadItems.tsx` (rendu des éléments d'un fil, sorti de `JobThread`), **à modifier** : `JobThread.tsx`
- **À modifier** : `src/components/features/admin/agents/ChatPrompt.tsx` (tour en cours et « Arrêter », pièces jointes)
- **À créer** : `src/components/features/admin/assistant/AssistantButton.tsx`, `AssistantThread.tsx`, `ConversationsTable.tsx`, `conversation-table-widths.ts`
- **À créer** : `src/app/admin/(protected)/conversations/page.tsx`
- **À créer** : `src/testing/assistant.ts` (fabriques de conversations et de tours)
- **Trombone** : **à créer** `src/app/admin/(protected)/api/attachments/route.ts`, `route.test.ts`, `src/lib/assistant/attachments.ts`, `attachments.test.ts` ; **à modifier** `src/server/agent-os/openapi.json` (copie rafraîchie), `src/server/agent-os/client.ts` et son test (`uploadAttachment`)
- **Repli de la dictée** : **à créer** `src/app/admin/(protected)/api/transcriptions/route.ts`, `route.test.ts`, `src/components/features/admin/agents/use-recorded-dictation.ts`, `src/lib/assistant/transcription.ts`, `src/lib/assistant/fetch-failure.ts` (échec réseau d'un `fetch` du navigateur, partagé avec le trombone), `src/lib/schemas/content-length.ts` (partagé avec la route du trombone) ; **à modifier** `src/components/features/admin/agents/use-dictation.ts`, `ChatPrompt.tsx`, `src/components/features/admin/assistant/use-prompt-attachments.ts`, `src/app/admin/(protected)/api/attachments/route.ts`, `src/server/agent-os/openapi.json` (copie v1.3.0), `src/server/agent-os/client.ts` et son test (`transcribeAudio`), `docs/VERSIONS.md`, `docs/DESIGN.md` (micro pendant la transcription), `docs/registre-traitements.md` (Traitement 7), `next.config.ts` (`microphone=(self)` sous `/admin` : `microphone=()` bloquait aussi la dictée sur l'appareil), `docs/PRODUCTION.md` (événements, en-tête), `.claude/skills/verify/SKILL.md` (flux du repli)
- **À modifier** : `docs/DESIGN.md` (`Attachment` rangé dans sa famille à son installation), `docs/PRODUCTION.md` (événements du journal, route d'envoi des pièces), `.claude/skills/verify/SKILL.md` (flux de l'assistant)

## Architecture approach

- **Stockage** (ADR-027 du portfolio, ADR-013 d'`agent-os`, spec `assistant-interne/01` d'`agent-os` § Décision « message de l'assistant rendu au portfolio ») : les conversations vivent dans la base du portfolio, schema `freelance` (la clé d'`agent-os` n'ouvre que le domaine `crm`, ADR-018), `.claude/rules/prisma/data-modeling.md`, `schema-migrations.md`
  - `AssistantConversation` : `agentConversationId` (identifiant d'`agent-os`, unique), `title` (le premier message, décision du propriétaire du 2026-11-27, tronqué à l'affichage), `startPage` (titre de la page du premier message), `lastMessageAt`, `createdAt`
  - `AssistantTurn` (`onDelete: Cascade`) : `runId` (unique), `message` (texte tapé, sans la ligne de contexte), `page` (titre de la page à l'envoi), `newSession`, `reply` (texte de l'assistant, nul tant que le tour n'est pas réglé), `outcome` (`AssistantTurnOutcome` : `DONE`, `FAILED`, `INTERRUPTED`, `EXPIRED`, nul tant que le tour n'est pas réglé), `failureReason`, `quotaResetsAt`, `attachmentNames`, `createdAt`
  - un tour garde deux messages, celui du propriétaire et celui de l'assistant : la suite des événements `text` de son run, dans l'ordre. Les étapes, questions et propositions ne se gardent pas, elles se lisent en direct
- **Règlement d'un tour** : à la fin du run, le serveur relit ses événements par `openRunEvents` depuis le début (le flux se ferme après le statut final), assemble la réponse et écrit `reply`, `outcome`, `failureReason` et `quotaResetsAt` (lus de `getRun`) une seule fois, par une mise à jour conditionnée à `outcome` nul. Assemblage : les événements `text` consécutifs se joignent tels quels (`agent-os` coupe son texte en blocs n'importe où), un événement d'un autre type entre deux textes les sépare d'une ligne vide, comme le fil en direct ouvre alors une nouvelle bulle. La fenêtre le demande au statut final ; un tour resté sans règlement (onglet fermé en plein tour) se règle à la lecture suivante de sa conversation. Run actif : rien n'est écrit, la fenêtre suit son flux. Run inconnu d'`agent-os` (404) : `EXPIRED`, sans réponse
- **Envoi** (Server Action, `.claude/rules/nextjs/server-actions.md`, `server-actions-security.md`) : `getCurrentUser()` en tête ; entrée parsée à la frontière (`src/lib/schemas/assistant.ts`, `.claude/rules/zod/schemas.md`) : texte, chemin et identifiant de détail de la page, pièces, clé d'idempotence ; texte vide refusé sauf avec une pièce
  - clé tirée par la fenêtre pour un message et gardée jusqu'au succès de son envoi, retirée si le texte change : un nouvel essai après un échec d'écriture rejoue le même run chez `agent-os` (200) au lieu d'ouvrir une seconde conversation ; conversation et tour s'écrivent dans une transaction
  - premier message : `startConversation`, puis la conversation et son premier tour écrits ; message suivant : `sendConversationMessage` sur `agentConversationId`, tour écrit et `lastMessageAt` avancé
  - texte envoyé à `agent-os` : la ligne de contexte, une ligne vide, puis le texte tapé
  - erreurs : `conversation_busy` (« Un tour est déjà en cours dans cette conversation »), quota (heure de reprise, comme `jobErrorMessage`), service injoignable ; texte de la saisie gardé, rien n'est écrit
- **Page en cours** (BRAINSTORM, Feature 4) : `pageContextLine`, fonction pure : « Page ouverte dans l'admin : <titre> (<chemin>) », suivie de « , fiche <entité> <id> » quand une vue détail (`?detail=<id>`) est ouverte sur une liste du CRM, l'entité nommée comme dans les outils MCP (`lead`, `company`, `contact`, `opportunity`, `interview`, `prospecting-action`, `weekly-review`, `sourcing-candidate`) ; l'agent relit la fiche par `crm_fetch`. Titre lu par `adminPageTitleOf(pathname)`, sorti d'`AdminPageTitle`
- **Fenêtre** (maquette `assistantPanel`, `toggleAssistant`) : le fournisseur du `05` devient `AgentPanelProvider`, qui tient soit le fil d'un job, soit l'assistant ; `useJobThread()` garde son contrat et `useAssistant()` s'y ajoute (`toggle`, `open(conversationId)`, `reset`)
  - le bouton d'en-tête (`ghost` `icon-sm`, `sparkles`, « Assistant », `aria-pressed`, avant le thème) ouvre l'assistant ou le ferme ; un fil de job ouvert cède la place à l'assistant dans la même fenêtre, et l'inverse, la conversation active restant gardée pour la réouverture
  - « Nouvelle » (`ghost` `xs`) repart sur une conversation vide, sans confirmation ; la conversation naît au premier envoi. Le fournisseur vit dans le layout : la conversation suit la navigation entre les pages ; un rechargement repart d'une conversation vide
- **Fil de l'assistant** (`AssistantThread`) : `readAssistantConversation(id)` rend les tours réglés et le tour actif ; rendu par les mêmes éléments que le fil d'un job (`ThreadItems`, sorti de `JobThread`)
  - en tête, `Marker` `map-pin` « Page : <titre> » pour une conversation neuve, `Marker` séparateur « Reprise · commencée depuis <page> » pour une reprise ; un `Marker` « Page : <titre> » avant un message envoyé d'une autre page que le précédent
  - tour réglé : bulle `muted` du message, noms des pièces, puis la réponse en markdown ; `INTERRUPTED` : `Marker` séparateur « Tour arrêté » ; `FAILED` : `Marker` au glyphe d'échec avec le texte de `failureText` ; `EXPIRED` : `Marker` « Réponse expirée » ; `newSession` sur un tour qui n'est pas le premier : `Marker` « L'assistant repart sans le contexte de la conversation »
  - tour actif : `useRunEvents([runId])` et `reduceThread`, étapes, texte en streaming, entités écrites, questions, propositions et accords comme dans le fil d'un job ; Accepter, Refuser, Autoriser et un `Questionnaire` passent par `answerJobRun` et `decideJobRun`, réutilisées telles quelles ; « Aussi envoyé sur Telegram » sous une attente ; au statut final, `settleAssistantTurn` puis `router.refresh()`
- **Saisie** (`ChatPrompt`, maquette `chatPrompt`, placeholder « Écrire à l'assistant… ») : ouverte entre deux tours ; pendant un tour `running` ou `queued`, l'envoi devient « Arrêter » (`octagon-x`, `default`) ; une question en attente reçoit le texte tapé comme réponse (`answerJobRun` en texte), ce qui vaut correction d'une proposition ; un accord en attente ferme la saisie jusqu'à sa décision
- **Arrêt d'un tour** : « Arrêter » sans confirmation (maquette) : `stopRun` du tour actif ; `abort_requested` laisse la fenêtre attendre le statut final ; la conversation reste ouverte, le message suivant reprend la session
- **Page Conversations** (`/admin/conversations`, maquette `conversationsShell`, `.claude/rules/shadcn-ui/admin.md`, `admin-textes.md`) : entrée « Conversations » (`MessagesSquare`) du menu de l'avatar, avant « Clés d'API » ; `DataTable` sans facette : Conversation (`TitleCell` : titre, début de la dernière réponse en texte brut), Page de départ, Messages (tours et réponses enregistrées), Dernier message (date et heure), Actions (« Reprendre », « Supprimer ») ; recherche sur le titre et les réponses ; clic sur la ligne et « Reprendre » ouvrent l'assistant sur la conversation ; vide : état de la maquette
- **Suppression** : `ConfirmDeleteDialog` (`docs/DESIGN.md` § Overlays, maquette `delete-conversation`), titre tronqué ; le tour actif s'arrête d'abord, puis la conversation part avec ses tours ; toast « Conversation supprimée » ; ouverte dans la fenêtre, celle-ci repart vide. `agent-os` n'ayant pas de route de suppression, sa session s'efface à sa propre purge, 30 jours après la dernière activité
- **Expiration** (BRAINSTORM, Feature 4 ; Traitement 7) : une conversation dont le dernier message a 30 jours ou plus sort de la liste et ne se reprend plus ; elle est supprimée à la lecture suivante de la liste ou d'une conversation, comme les candidats échus du `01`. Un envoi sur une conversation échue est refusé (« Cette conversation a expiré »), la fenêtre repart vide
- **Trombone** (tâche conditionnelle, contrat du spec `pieces-jointes-des-sessions/01` d'`agent-os`) : bouton « Joindre un fichier » de la saisie, fichiers en `Attachment` `sm` dans l'addon `block-start` (« Retirer <nom> ») ; contrôle avant envoi : PDF, PNG, JPEG, GIF, WebP, `.md`, `.txt`, `.csv`, 32 Mio au plus, 5 pièces au plus par message ; envoi par la route `POST /admin/api/attachments` sous session admin (corps brut relayé vers `POST /attachments`, nom en `Content-Disposition`), état `uploading` puis `done`, `error` avec la raison (413, 415, refus du contrôle) ; 409 `attachment_unavailable` à l'envoi du message (pièce d'un tour en échec, déjà liée) : « Une pièce jointe n'est plus disponible : joignez-la de nouveau », pièce retirée de la saisie, texte gardé ; `attachments` ajouté au message, noms gardés dans le tour. Une pièce envoyée puis retirée reste orpheline chez `agent-os`, qui la purge après un jour
- **Repli de la dictée** (tâche conditionnelle, contrat de `POST /transcriptions` d'`agent-os`) : quand la sonde de la dictée sur l'appareil répond « indisponible », ou qu'une erreur fatale la coupe, le micro enregistre le message par `MediaRecorder` (`audio/webm;codecs=opus`, 64 kbit/s, arrêt automatique à 120 s) ; au second clic, l'enregistrement part à `POST /admin/api/transcriptions` sous session admin (corps brut relayé vers `agent-os`, 2 Mio au plus, attente de 90 s pour les 75 s d'`agent-os`, sans nouvel essai), le micro désactivé montre la roue du chargement, puis le texte s'écrit à la suite de la saisie comme la dictée locale ; texte vide (silence) : rien d'écrit. 503 `transcription_unavailable` : toast « Dictée indisponible pour le moment », repli coupé jusqu'au rechargement ; tout autre échec : toast « Transcription impossible, réessayez » ; micro refusé ou interdit par la page : toast « Micro inaccessible », pour la dictée sur l'appareil comme pour le repli. Une frappe ou un envoi abandonne la dictée en cours, enregistrement et requête compris. Chrome seul (décision du propriétaire)
- **Journal** (`.claude/rules/pino/usage.md`) : `assistant:message_sent` (conversation, run, `newSession`), `assistant:turn_settled` (issue), `assistant:turn_stopped`, `assistant:conversation_deleted`, `assistant:conversations_expired` (compte), jamais le texte d'un message ni le nom d'une pièce
- **Données personnelles**, faits à porter au registre (Traitement 7), à la politique de confidentialité et à l'AIPD par la session qui les tient : messages et réponses de l'assistant, porteurs de données de leads, et noms des pièces jointes enregistrés dans la base du portfolio, supprimés 30 jours après le dernier message ou par le propriétaire ; contenu des pièces remis à `agent-os` puis à Anthropic, destinataires déjà inscrits ; audio du repli de la dictée relayé en mémoire à `agent-os`, puis OpenRouter et Mistral (point d'accès ZDR), sans stockage, inscrit au registre avec sa tâche
- **Rules** : `.claude/rules/prisma/data-modeling.md`, `.claude/rules/prisma/schema-migrations.md`, `.claude/rules/nextjs/server-actions.md`, `.claude/rules/nextjs/server-actions-security.md`, `.claude/rules/nextjs/data-fetching.md`, `.claude/rules/nextjs/server-client-components.md`, `.claude/rules/react/components.md`, `.claude/rules/react/hooks.md`, `.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`, `.claude/rules/shadcn-ui/components.md`, `.claude/rules/tailwind/conventions.md`, `.claude/rules/design/claude-design.md`, `.claude/rules/zod/schemas.md`, `.claude/rules/typescript/conventions.md`, `.claude/rules/pino/usage.md`, `.claude/rules/vitest/setup.md`, `.claude/rules/vitest/mocks-assertions.md`

## Acceptance criteria

### Scénario 1 : premier message depuis une page
**GIVEN** le propriétaire sur la vue détail de Jane Doe dans la liste des leads, assistant fermé
**WHEN** il ouvre l'assistant par l'en-tête et envoie « Qualifie ce lead »
**THEN** la fenêtre montre « Page : Leads », sa bulle, puis les étapes et le texte de l'assistant au fil de l'eau
**AND** `agent-os` reçoit le texte précédé de la ligne de contexte qui nomme la page et la fiche `lead` de Jane Doe, et une conversation titrée « Qualifie ce lead » est enregistrée

### Scénario 2 : questions puis proposition acceptée
**GIVEN** un tour qui attend une question, puis une proposition « Créer le lead Jane Doe ? »
**WHEN** le propriétaire tape sa réponse, puis clique Accepter
**THEN** la réponse part en texte, la carte passe Acceptée et la ligne de la fiche écrite mène à la vue détail du lead
**AND** au statut final, la réponse de l'assistant est enregistrée dans le tour

### Scénario 3 : correction d'une proposition
**GIVEN** une proposition en attente
**WHEN** le propriétaire tape « Mets l'origine Inbound » et envoie
**THEN** la correction part comme réponse à la question, la carte passe Remplacée et la nouvelle proposition s'affiche

### Scénario 4 : arrêt d'un tour
**GIVEN** un tour `running`
**WHEN** le propriétaire clique « Arrêter » dans la saisie
**THEN** le run s'interrompt, « Tour arrêté » s'affiche et la saisie se rouvre
**AND** le message suivant part sur la même conversation, sans marqueur de session neuve

### Scénario 5 : reprise depuis la page Conversations
**GIVEN** une conversation de trois tours commencée sur la liste des leads
**WHEN** le propriétaire ouvre Conversations puis clique « Reprendre »
**THEN** la ligne montre le premier message en titre, « Leads », 6 messages et la date du dernier, et l'assistant s'ouvre sur « Reprise · commencée depuis Leads » suivi des trois tours
**AND** un nouveau message part par `sendConversationMessage` sur l'identifiant de conversation d'`agent-os`

### Scénario 6 : tour coupé
**GIVEN** un tour lancé puis l'onglet fermé avant la fin du run
**WHEN** le propriétaire rouvre la conversation après la fin du run
**THEN** la réponse est relue chez `agent-os`, enregistrée une fois et affichée

### Scénario 7 : expiration à 30 jours
**GIVEN** une conversation dont le dernier message date du 27/10/2026 et une autre du 20/11/2026
**WHEN** le propriétaire ouvre Conversations le 27/11/2026
**THEN** seule la seconde est listée
**AND** la première est supprimée de la base

### Scénario 8 : suppression
**GIVEN** une conversation ouverte dans la fenêtre
**WHEN** le propriétaire clique « Supprimer » sur sa ligne puis confirme
**THEN** la ligne disparaît, le toast « Conversation supprimée » s'affiche et la fenêtre repart sur une conversation vide

### Scénario 9 : une fenêtre pour le fil d'un job et l'assistant
**GIVEN** le fil d'un job ouvert, puis une conversation en cours dans l'assistant
**WHEN** le propriétaire clique le bouton d'en-tête, puis le badge Run d'une entreprise, puis de nouveau le bouton d'en-tête
**THEN** l'assistant remplace le fil dans la même fenêtre, le fil le remplace, puis l'assistant revient sur la même conversation

### Scénario 10 : quota atteint
**GIVEN** `agent-os` qui refuse un message en 429 avec une reprise à 14:00
**WHEN** le propriétaire envoie
**THEN** un toast dit le quota atteint et l'heure de reprise, le texte reste dans la saisie et aucun tour n'est enregistré

### Scénario 11 : pièce jointe (tâche du trombone)
**GIVEN** la route d'envoi d'`agent-os` livrée
**WHEN** le propriétaire joint `fiche-acme.pdf` et envoie sans texte
**THEN** la pièce passe en envoi puis terminée, le message part avec son identifiant et le tour garde son nom
**AND** un fichier de 40 Mio ou un `.docx` est refusé avant l'envoi, la pièce en erreur avec sa raison

### Scénario 12 : repli de la dictée (tâche du repli)
**GIVEN** un Chrome sans dictée sur l'appareil et `POST /transcriptions` d'`agent-os` en production
**WHEN** le propriétaire tape « Note : », clique le micro, dicte « relancer Acme lundi » puis reclique
**THEN** le micro passe enfoncé, puis désactivé avec la roue du chargement, et la saisie devient « Note : relancer Acme lundi »
**AND** une transcription non configurée affiche « Dictée indisponible pour le moment » et laisse le micro désactivé avec l'infobulle « Dictée indisponible »

## Tests à écrire

### Unit
- `src/lib/assistant/page-context.test.ts` :
  - vue détail d'un lead : titre, chemin, « fiche lead <id> »
  - sous-vue sans détail (`/admin/leads/chauds`) : titre et chemin seuls
  - page hors CRM (`/admin/projets?detail=<id>`) : sans fiche
- `src/lib/assistant/conversations.test.ts` :
  - échéance : 30 jours après le dernier message, échue à 30 jours pile
  - extrait d'une réponse markdown en texte brut (emphase, liens, titres retirés)
  - nombre de messages : tours plus réponses enregistrées non vides
  - réponse assemblée : `text` consécutifs joints tels quels, une ligne vide quand un autre événement les sépare, aucun texte : réponse vide ; issue lue du statut final (`done`, `failed` avec sa raison et l'heure de reprise du quota, `interrupted`)
- `src/lib/assistant/attachments.test.ts` (tâche du trombone) :
  - types admis et refusés, 32 Mio pile admis, au-delà refusé, sixième pièce refusée

### Integration
- `src/server/assistant/conversations.integration.test.ts` :
  - premier tour : conversation et tour écrits, titre et page de départ
  - tour suivant : `lastMessageAt` avancé
  - règlement : réponse et issue écrites une fois, second règlement sans effet
  - liste : conversation échue absente et supprimée avec ses tours
  - suppression : tours supprimés en cascade
- `src/server/assistant/settle.integration.test.ts` (faux `agent-os` du `04`) :
  - run terminé : réponse assemblée de ses événements et issue écrites ; run actif : rien d'écrit ; run inconnu : `EXPIRED` ; échec pour quota : raison et heure de reprise écrites
  - liste et fil d'une conversation : conversation échue absente et supprimée
- `src/server/actions/assistant.test.ts` :
  - premier envoi : `startConversation` avec la ligne de contexte, conversation enregistrée ; envoi suivant : `sendConversationMessage` sur `agentConversationId`
  - rejeu d'une clé (200 d'`agent-os`) après un échec d'écriture : une seule conversation enregistrée
  - texte vide sans pièce refusé ; conversation échue refusée
  - `conversation_busy`, quota et service injoignable : message, rien d'écrit
  - arrêt : `stopRun` sur le tour actif
  - lecture d'une conversation : chaque tour non réglé réglé, tour resté actif suivi en direct
  - suppression d'une conversation dont un tour est actif : `stopRun` puis suppression
- `src/app/admin/(protected)/api/attachments/route.test.ts` (tâche du trombone) :
  - 401 sans session ; corps et nom relayés ; 413 et 415 d'`agent-os` rendus avec leur raison
- `src/app/admin/(protected)/api/transcriptions/route.test.ts` (tâche du repli) :
  - 401 sans session ; enregistrement relayé et texte rendu ; 503 d'`agent-os` rendu « indisponible » sans erreur au journal ; autres refus et `agent-os` injoignable rendus « échec », refus journalisé ; taille au-delà de 2 Mio, absente ou illisible refusée sans appel ; dictée annulée en 499 sans erreur
- `src/server/agent-os/client.integration.test.ts` (tâche du repli) :
  - `transcribeAudio` : corps brut en `audio/webm` avec sa longueur, texte rendu ; 503 lu comme `transcription_unavailable`

## Edge cases

- **Deux onglets** : un envoi pendant un tour actif de l'autre onglet rend `conversation_busy`, texte gardé
- **Conversation inconnue d'`agent-os`** (404 `conversation_not_found`) : envoi refusé, la fenêtre propose « Nouvelle » par son message
- **Tour arrêté avant tout texte** : `INTERRUPTED`, réponse vide, compté comme un seul message
- **Question encore en attente à la reprise** : tour actif, la question se lit dans le fil et la saisie y répond
- **Suppression pendant un tour en attente** : arrêt d'abord (`agent-os` arrête un run `waiting` sans le worker), puis suppression
- **Rechargement de la page en plein tour** : la fenêtre repart vide ; le tour se règle à la lecture suivante de la conversation
- **Page sans titre de menu** : titre « Espace admin », chemin seul

## Architectural decisions

### Décision : historique d'une conversation

**Options envisagées :**
- **A. Réponse copiée au règlement du tour** : le serveur relit les événements `text` d'un run terminé et les écrit une fois ; un tour coupé se règle à la lecture suivante
- **B. Écriture au fil du relais** : le relais SSE écrit chaque morceau au passage ; tours coupés à compléter quand même, une écriture par morceau, relais commun aux jobs rendu conscient des conversations
- **C. Aucune copie** : seul l'identifiant du run est gardé, chaque reprise relit `agent-os`

**Choix : A**

**Rationale :**
- ADR-013 d'`agent-os` : les messages vivent côté portfolio ; C en ferait `agent-os` la source
- Spec `assistant-interne/01` d'`agent-os` : le message de l'assistant est la suite des événements `text`, rejoués après coupure, que le portfolio assemble
- Une seule écriture par tour, le relais reste générique
