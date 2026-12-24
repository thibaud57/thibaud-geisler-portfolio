---
feature: "Feature 4 : Agents internes"
subproject: "fil-commun"
goal: "Rendre le même fil dans la fenêtre d'un job, de l'assistant et d'un run de dev à partir du contrat commun d'agent-os : messages du propriétaire en bulle avec leurs pièces, étapes d'outils nommées et regroupées, avancement en bandeau, trombone sur chaque saisie."
status: "implemented"
complexity: "XL"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["05-jobs-fil-de-run-design.md", "07-assistant-interne-design.md"]
date: "2026-12-23"
---

# Fil commun des runs

## Scope

Couvre le contrat d'agent-os régénéré (événement `message`, `tool` avec `target`, `label` et `agent_id`, pièces de `answer` et de `message`, `todo`, `agent` et `entity` pour tout run, `attachments` sur la réponse et sur la suite), un seul modèle du fil pour le job, l'assistant et le run de dev, et son rendu commun : bulle du propriétaire et ses pièces, étapes d'outils nommées, regroupées et repliables, sous-agents et leurs étapes, bandeau d'avancement, état d'une ligne par la couleur de son glyphe, proposition remplacée repliée, saisie avec trombone présente dès qu'un message peut partir. Exclut : les écrans d'audit et de session de specs (Feature 9, sub-projects 07, 09 et 10, qui composeront ces composants), le message envoyé pendant qu'un run travaille et la reprise d'un job arrêté (agent-os, sur besoin constaté), les étapes d'outils et les réponses tapées des tours passés de l'assistant (son historique est le texte gardé en base, `07-assistant-interne-design.md`), la suite ou la relance par message d'un run de dev depuis son fil (Feature 9, sub-project 05 : « sans autre échange »), le chatbot public.

S'implémente après trois livraisons : la version d'agent-os qui porte ses sub-projects `queue-etat-et-api-interne/05` et `pieces-jointes-des-sessions/04` ; la règle de proposition du toolkit freelance réécrite (détail dans le fil, question réduite aux suppressions) ; le sub-project 05 de la Feature 9 (fil d'un run de dev), sur la branche `feat/suivi-du-cycle-de-developpement`, d'où part ce sub-project et avec laquelle il se livre.

### État livré

À la fin de ce sub-project, on peut : suivre un job, un tour de l'assistant et un ticket dans le même fil, y lire sa propre réponse en bulle avec sa capture dessous, les fiches et les fichiers nommés dans des groupes d'étapes repliés, l'avancement en bandeau sous l'en-tête, et joindre une pièce à la réponse à une question comme à la suite d'un job.

## Dependencies

- `05-jobs-fil-de-run-design.md` (statut: implemented) : `reduceThread`, `JobThread`, relais SSE, `answerJobRun`, `followUpJobRun`
- `07-assistant-interne-design.md` (statut: implemented) : `AssistantThread`, `ChatPrompt`, envoi des pièces (`POST /admin/api/attachments`, `use-prompt-attachments`)

## Références de design

- **Maquette** : `jobThreadPanel`, `devThreadPanel`, `assistantPanel`, aides `chatYou`, `chatAgent`, `traceLine`, `chatProposal`, `chatAsk`, `chatPrompt`, `runImage`, `todoTrace`. Six arbitrages du 2026-12-23 priment sur elle (`docs/DESIGN.md` § Maquette et design system externes > Arbitrages : étapes d'outils d'un fil, état d'une ligne de fil, liste de tâches d'un fil, messages du propriétaire dans un fil, saisie d'un fil, proposition d'écriture)
- **Design system** : `Message`, `Bubble`, `MessageScroller`, `Marker`, `Trace`, `Attachment`, `Questionnaire`, `Item`, `InputGroup`, `FloatingPanel`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`

## Files touched

- **À créer** : `src/lib/agent-jobs/step-summary.ts`, `src/lib/agent-jobs/step-summary.test.ts`
- **À créer** : `src/lib/agent-jobs/follow-up-scope.ts`, `src/lib/agent-jobs/follow-up-scope.test.ts`
- **À créer** : `src/lib/agent-jobs/thread-steps.ts`, `thread-steps.test.ts` (étapes et sous-agents du fil), `prompt-mode.ts`, `prompt-mode.test.ts` (mode de la saisie d'un fil de run)
- **À créer** : `src/lib/admin/record-href.ts`, `src/lib/admin/record-href.test.ts`, `src/lib/admin/record-types.ts` (nom français de chaque type de fiche)
- **À créer** : `src/lib/schemas/record-labels.ts`, `src/server/mcp/record-labels.ts`, `src/server/mcp/record-labels.integration.test.ts`
- **À créer** : `src/app/admin/(protected)/api/record-labels/route.ts`, `route.test.ts`
- **À créer** : `src/components/features/admin/agents/use-record-labels.ts`, `use-record-labels.test.ts`, `use-prompt-draft.ts`, `use-prompt-draft.test.ts`
- **À créer** : `src/components/features/admin/agents/OwnerTurn.tsx`, `StepGroup.tsx`, `RunProgressStrip.tsx` ; `src/components/features/admin/assistant/AssistantTurn.tsx` ; `src/testing/thread-steps.ts` ; `src/server/actions/refusal.types.ts` (motifs de refus communs aux jobs et à l'assistant)
- **À créer** : `src/hooks/use-prompt-attachments.ts` et son test (déplacés de `src/components/features/admin/assistant/`)
- **À supprimer** : `src/components/features/admin/assistant/use-prompt-attachments.ts`, `src/components/features/admin/agents/RunAgents.tsx`, `src/components/features/admin/agents/AnswerPrompt.tsx`, `src/lib/dev/run-thread.ts`, `src/lib/dev/run-thread.test.ts`
- **À modifier** : `src/server/agent-os/openapi.json` (par `just agent-os-contract`), `src/server/agent-os/events.ts`, `src/server/agent-os/client.ts` (`answerRun`, `sendRunMessage`) et leurs tests
- **À modifier** : `src/lib/agent-os/run-events.ts` et son test
- **À modifier** : `src/lib/agent-jobs/thread.ts`, `thread-segments.ts`, `thread-activity.ts`, `tool-labels.ts` et leurs tests ; `src/lib/mcp-domains.ts` ; `src/components/features/admin/agents/tool-icons.ts` et son test
- **À créer** : `src/lib/agent-jobs/run-attachment-path.ts` (adresse d'une pièce de run)
- **À modifier** : `src/lib/dev/run-progress.ts` (`runTimesOf`, `currentTaskOf`, `RunAgent` retiré) et son test ; `src/lib/assistant/conversations.ts` (`assembleReply`) et son test
- **À modifier** : `src/lib/schemas/agent-job.ts`, `src/server/actions/agent-jobs.ts`, `src/server/actions/agent-jobs.types.ts`, `src/server/actions/assistant.ts`, `src/server/actions/assistant.types.ts`, `src/server/actions/_support/job-results.ts` et leurs tests
- **À modifier** : `src/server/mcp/entity-definition.ts` et chaque définition d'entité des cinq domaines (`src/server/mcp/crm/entities/`, `missions/entities/`, `portfolio/entities/`, `comptabilite/entities/`, `dev/entities/`)
- **À modifier** : `src/components/features/admin/agents/ChatPrompt.tsx`, `JobThread.tsx`, `DevRunThread.tsx`, `RunThreadFrame.tsx`, `ThreadItems.tsx`, `ThreadContentItem.tsx` et son test, `ThreadProposal.tsx`, `TraceEntry.tsx`, `RunProgressList.tsx`, `use-job-chain.ts`
- **À modifier** : `src/components/features/admin/assistant/AssistantThread.tsx`
- **À modifier** : `src/components/ui/trace.tsx` (ton du glyphe), `src/components/ui/message-scroller.tsx` (place de l'anneau de focus dans un élément du fil) et `src/components/ui/attachment.tsx` (anneau d'une pièce cliquable), retouches locales du registry
- **À modifier** : `src/components/features/admin/agents/RunImage.tsx`
- **À modifier** : `src/app/admin/(protected)/api/runs/[id]/attachments/[attachmentId]/route.ts` et son test
- **À modifier** : `src/testing/agent-os-fixtures.ts`, `src/testing/thread-entries.ts` et les tests qui écrivent un événement `tool` en littéral (`src/app/admin/(protected)/api/runs/[id]/events/route.test.ts`, `use-run-events.test.ts`, `src/lib/assistant/conversations.test.ts`)
- **À modifier** : `.claude/skills/verify/SKILL.md`, son faux agent-os (`scripts/_agent-os.mjs`) ; **à créer** : `scripts/fil-commun.mjs`, scénario du fil commun
- **À modifier** : `docs/DESIGN.md` (§ Conversation, relu contre l'écran livré), `docs/adrs/027-composants-chat.md` (proposition d'écriture), `docs/ARCHITECTURE.md` (§ API : route des pièces, route des noms de fiche), `docs/BRAINSTORM.md` (Feature 9 : fil d'un run), `docs/VERSIONS.md` (contrat d'agent-os)
- **À modifier** : specs 05, 07, 09 et 10 et plans 07, 09 et 10 de `docs/superpowers/{specs,plans}/suivi-du-cycle-de-developpement/` (lignes que ce sub-project rend fausses)

## Architecture approach

- **Contrat** (ADR-019) : `openapi.json` et les types de `src/generated/agent-os/` se régénèrent depuis la release d'agent-os (`just agent-os-contract`). `agentOsEventSchema` gagne le genre `message` ; `toRunEvent` relaie `tool.target`, `tool.label`, `tool.agentId`, `answer.attachments`, `message{text,attachments}`. Un genre inconnu reste sauté avec son avertissement ; un événement d'avant la release arrive avec `target`, `label` et `agent_id` nuls et `attachments` vide, agent-os le relisant lui-même ainsi
- **Un seul modèle** (`src/lib/agent-jobs/thread.ts`) : `reduceThread(entries, { quotaResetsAt, statusTexts })` sert toute surface, sans contexte `dev` ; chaque fenêtre fournit ses textes d'état (`statusTexts`), le run de dev gardant les siens. `todo` et `agent` valent pour tout fil ; `image` là où agent-os en émet. `DevRunThread` lit la chaîne entière par ce réducteur : tout le texte, toutes les étapes. Les règles du sub-project 05 de la Feature 9 qui ne relèvent d'aucun arbitrage restent : une image se retire à la réponse qui la suit, une tâche en cours redevient à faire quand le run est remis en file. Le silence d'un run remis en file disparaît : un run y repasse après chaque réponse, sa narration se viderait à chaque fois. Aucune branche par type de run dans le modèle ni dans le découpage en segments (`standaloneKinds` retiré) ; les étapes vivent dans `thread-steps.ts`
- **Jonction des textes** : un texte ouvre un nouvel élément sur `startsMessage` ou après un élément qui n'est pas un texte ; sinon il prolonge le dernier, un outil masqué n'étant pas un élément. Le texte gardé d'un tour de l'assistant (`assembleReply`) sépare de même deux messages
- **Tour du propriétaire** : nouvel élément `owner{runId, text, attachments}`, où une pièce est `{name, id?}`. Il naît d'un `message` (suite ou relance) et de chaque réponse `text` d'un `answer` ; un `answer` fait de choix n'en crée pas. Les pièces d'un `answer` vont à son premier tour seulement. Le séparateur « Suite demandée » ne reste que pour un run de la chaîne sans `message` (run d'avant la release). `segmentsOf` rend un segment `owner`, hors des messages de l'agent. Rendu par `OwnerTurn` : `Message` `align="end"`, `Bubble` `muted`, pièces dessous en `Attachment` `xs` (glyphe et nom), alignées à droite avec retour à la ligne, dans le tour de l'assistant aussi ; une pièce sans identifiant (tour gardé en base) n'a pas de lien
- **Étapes** : `Step` gagne `target` (`{kind:"entity",entity,id}` ou `{kind:"path",path}`), `label`, `agentId` et l'état `stopped`. Un `agent` devient une étape du bloc `steps`, dont les étapes des appels portant son `agentId` sont les enfants ; l'élément `agents` disparaît. Un `entity` se rattache à l'étape d'écriture aboutie de même cible ; sans elle (run d'avant la release), il garde sa ligne. Quand le run échoue, s'interrompt ou repart, les étapes et sous-agents restés en cours passent `stopped` ; quand il se termine, `done`. Le marqueur « travaille… » (`thread-activity.ts`) ne compte pas un sous-agent comme une étape en cours
- **Titre d'une étape** (`tool-labels.ts`), dans l'ordre : nom de la fiche pour une cible `entity` (type et verbe en description, accordés : « facture, lue », « lead, modifié » ; le type seul tant que l'étape n'a pas abouti) ; chemin pour une cible `path` (lu, modifié) ; `label` pour une commande ou un skill ; table des outils sans cible ni libellé (recherche web, page lue, logo, auxquels s'ajoutent « Recherche dans les fichiers » pour `Glob` et `Grep`, « Lecture d'un fichier » pour un `Read` hors du dossier de travail, dont chaque pièce jointe lue, « Écriture d'un fichier » pour `Edit`, `Write` et `NotebookEdit`, « Commande » pour `Bash`, « Recherche dans Gmail », « Lecture d'un fil Gmail », « Retrait d'un libellé Gmail » et « Navigateur » pour tout outil `mcp__plugin_playwright_playwright__*`) ; libellé du verbe d'un outil de l'app (`verbLabel` : « Écriture dans le CRM », inchangé) ; sinon libellé tiré du nom : `mcp__<serveur>__<outil>` et `mcp__plugin_<plugin>_<serveur>__<outil>` donnent « Serveur · outil », tirets bas en espaces, un nom sans préfixe restant tel quel. `ToolSearch` ne s'affiche pas. Une fiche prend le glyphe de son type, celui que l'app lui donne déjà dans son menu ou ses écrans, à défaut celui de son domaine ; une suppression aboutie prend `file-x`. Les autres icônes existantes restent ; s'y ajoutent celles d'un fichier, d'une commande, d'un skill, de Gmail et du navigateur
- **Nom d'une fiche** : `RegisteredEntity` (`src/server/mcp/entity-definition.ts`) gagne `labelOf(id)`, obligatoire, implémenté par chaque définition des cinq domaines avec le nom qu'elle donne déjà à la fiche (avant sa suppression, sinon en recherche). Il rend `null` pour une fiche introuvable, `{ label: null }` pour une fiche sans nom propre : lead d'une personne opposée à la prospection et action qui lui est liée, que leur définition masque déjà, notes (leur libellé est leur contenu), taux de cotisations. Les autres fiches liées à une personne opposée gardent leur libellé, qui ne la nomme pas (type d'un signal, « Entretien N · type »). `findRecordLabels(refs)` (`src/server/mcp/record-labels.ts`) l'appelle par type. Lecture par le Route Handler `GET /admin/api/record-labels` (lecture répétée, `.claude/rules/nextjs/server-actions.md`, session exigée) et le hook `use-record-labels` (cache par référence, lots de cinquante). Une référence s'écrit `<entity>:<id>` et se coupe au premier `:`, l'identifiant d'une déclaration en contenant (`urssaf:2027-02`) ; son format vit dans `src/lib/schemas/record-labels.ts`. Le hook se monte dans `ThreadItems`, qui le passe aux groupes d'étapes par un contexte : un cache et des requêtes par lots par `ThreadItems`, soit un par fil d'un job ou d'un run de dev, et un par tour dans l'assistant, où seul le tour en direct cite des fiches. Une référence lue introuvable se relit quand une étape l'écrit (suppression exclue), une fois par écriture ; un nom déjà lu reste
- **Type et lien d'une fiche** : `recordTypeOf(entity)` (`src/lib/admin/record-types.ts`) donne le nom français et le genre du type, « fiche » pour un type inconnu. `recordHref(entity, id)` (`src/lib/admin/record-href.ts`, lisible côté client) reprend les liens d'aujourd'hui, comptabilité comprise (`accountingRecordHref`). Une ligne porte son lien dès que `recordHref` en rend un, sauf pour une suppression ou une fiche lue comme introuvable ; une fiche sans nom garde donc le sien. Sans nom, la ligne garde le libellé de son verbe et le type de la fiche
- **Groupe d'étapes** (`StepGroup`, `step-summary.ts`) : une étape seule garde sa ligne ; deux étapes finies ou plus se replient sous un `TraceCollapsible` dont le titre les compte par nature, chaque nature en « nombre, nom, participe » (« 12 fiches lues, 1 fiche écrite », « 8 fichiers lus, 3 fichiers modifiés, 4 commandes », « 2 recherches web », « 14 actions dans le navigateur », « 3 étapes » pour le reste) ; est finie toute étape qui n'est plus en cours ; l'étape en cours reste visible sous le groupe ; un groupe qui contient une erreur, celle d'une étape de sous-agent comprise, s'ouvre et porte `triangle-alert` en `--warning`, son titre passant à la ligne plutôt que de se tronquer, ses étapes en erreur puis ses étapes arrêtées comptées à part en fin de titre (« 3 fiches écrites, 1 en échec », « 2 fiches lues, 1 arrêtée »), un résumé n'affirmant que ce qui a eu lieu. Les étapes d'un sous-agent se déplient sous sa ligne, qui s'ouvre et porte le même glyphe d'alerte quand l'une d'elles a échoué
- **État d'une ligne** (`ui/trace.tsx`, `TraceEntry`, `RunProgressList`) : `TraceIcon` prend un ton (`destructive`, `warning`, `info`, `success`) ; `status="error"` ne colore plus ni le titre ni le déclencheur d'un repli, le ton `destructive` va au glyphe. Une tâche en échec de `RunProgressList` garde ainsi son rouge sur le glyphe, dans le bandeau comme dans la fiche d'une carte de dev. Retouche locale du registry, signalée par un commentaire dans le fichier (`.claude/rules/shadcn-ui/setup.md`)
- **Avancement** : `Thread.tasks` pour tout fil ; `RunProgressStrip`, épinglé sous l'en-tête (`RunThreadFrame` pour le job et le run de dev, fenêtre de l'assistant), montre la tâche en cours, « x sur y » et la durée depuis le début du run (`runTimesOf`, exposé par `src/lib/dev/run-progress.ts`). Toutes faites, il dit « N tâches terminées » et la durée. Déplié sur `RunProgressList`, il défile sur la moitié du corps de la fenêtre au plus (sous l'en-tête, hors saisie). Absent tant que la session ne tient aucune liste, effacé par un `todo` vide (relance à neuf) et au premier événement d'une suite. La carte « Avancement » du fil (`TasksCard`) disparaît
- **Focus** : l'anneau d'une cible du fil se voit entier, hors du glyphe et du texte. `MessageScrollerItem` rogne au bord de son rembourrage (`content-visibility`) : 4px repris en marge le lui laissent sans écarter les éléments. La cible de 24px d'une ligne (`TRACE_TARGET`) déborde en pseudo-élément, sans grandir la boîte que l'anneau entoure. Une pièce cliquable prend au clavier l'anneau des boutons
- **Proposition** (`ThreadProposal`) : la carte affiche les lignes de sa question, que la règle du toolkit réduit aux suppressions ; une proposition `Remplacée` se rend en une ligne `repeat` « Proposition remplacée » qui se déplie sur la carte, sans opacité. `docs/adrs/027-composants-chat.md` suit (« une ligne par écriture » ne vaut plus)
- **Saisie** (`ChatPrompt`) : composant contrôlé (`value`, `onChange`), le brouillon (texte et pièces) tenu par la fenêtre (`usePromptDraft`), qui ne monte qu'une saisie ; `AnswerPrompt` disparaît. Le mode d'un fil de run se lit par `runPromptModeOf` (`src/lib/agent-jobs/prompt-mode.ts`), une suite ne s'offrant que sur un fil rejoué. Le champ est borné et défile, le bouton d'envoi restant dans la fenêtre. Prop `hold` (texte d'aide) : champ actif, envoi désactivé, Entrée sans effet ; rien ne part seul, l'envoi s'ouvre quand `hold` tombe et reste un geste du propriétaire. Job : `hold` « Envoi à la prochaine question » en file, en cours et tant qu'une suite demandée n'a rien émis (`awaitingNewRun`), réponse sur une question, suite quand il est terminé ; aucune saisie pour un job échoué ou interrompu (agent-os ne le reprend pas) ; pendant un questionnaire à plusieurs questions ou un accord, la saisie reste en `hold` (leur carte répond). Run de dev : `hold` « Envoi pendant une question » pendant le travail, réponse sur une question, aucune saisie une fois fini. Une réponse et une suite exigent un texte ; le message de l'assistant garde sa règle (une pièce seule suffit)
- **Pièces** : `use-prompt-attachments` passe dans `src/hooks/` (même emplacement que le sub-project 09 de la Feature 9) sous son nom actuel et sert le job, le run de dev et l'assistant ; envoi par la route existante `POST /admin/api/attachments`. `answerJobRun` et `followUpJobRun` reçoivent les identifiants (cinq au plus, `ATTACHMENT_LIMITS.maxCount`) et les passent à `answerRun` et `sendRunMessage`. La clé d'idempotence d'une suite se calcule sur le run, le texte et les pièces (`followUpScope`, fonction pure). Un 409 `attachment_unavailable` devient `reason: "attachment_unavailable"` du résultat de l'action : toast, texte gardé, pièces citées retirées de la saisie (agent-os ne dit pas laquelle manque), comme le fait déjà l'assistant. Une pièce d'une bulle s'ouvre par la route de lecture d'une pièce de run, qui sert les types de pièce du contrat (`ATTACHMENT_EXTENSIONS`) : image matricielle en ligne, dans un nouvel onglet, autre type en téléchargement (`Content-Disposition: attachment`, nom donné par l'attribut `download` de la bulle, jamais par l'URL) ; tout le reste, SVG et HTML compris, garde son refus 415. Un message fait de pièces seules n'a pas de bulle vide
- **Assistant** : même réducteur et mêmes composants pour le tour actif (étapes nommées et groupées, bandeau, bulles) ; sa réponse à une question porte des pièces (`textOnly` retiré) ; chaque tour se rend par `AssistantTurn` ; un tour réglé reste son message, le nom de ses pièces et son texte, lus en base
- **Livraison** : après agent-os. Entre sa release et celle-ci, le fil en service ignore `message` (avertissement) et les champs ajoutés à `tool`
- **Tests** (`.claude/rules/vitest/setup.md`, `.claude/rules/vitest/components.md`, `.claude/rules/nextjs/tests.md`) : réducteur, titres, résumé, clé et schémas en unitaire ; `findRecordLabels` en intégration ; hook en projet `dom` ; le rendu par `/verify` sur le faux agent-os

## Acceptance criteria

### Scénario 1 : réponse tapée avec une pièce
**GIVEN** un job en attente sur une question, et une image jointe dans la saisie
**WHEN** le propriétaire tape « Garde Acme » et envoie
**THEN** le fil montre une bulle à droite « Garde Acme », le nom de l'image dessous
**AND** au rechargement de la page, la bulle et sa pièce sont toujours là

### Scénario 2 : suite d'un job avec une pièce
**GIVEN** un job terminé
**WHEN** le propriétaire envoie « Ajoute le secteur » avec un PDF
**THEN** le fil montre sa bulle et le PDF dessous, puis le travail du nouveau run, sans séparateur « Suite demandée »

### Scénario 3 : fiches nommées et groupées
**GIVEN** un job dont la session lit douze fiches puis en modifie une
**WHEN** les étapes sont finies
**THEN** le fil montre un groupe replié « 12 fiches lues, 1 fiche écrite »
**AND** déplié, chaque ligne porte le nom de sa fiche et son verbe, la fiche écrite un lien vers elle

### Scénario 4 : fichiers, commandes et sous-agent d'un ticket
**GIVEN** un ticket dont la session lit des fichiers, lance une commande décrite et un sous-agent
**WHEN** le propriétaire déplie le groupe
**THEN** il lit le chemin de chaque fichier, le libellé de la commande, et la ligne du sous-agent qui se déplie sur ses propres étapes

### Scénario 5 : même fil pour les trois surfaces
**GIVEN** un job, un tour de l'assistant et un ticket qui reçoivent les mêmes événements
**WHEN** chacun est ouvert
**THEN** les trois fenêtres rendent les mêmes éléments avec les mêmes composants, seuls l'en-tête, les textes d'état et la saisie différant

### Scénario 6 : avancement en bandeau
**GIVEN** un job dont la session tient une liste de quatre tâches, la deuxième en cours
**WHEN** le fil défile
**THEN** un bandeau sous l'en-tête reste visible avec la tâche en cours et « 1 sur 4 », et se déplie sur la liste
**AND** un fil sans liste n'a pas de bandeau

### Scénario 7 : étape en erreur
**GIVEN** un groupe de quatre écritures dont une refusée
**WHEN** il s'affiche
**THEN** il est ouvert, titré « 3 fiches écrites, 1 en échec », son glyphe est en `--warning`, la ligne refusée a son glyphe en `--destructive` et son titre neutre

### Scénario 8 : proposition remplacée
**GIVEN** une proposition à laquelle le propriétaire répond par un texte
**WHEN** l'agent en pose une nouvelle
**THEN** l'ancienne se réduit à la ligne « Proposition remplacée », dépliable, suivie de la bulle du propriétaire puis de la nouvelle carte

### Scénario 9 : saisie pendant le travail
**GIVEN** un job en cours, sans question
**WHEN** le propriétaire tape un texte et presse Entrée
**THEN** rien ne part, le texte reste, l'aide dit « Envoi à la prochaine question »
**AND** quand la question arrive, l'envoi s'ouvre et le même texte, toujours dans le champ, part comme réponse au geste du propriétaire

### Scénario 10 : outil inconnu
**GIVEN** un événement `tool` nommé `mcp__meteo__get_forecast`, sans cible ni libellé
**WHEN** il s'affiche
**THEN** sa ligne se lit « Meteo · get forecast »

### Scénario 11 : pièce indisponible
**GIVEN** une réponse dont une pièce est refusée par agent-os (409 `attachment_unavailable`)
**WHEN** le propriétaire envoie
**THEN** un toast le dit, le texte reste dans la saisie, les pièces en sortent, aucune bulle n'est ajoutée

### Scénario 12 : run d'avant la release
**GIVEN** un job dont les événements n'ont ni `message` ni cible d'outil
**WHEN** son fil est rouvert
**THEN** il se lit comme avant : séparateur « Suite demandée », « Écriture dans le CRM » pour un outil de l'app, « Fiche écrite » pour une entité

### Scénario 13 : run arrêté pendant une étape
**GIVEN** un ticket dont une commande et un sous-agent sont en cours
**WHEN** le run échoue
**THEN** leurs lignes cessent de briller et passent à l'état arrêté, la ligne d'état du run reste celle d'un run de dev

### Scénario 14 : personne opposée à la prospection
**GIVEN** une étape qui lit la fiche d'une personne opposée à la prospection, puis une action qui lui est liée
**WHEN** le fil s'affiche
**THEN** les deux lignes gardent le libellé de leur verbe et leur type, sans nom ni titre

### Scénario 15 : réponse à un ticket
**GIVEN** un ticket en attente, dont la narration compte plusieurs messages et groupes d'étapes
**WHEN** le propriétaire répond et que le run repasse en file
**THEN** la narration reste affichée, suivie de sa bulle et de la ligne « En file »

## Tests à écrire

### Unit
- `src/lib/agent-jobs/thread.test.ts` :
  - un `message` et chaque réponse `text` d'un `answer` donnent un tour `owner` ; les pièces d'un `answer` à plusieurs réponses vont au premier seulement ; un `answer` de choix n'en donne pas
  - une chaîne dont le second run commence par `message` n'a pas de séparateur de suite ; sans `message`, elle le garde
  - une étape garde `target`, `label` et `agentId` ; un `agent` est une étape du bloc, les appels de son `agentId` ses enfants, même reçus avant lui
  - un `entity` rejoint l'étape d'écriture de même cible ; sans elle, il garde sa ligne
  - un run qui échoue, s'interrompt ou repart ferme en `stopped` ses étapes et sous-agents en cours, un run terminé en `done`
  - un run remis en file après une réponse garde ses textes et ses étapes
  - un texte s'ouvre sur `startsMessage` ou après un autre élément, sinon il prolonge le dernier ; deux messages séparés par un `todo` ne se collent pas
  - un outil masqué n'entre pas dans le fil : il n'ouvre aucun bloc, un sous-agent garde sa ligne
  - `todo` et `agent` sont lus pour tout fil ; un `todo` vide efface la liste ; les textes d'état viennent de `statusTexts`
  - une proposition répondue par un texte devient `Remplacée`, suivie du tour `owner`
- `src/lib/agent-jobs/thread-segments.test.ts`, `thread-activity.test.ts` :
  - un tour `owner` forme son propre segment ; un sous-agent en cours seul ne compte pas comme une étape en cours
- `src/lib/agent-jobs/tool-labels.test.ts` :
  - ordre des titres : fiche nommée, fiche sans libellé, chemin, libellé, table, verbe d'un outil de l'app sans cible (`crm_update`, `crm_upload`), libellé tiré du nom (forme simple, forme plugin, nom sans préfixe)
  - `ToolSearch` est masqué
- `src/components/features/admin/agents/tool-icons.test.ts` :
  - glyphe d'un fichier, d'une commande, d'un skill, de Gmail et du navigateur
- `src/lib/agent-jobs/thread-steps.test.ts` :
  - une étape en erreur d'un sous-agent compte ; les fiches citées, celles des sous-agents comprises, et l'appel qui les a écrites
- `src/lib/agent-jobs/prompt-mode.test.ts` :
  - mode de la saisie par statut, pour un job et un run de dev ; aucune suite avant le rejeu du fil
- `src/components/features/admin/agents/use-prompt-draft.test.ts` :
  - un envoi retient le suivant ; les pièces parties quittent la saisie, une pièce ajoutée entre-temps y reste ; un refus garde le texte, une pièce indisponible retire les pièces
- `src/lib/assistant/conversations.test.ts` :
  - deux messages qui se suivent sont séparés
- `src/lib/agent-jobs/step-summary.test.ts` :
  - compte par nature, singulier et pluriel, ordre fixe ; « N étapes » pour le reste ; les étapes en erreur et les étapes arrêtées comptées à part ; une étape seule n'a pas de résumé
- `src/lib/agent-jobs/follow-up-scope.test.ts` :
  - même run, même texte et mêmes pièces dans un autre ordre donnent la même portée ; une pièce de plus en donne une autre
- `src/lib/admin/record-href.test.ts` :
  - page d'une entreprise, d'un lead, d'une fiche de mission, d'une déclaration ; rien pour un type sans page ni pour un identifiant hors de sa forme
- `src/components/features/admin/agents/ThreadContentItem.test.tsx` :
  - les liens d'une fiche comptable écrite restent ceux d'aujourd'hui
- `src/lib/dev/run-progress.test.ts` :
  - heures du dernier run d'une chaîne ; tâche que montre le bandeau, aucune quand toutes sont faites
- `src/lib/agent-os/run-events.test.ts`, `src/server/agent-os/events.test.ts` :
  - `message`, les champs de `tool` et les pièces de `answer` sont relayés ; des champs nuls et une liste de pièces absente se lisent ; un genre inconnu reste sauté
- `src/lib/schemas/agent-job.test.ts`, `src/server/actions/agent-jobs.test.ts` :
  - six pièces ou un doublon sont refusés ; les identifiants partent avec la réponse et la suite ; 409 `attachment_unavailable` rendu en `reason`
- `src/server/agent-os/client.test.ts` :
  - les pièces entrent dans le corps de la réponse et de la suite
- `src/app/admin/(protected)/api/runs/[id]/attachments/[attachmentId]/route.test.ts` :
  - une image se sert en ligne, un PDF se télécharge, un SVG et une page HTML restent refusés
- `src/app/admin/(protected)/api/record-labels/route.test.ts` :
  - refus sans session, refus au-delà de cinquante références, référence dont l'identifiant contient un `:`
- `src/components/features/admin/agents/use-record-labels.test.ts` :
  - les références d'un rendu partent ensemble, par lots de cinquante ; une référence déjà connue n'est pas redemandée ; une référence introuvable l'est une fois par écriture ; une erreur laisse le libellé du verbe

### Integration
- `src/server/mcp/record-labels.integration.test.ts` :
  - libellé d'une entreprise, d'un lead, d'une action de prospection, d'une mission, d'une facture
  - `null` pour une fiche introuvable ou un type inconnu ; `{ label: null }` pour une personne opposée à la prospection, une action liée à cette personne, une note, un taux
  - chaque entité enregistrée a son nom français

### E2E
- Recette `/verify` (faux agent-os, tenue par `/verify`) : scénarios 1, 3, 4, 6, 9 et 13, à 380 px de large, thème clair et sombre

## Edge cases

- **Texte tapé pendant le travail puis fin du job** : la saisie devient celle d'une suite, le texte reste
- **Texte tapé puis job échoué** : la saisie disparaît, le brouillon reste tenu par la fenêtre tant qu'elle est ouverte
- **Fiche introuvable** (supprimée depuis, ou par l'étape elle-même) : libellé du verbe et type de la fiche, sans lien
- **Fiche lue introuvable puis créée sous le même identifiant** : relue à l'écriture, ses lignes prennent son nom et son lien
- **Fiche sans nom** (note, personne opposée) : libellé du verbe et type de la fiche, avec son lien
- **Liste de fiches** (`query`, cible sans identifiant) : « Liste de fiches » et le type, sans lien
- **Groupe en cours** : tant qu'une seule étape est finie, elle garde sa ligne ; le groupe se forme à la deuxième
- **Sous-agent sans étape** : sa ligne ne se déplie pas
- **Sous-agent lancé par un sous-agent** : agent-os n'annonce pas le second, les étapes qui portent son `agentId` restent des étapes ordinaires du bloc
- **Étape finie dont le départ manque** (flux repris en cours) : la ligne existe, sans durée, avec sa cible
- **Relance à neuf d'un run de dev** : le `todo` vide d'agent-os efface le bandeau jusqu'à la liste suivante
- **Pièce d'un run purgé** : la lecture rend 404, le nom reste dans la bulle
- **Fenêtre à sa largeur minimale (320 px)** : le bandeau tronque la tâche en cours, le compte reste entier
- **Tour réglé de l'assistant** : message, nom des pièces et texte seulement, sans étapes ni réponses tapées
- **Pièce sans texte** : l'envoi d'une réponse ou d'une suite reste désactivé tant que le champ est vide

## Architectural decisions

### Décision : un modèle unique plutôt qu'un réducteur par surface

**Options envisagées :**
- **A. `reduceThread` pour tout fil** : une seule suite de tests, un événement ajouté par agent-os vaut partout
- **B. Garder `reduceDevThread` et un contexte `dev`** : le fil d'un run de dev reste réduit à son dernier message, deux modèles à tenir alignés

**Choix : A**

**Rationale :**
- Le propriétaire a retenu le 2026-12-23 toute la narration et les étapes repliées pour le run de dev
- agent-os n'aiguille plus ses événements par type de run : le modèle n'a plus de raison de le faire

### Décision : d'où vient le titre d'une étape

**Options envisagées :**
- **A. Cible, libellé, puis une courte table et un libellé tiré du nom** : la table ne garde que les outils sans cible et les verbes de l'app ; tout outil inconnu s'affiche proprement sans code
- **B. Aucune table** : « Jina · read url » à la place de « Lecture d'une page »
- **C. Une ligne de table par outil** : le fil casse en nom brut à chaque outil ajouté

**Choix : A**

**Rationale :**
- La cible et le libellé couvrent les fiches, les fichiers, les commandes et les skills sans table
- Les quelques phrases restantes n'ont aucune autre source que le code

### Décision : où se résout le nom d'une fiche

**Options envisagées :**
- **A. Route de lecture et hook côté fenêtre** : les événements traversent le relais SSE tels quels, le nom arrive par lot, mis en cache
- **B. Dans le relais SSE** : chaque événement `tool` attend une lecture en base avant de partir, le relais devient dépendant du domaine freelance

**Choix : A**

**Rationale :**
- Le relais reste une traduction du contrat d'agent-os (ADR-019)
- Un nom qui tarde ne retient pas le texte du fil

### Décision : étapes des tours passés de l'assistant

**Options envisagées :**
- **A. Message, pièces et texte seulement** : aucun changement de schéma, l'historique reste lisible après la purge des runs à 30 jours
- **B. Garder les éléments du fil de chaque tour en base** : même rendu que le tour actif, mais des références de fiches et de fichiers conservées au-delà du run

**Choix : A**

**Rationale :**
- La capacité se ferme pour une raison écrite : l'historique d'une conversation est son texte (`07-assistant-interne-design.md`)
- Le tour actif, lui, rend le fil commun entier
