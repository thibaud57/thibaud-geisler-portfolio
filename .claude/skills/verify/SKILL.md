---
name: verify
description: Recette de /verify pour le portfolio. Pilote l'application Next.js lancée, site public et espace admin, dans un navigateur et par requêtes HTTP. À lancer avant chaque commit qui touche du code exécutable.
argument-hint: "[complet]"
allowed-tools: Bash(just dev), Bash(just stop), Bash(just logs), Bash(curl -s http://localhost:3000/*), mcp__plugin_playwright_playwright__*
---

# verify - Recette du portfolio

## Principes

Repris du `/verify` intégré de Claude Code 2.1.318, relevé le 2026-11-24.

- Vérifier, c'est observer l'app lancée : la lancer, l'amener là où le code modifié s'exécute, capturer ce qu'elle rend. Ni tests, ni typecheck, ni import d'un module interne suivi d'un appel
- Périmètre : le diff complet, commits de la branche et working tree (`git diff @{u}..`, `git diff origin/HEAD...`, `git diff HEAD`), ou ce que l'appelant nomme. Dire le nombre de commits. Sans diff ni périmètre nommé, le dire et s'arrêter
- Le diff fait foi, toute description est une affirmation à son sujet : un écart entre les deux est un constat
- La surface est l'endroit où l'utilisateur, humain ou programme, rencontre le changement. Une fonction interne n'en est pas une : suivre son appelant jusqu'à l'écran, la route ou l'outil qui l'atteint
- Sans surface exécutable (doc, types, configuration sans effet, tests seuls) : SKIP en une ligne. Diff mixte : vérifier le code, ignorer les tests. Lire un test pour savoir quoi contrôler reste permis
- Jouer le plus petit chemin qui exécute le code modifié, de bout en bout par l'interface réelle : si l'utilisateur clique, cliquer, pas appeler l'action sous l'écran
- Relire son plan avant de lancer : s'il ne contient que build, typecheck et tests, il ne vérifie rien. Trouver une étape qui atteint la surface ou rendre BLOCKED
- Le changement confirmé, sonder autour à la même surface : champ vide, valeur trop longue, action faite deux fois, état périmé dans un second onglet, Échap au mauvais moment, erreurs voisines de celle du diff
- Capturer ce que l'app renvoie, la mémoire n'est pas une preuve. Un comportement inattendu se capture puis s'attribue au changement ou à l'environnement, il ne se contourne pas. Une casse sans rapport est un constat
- Isoler l'état partagé avec le poste : ports, fichiers temporaires, sessions
- Chemin qui supprime, publie, envoie ou écrit hors du dépôt, sans dry-run ni cible sûre : ne pas le jouer, vérifier autour, dire ce qui n'a pas été joué

## Modes

| Mode | Quand | Ce qui se joue |
|------|-------|----------------|
| Diff (défaut) | avant chaque commit de code | les flux dont la zone croise le diff, pilotés en direct, puis des sondes autour du changement |
| Complet (argument `complet`) | fin de feature, avant une mise en production | `just verify-all`, puis en direct les flux de la feature qu'aucun scénario ne couvre |

Les scénarios de `verify-all` pilotent l'app lancée de l'extérieur : tous par `just verify-all`, un seul par `just verify <parcours>` (nom de la dernière colonne de `Flux par zone`). Ce ne sont pas les tests du dépôt, que cette recette ne lance jamais.

## Lancer

```bash
just db       # Postgres et migrations de portfolio_dev
just db-seed  # base neuve : données de dev fictives (sans effet si déjà semée)
just dev      # serveur en fond, rend la main quand le port répond et annonce son log
just logs     # dernières lignes du log (`-f` pour suivre)
```

- **Prérequis** : `.env` complet et jamais lu, conteneur Postgres `healthy` (`docker ps`). Pour l'espace admin, un compte portant `ADMIN_EMAIL` : celui de la première connexion Google, ou celui de `just db-seed` sur une base neuve. Pour les scénarios : Chrome installé sur le poste, ou le Chromium de l'image quand `PLAYWRIGHT_BROWSERS_PATH` est posé (worker d'agent-os) ; ils lisent la base par `DATABASE_URL`, exportée par `just`. Données de la base de dev que les scénarios lisent sans les créer, fournies par `just db-seed` sauf le CV : `visiteur-projets` un projet client et un projet personnel publiés, `referencement` et `agents-portfolio` un projet publié, `visiteur-cv` et `agents-portfolio-suppression-depot` le CV français dans le bucket de dev
- **Prêt quand** : `just dev` a rendu la main, puis `http://localhost:3000/fr` répond 200. La première page compile à la demande, compter une minute. `just dev` échoue, log à l'appui, si le port est tenu par un autre process ou si le serveur s'arrête au démarrage
- **Arrêt** : `just stop`
- **Isolation** : navigateur vierge, log dans un dossier temporaire, entités de test sous un préfixe propre au passage. Un worktree sur un autre port pose dans son `.env` `PORT`, `NEXT_PUBLIC_SITE_URL` et `BETTER_AUTH_URL` sur ce port, et sa propre `DATABASE_URL` (les bases de test s'en dérivent) ; `just dev`, `just stop` et les scénarios lisent `PORT`. Le MCP Playwright ne sert qu'une session à la fois

## Piloter

Deux domaines dans la même application : le site public sous `/fr` et `/en`, l'espace admin sous `/admin`. S'y ajoutent les routes d'API et le serveur MCP. Tout ce qu'un utilisateur fait en cliquant se pilote dans un navigateur par le MCP Playwright.

### Site public

1. Ouvrir `http://localhost:3000/fr/<route>`
2. Agir sur l'écran que le diff touche
3. Capturer l'écran, relever les erreurs de console

```bash
curl -s http://localhost:3000/fr/contact -D - -o /dev/null    # en-têtes de sécurité et CSP
curl -s http://localhost:3000/sitemap.xml
curl -s http://localhost:3000/llms.txt
curl -s http://localhost:3000/api/assets/<clé> -o /dev/null -w "%{http_code}\n"
```

### Espace admin

```bash
just dev-login <dossier temporaire>/admin.jar
cp <dossier temporaire>/admin.jar <dossier de sortie du MCP>/admin.txt
```

`just dev-login` crée une vraie session pour le compte admin, sans passer par Google. Le MCP ne lit en `file:` que son dossier de sortie : `PLAYWRIGHT_MCP_OUTPUT_DIR` quand il est posé (`/tmp/playwright-output` dans le worker d'agent-os), sinon `.playwright-mcp/` à la racine de la session. Il recopie dans sa sortie le code qu'on lui passe : le cookie se lit donc depuis le disque, jamais en clair dans le code.

```js
async (page) => {
  await page.goto("file:///<dossier de sortie du MCP>/admin.txt")
  const jar = await page.evaluate(() => document.body.innerText)
  const cookies = jar.split("\n").map((l) => l.replace(/^#HttpOnly_/, "")).filter((l) => l && !l.startsWith("#"))
    .map((l) => l.split("\t")).filter((p) => p.length >= 7)
    .map((p) => ({ name: p[5], value: p[6].trim(), url: "http://localhost:3000" }))
  await page.context().addCookies(cookies)
  await page.goto("http://localhost:3000/admin/<écran>")
  return cookies.map((c) => c.name)   // les noms, jamais les valeurs
}
```

- Supprimer `admin.txt` du dossier de sortie dès les cookies posés
- En fin de passage : `clearCookies()` dans le navigateur, déconnexion, puis suppression du jar, qui vaut une session admin

```bash
curl -s http://localhost:3000/api/auth/sign-out -X POST -b <jar> -c <jar> \
  -H "Origin: http://localhost:3000" -H "Content-Type: application/json" -d '{}'
```

- **Sans session** : `curl -s http://localhost:3000/admin -o /dev/null -D -` répond 307 vers `/admin/login`
- **Garde admin** : `curl -s http://localhost:3000/admin/<écran> -H "Cookie: better-auth.session_token=forged.value" -o <dossier temporaire>/forged.html`. Le proxy laisse passer ce cookie forgé, la garde serveur doit tout refuser : aucun texte propre à l'écran ne doit figurer dans la réponse
- **Listes** : 25 lignes par page, filtrer par le champ de recherche avant de lire les lignes. `?detail=<id>` ouvre la vue détail sans clic

Une action doit aussi se protéger elle-même : sans cookie le proxy répond 307 avant l'action, avec un cookie forgé c'est l'action qui répond 401. Seul un POST direct le prouve, depuis un script `.mjs` d'un dossier temporaire. L'id de l'action se lit dans le `server-reference-manifest.json` de la page, sous `.next/dev/server/app/admin/(protected)`, une fois la page servie. Le corps se construit avec le `encodeReply` que Next embarque, jamais à la main : un champ mal préfixé arrive `undefined` et renvoie de fausses erreurs de validation.

```js
const req = require("module").createRequire("<racine du dépôt>/package.json")
const { encodeReply } = req("next/dist/compiled/react-server-dom-turbopack/client.edge.js")
const fd = new FormData()
fd.append("slug", "<préfixe du passage>-a")
const body = await encodeReply([{ ok: null, errors: {}, message: null }, fd])   // (prevState, formData)
// action liée par bind(null, id) : encodeReply([id, prevState, fd]) ; action à arguments simples : encodeReply([id])
await fetch("http://localhost:3000/admin/<écran>", { method: "POST", body, redirect: "manual",
  headers: { "Next-Action": "<id>", Accept: "text/x-component", Origin: "http://localhost:3000", Cookie: "<cookie forgé ou absent>" } })
```

### Base et logs

```bash
docker exec -i thibaud-geisler-portfolio-postgres-1 psql -U portfolio -d portfolio_dev -A <<< '<SQL>'   # poste ; les scénarios passent par `pg`
grep -c 'event.*"<événement>"' <log annoncé par just dev>
```

- Les tables du CRM vivent dans le schéma `freelance`, celles du suivi de développement dans `dev_tracking`, l'authentification dans `auth`, le reste dans `public`
- Semer une fiche en SQL demande un `id` et un `"updatedAt"` explicites. Les ids sont du texte libre : un id lisible sous préfixe passe dans `/admin/<écran>/<id>` et dans `?detail=`
- Erreurs remontées à Sentry : `sentry issue list <org>/<projet> --limit 5 --fresh`, l'ingestion prend 15 à 60 s. Détail dans `docs/knowledges/sentry.md`

### Serveur MCP

```bash
curl -s http://localhost:3000/api/mcp/<domaine> -X POST -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"verify","version":"0"}}}'
```

- Domaines : `crm`, `portfolio`, `missions` et `dev`. Sans clé, la requête répond 401
- **Clé jetable** : un script `.mjs` d'un dossier temporaire importe `defaultKeyHasher` de `node_modules/@better-auth/api-key/dist/index.mjs`, hache un secret `tgp_…` et écrit un `insert into auth.apikey` envoyé à `psql` sur stdin : id fixe, `"referenceId"` = id d'une ligne de `auth."user"`, `permissions` `'{"crm":["read","write"]}'` (ajouter `"portfolio"` pour ce domaine), `"rateLimitTimeWindow"` 3600000, `"rateLimitMax"` 1000, dates explicites. Supprimer la ligne en fin de passage
- **Outils** : le même script importe le client par `pathToFileURL("<racine du dépôt>/node_modules/@modelcontextprotocol/client/dist/index.mjs")` et ouvre un `StreamableHTTPClientTransport` sur `/api/mcp/<domaine>` avec l'en-tête `Authorization: Bearer <clé lue d'un fichier>`
- Le secret reste dans un fichier, jamais dans une commande : `curl -H @<fichier>` pour une requête directe

### Faux agent-os

`scripts/_agent-os.mjs` sert les routes d'`agent-os` au format du contrat, données fictives, sans quota. Une route qui manque s'y ajoute, jamais dans un second script. Il se lance en fond sur un port libre, puis l'app contre lui (`AGENT_OS_URL` en préfixe, qui prime sur le `.env`) :

```bash
node .claude/skills/verify/scripts/_agent-os.mjs 8099   # en fond
AGENT_OS_URL=http://localhost:8099 just dev
curl -X PUT http://localhost:8099/_fake -d '{"GET /repos":{"status":503}}'   # panne ; `delayMs` : lenteur ; `{}` : nominal
curl -X PUT http://localhost:8099/_fake -d '{"runs":{"<id>":{"status":"failed","failure_reason":"push_failed"}}}'   # déplacer un run créé
curl -X PUT http://localhost:8099/_fake -d '{"events":{"<id>":[{"kind":"text","text":"Je lis.","starts_message":true}]}}'   # événement d'un run
```

### Webhook GitHub

`scripts/_github-event.mjs` envoie un événement `pull_request` fictif à l'app, signé par `GITHUB_WEBHOOK_SECRET` (32 caractères au moins, la même valeur pour `just dev` et le script, en préfixe des deux commandes quand le poste n'en a pas). Un script ad hoc l'importe et se lance par `just --command node <script>` :

```js
import { sendPullRequestEvent } from "<racine du dépôt>/.claude/skills/verify/scripts/_github-event.mjs"
await sendPullRequestEvent({ repo: "acme/agent-veille", branch: "feat/alertes", number: 148 })   // rend le statut HTTP
await sendPullRequestEvent({ repo: "acme/agent-veille", branch: "feat/alertes", number: 148, action: "closed", merged: true })
```

### Image de production

Une montée de Next, de Prisma ou du SDK Sentry se prouve sur l'image que le déploiement construit. Elle se build et tourne sans aucun secret, contre un Postgres jetable :

```bash
docker build -t portfolio-verif --build-arg NEXT_PUBLIC_SENTRY_DSN="$(gh variable get NEXT_PUBLIC_SENTRY_DSN)" .   # idem pour les autres NEXT_PUBLIC_*
docker network create verif-net
docker run -d --name verif-pg --network verif-net -e POSTGRES_USER=verif -e POSTGRES_PASSWORD=verif -e POSTGRES_DB=portfolio postgres:18-alpine
docker run -d --name verif-app --network verif-net -p 3100:3000 \
  -e DATABASE_URL="postgresql://verif:verif@verif-pg:5432/portfolio" \
  -e SKIP_ENV_VALIDATION=true -e SENTRY_ENVIRONMENT=development portfolio-verif
docker rm -f verif-app verif-pg && docker network rm verif-net && docker rmi portfolio-verif   # en fin de passage
```

- `docker logs verif-app` liste les migrations appliquées, puis les routes publiques répondent 200 sur une base vide
- Attendus sans secrets, sans rapport avec le changement : `/api/auth/*` en 500, images `/_next/image` en 400, action de contact en `smtp_error`

### Ce qui se capture

- **Écrans** : 1280 et 390 px de large, français et anglais, thème clair et sombre, états de l'écran touché (vide, erreur de validation, suppression refusée), modales comprises
- **Evidence** : une capture par écran, les erreurs de console de `localhost:3000`, les lignes d'événement du log, l'état en base
- **Diff visuel** : mesurer plutôt que regarder (`getBoundingClientRect`, `getComputedStyle`, capture d'un élément) et comparer à l'extrait de design que l'appelant fournit, sinon aux règles de `docs/DESIGN.md`. Un écart à la maquette qui applique une règle de `docs/DESIGN.md` est conforme. Tout autre écart est un constat, jamais corrigé en silence

## Effets et limites

- Le formulaire de contact envoie un vrai e-mail : ne le soumettre que si le diff le touche, une seule fois. En mode complet sans ce diff, l'ouvrir sans l'envoyer et le dire dans le rapport
- Une erreur provoquée part au Sentry réel, image de production comprise (`SENTRY_ENVIRONMENT=development` les tient hors de `production`). Résoudre les issues créées en fin de passage par `sentry issue resolve <SHORT-ID>`, après avoir vérifié leur `firstSeen`
- Un dépôt d'asset écrit dans le bucket R2 de dev : le supprimer par l'écran Assets avant de rendre la main. Le dépôt du CV par `portfolio_upload` remplace le vrai fichier de dev sur sa clé fixe : lire d'abord le CV et son ETag, le redéposer à l'identique en fin de passage, même après un échec, puis comparer les octets. Un CV au-dessus du plafond de fichier (`src/lib/file-limits.ts`) ou qui n'est pas un PDF ne se rétablit pas : ne pas le remplacer. `agents-portfolio-suppression-depot` le fait lui-même
- La récupération du logo d'une entreprise appelle le site saisi et écrit le logo dans le bucket R2 de dev : n'y mettre qu'une page de test, puis remettre `"logoFilename"` à null en SQL avant de supprimer l'asset, refusé sinon comme encore utilisé
- `crm_upload` écrit le logo d'une entreprise dans le bucket R2 admin de dev, et `crm_delete` d'une entreprise l'en retire : n'y déposer que des images fictives sur une entreprise de test. Un lead de test se vieillit par SQL sur ses seules dates (`createdAt`, action répondue), jamais une fiche existante. Après un échec, une entreprise supprimée par SQL laisse son logo dans le bucket : le retirer par l'écran Assets. `agents-crm-suppression-depot` le fait lui-même
- `missions_upload` écrit le fichier d'une pièce contractuelle ou d'un document de CRA dans le bucket R2 admin de dev, et `missions_delete` d'un CRA non envoyé l'en retire : n'y déposer que des fichiers fictifs sur une mission d'essai, puis supprimer l'objet par ses outils ou l'écran de la mission avant de rendre la main. Un CRA envoyé et un chantier non vide ne se suppriment pas par un agent : ne les jouer que sur des fiches d'essai
- Créer, enregistrer ou supprimer un projet ou un tag fait renuméroter toute sa liste par l'app : le rang et la date de modification des autres projets, et des autres tags de la même catégorie, sont réécrits à chaque fois. Créer au rang proposé par le formulaire garde les rangs identiques, un autre rang ou un glisser les décale. `publication`, `agents-portfolio` et `agents-portfolio-suppression-depot` passent par là
- `just verify-all` prend plusieurs minutes et écrit dans la base de dev : `accueil`, `publication`, `prospection`, `calendrier`, `opportunites-entretiens`, `opportunite-acceptee`, `suivi-mission`, `chantiers-mission`, `cra-mission`, `historique-experiences`, `projets-dev`, `kanban-dev`, `pull-request-dev`, `signaux`, `contacts`, `opposition`, `revue-hebdo`, `agents-crm`, `agents-portfolio`, `agents-portfolio-suppression-depot` et `agents-crm-suppression-depot` créent leurs entités sous un préfixe `verify-<hex>` et les retirent en fin de passage, même après un échec. Tous les scénarios admin ouvrent une vraie session par `just dev-login` et la ferment en fin de passage. `suivi-mission` dépose un fichier dans le bucket R2 de dev par le formulaire d'une phase puis le supprime avec sa pièce, par l'app. `cra-mission` dépose deux relevés dans le même bucket par le détail d'un CRA et les supprime avec lui, par l'app. `historique-experiences` sème trois opportunités acceptées et une refusée en SQL, écrit un journal, ses notes et un second journal par les écrans et les outils du CRM, supprime le journal de l'expérience Acme depuis l'Historique et part par SQL pour le reste, journaux et notes compris. `agents-crm`, `agents-portfolio`, `agents-portfolio-suppression-depot`, `agents-crm-suppression-depot`, `historique-experiences`, `projets-dev` et `opposition` créent de vraies clés d'API par l'écran Clés d'API et les suppriment en fin de passage. `agents-crm` crée aussi un candidat de sourcing, qu'aucun écran ne supprime : il part par SQL en fin de passage. `projets-dev` lie à son projet de test un projet public perso existant, sans écrire sa ligne. `kanban-dev` sème son projet et sa carte faite en SQL, `pull-request-dev` son projet et ses cartes. Les `visiteur-*` et `referencement` ne font que lire, comme `admin-mobile`. Jamais deux passages à la fois
- Le journal d'une expérience est privé (rémunération, ressenti) : ne l'écrire que sur une opportunité acceptée fictive sous le préfixe du passage, jamais sur une expérience réelle de l'Historique. L'app refuse la suppression par un agent d'un journal écrit, et `crm_delete` ne retire qu'un journal vide : en fin de passage, supprimer le journal de test depuis l'Historique ou, pour un reste, par SQL, avec ses notes, avant l'opportunité (suppression refusée « Supprimez d'abord le journal de cette expérience. »)
- La base de dev porte les données fictives de `just db-seed`, communes à tous les passages. Toute entité de test est fictive (domaine `example.com`), préfixée par passage et supprimée dans l'ordre des contraintes : projet, puis entreprise et tags, puis assets. Une entité existante modifiée pour un test se restaure et se compare champ par champ. Jamais `just db-reset`
- `just db` applique les migrations en attente, migrations de données comprises
- La connexion par Google demande un vrai compte et un vrai navigateur : geste du propriétaire, la recette en contrôle le log et les tables `auth`
- `just stop` tue sous Windows ce qui écoute sur le port 3000, quel qu'en soit le propriétaire ; sous Linux, seulement le serveur que `just dev` a lancé
- L'onglet de réservation du formulaire de contact charge Calendly et ses cookies tiers une fois activé
- Chercher la valeur d'un secret dans le build exigerait de lire `.env` : geste du propriétaire
- Le relais se pilote contre le faux agent-os (§ Faux agent-os) : ses cas (événement inconnu, échec, `Last-Event-ID`) se forcent, sans quota. L'agent-os local ne sert d'amont qu'aux flux « Jobs du CRM », « Assistant » et « Campagne des agents internes ». Il lit le bot Telegram de test, jamais celui de la production, qui reste en route. Un bot n'a qu'un lecteur : aucun autre agent-os local lancé pendant le passage
- Le flux « Jobs du CRM » joue de vrais runs sur l'agent-os local : ils consomment du quota, écrivent la fiche de l'entreprise ou du lead de test et ajoutent des lignes `CrmJobRun`. L'entreprise et le lead de test portent le préfixe du passage et se suppriment en fin de passage, leurs `CrmJobRun` partent avec eux (cascade), sans toucher aux vraies fiches. Chaque run envoie ses notifications au chat du bot de test. Pas de scénario `verify-all` : un run réel n'est pas déterministe et consomme du quota
- Un run lancé depuis une carte de Dev sur un vrai agent-os consomme du quota, notifie le chat Telegram et pousse une branche sur le dépôt du projet, une clôture y ouvre une pull request : jamais sur un dépôt suivi pour de vrai, seulement sur un dépôt de test, dont la branche et la pull request se suppriment en fin de passage
- Le flux « Assistant » a les mêmes effets : quota, notifications au chat du bot de test. Chaque tour écrit une conversation dans la base de dev, supprimée par l'écran Conversations en fin de passage. Une pièce jointe se dépose chez l'agent-os local, qui la purge lui-même ; ses fichiers de test se suppriment du dossier temporaire en fin de passage. Une proposition ne s'accepte que si elle n'écrit que sur une fiche de test du passage, sinon « Refuser » ou arrêter le tour
- Un « Lancer un sourcing » réel dépose de vrais candidats dans la base de dev, et un « Garder la sélection » lance un `add_lead` dont la proposition créerait un vrai lead : ne jamais accepter une proposition sur un candidat réel. Avec des candidats semés en SQL sous le préfixe du passage, les ajouts se jouent jusqu'à la proposition, puis « Arrêter le run ». Les candidats déposés ou semés sont supprimés par SQL en fin de passage, aucun écran ne les supprime. Les runs « Revue du jour » et « Préparer avec l'agent » s'arrêtent à leur proposition : ne rien écrire dans le journal ni dans les revues réelles
- La campagne des agents internes écrit dans `CrmJobRun`, `SourcingCandidate`, `AssistantConversation` et `AssistantTurn`, en plus des fiches de test : tout part en fin de passage, contrôlé par SQL. Les commandes du poste écrivent par les outils comme les jobs ; `/crm-scout` lit le vrai Gmail et marque lus les fils qu'il traite : relever avant les fils non lus de ses deux libellés, les remettre non lus après
- Entreprise de test des jobs : une fiche fictive finit « Terminé » sans proposition, l'annuaire des entreprises ne la trouvant pas. Prendre au passage une grande société publique que l'annuaire trouve en un seul résultat : son nom n'est saisi que dans la base de dev, jamais écrit dans le dépôt (public) ni dans un rapport versionné ; id, slug et site restent préfixés sur `example.com`. Les personnes (lead, contact d'un candidat) restent fictives : les jobs qui les traitent atteignent leur proposition sans vraie identité

## Flux par zone

Zones sous `src/`, sauf mention.

| Zone du diff | Flux à piloter | Scénario `verify-all` |
|--------------|----------------|-----------------------|
| `app/[locale]/`, `components/`, `i18n/`, `messages/` (racine) | Site : ouvrir la page touchée en `/fr` et en `/en`, à 1280 et 390 px, changer de langue et de thème depuis l'en-tête | `visiteur-projets`, `visiteur-pages`, `visiteur-preferences`, `visiteur-mobile` |
| `components/cookies/` | Site, navigateur vierge : refuser les cookies, recharger : choix enregistré, bandeau absent | `visiteur-consentement` |
| Page et action de contact (`server/actions/contact.ts`, `lib/mailer.ts`) | Site : soumettre le formulaire par le navigateur : message de succès, événement dans le log | aucun |
| `app/admin/(protected)/<écran>/`, `server/actions/`, `server/queries/` | Admin : sur l'écran touché, créer, modifier puis supprimer une entité de test. Un refus attendu (entité encore utilisée) s'affiche sans rien écrire | celui de l'écran |
| `server/portfolio/`, écrans `projets`, `tags`, `entreprises` | Admin puis site : créer un tag, une entreprise et un projet en brouillon (page publique introuvable), publier (listes, page, `sitemap.xml`, `llms.txt`), renommer (visible à la requête suivante), dépublier, supprimer | `publication` |
| `server/crm/`, `components/features/admin/board/`, écrans `entreprises`, `leads`, `actions-prospection` (journal, pipeline) | Admin : créer entreprise, lead et action, la glisser dans Fait, y répondre, relire les fiches et l'état en base. Qualifier un lead par pilier : le champ Score suit les paliers avant l'enregistrement, la vue détail montre le bloc Qualification | `prospection`, `chantiers-mission` (board) |
| `actions-prospection/calendrier`, `lib/crm/action-calendar.ts` | Admin : une relance à faire est posée à son jour, glissée sur un autre jour, conservée au rechargement | `calendrier` |
| écrans `opportunites`, `entretiens` | Admin : créer une opportunité puis un entretien avec un lead : le lead passe en RDV planifié. Passer l'opportunité d'un lead à Acceptée : elle rejoint Acceptées, le lead affiche « Deal » hors de En cours, son client entre dans Travaillées | `opportunites-entretiens`, `opportunite-acceptee` |
| `app/admin/(protected)/missions/`, `components/features/admin/missions/`, `server/missions/`, `lib/missions/`, `config/admin-nav-items.ts` | Admin, sur un client actif de test (mission acceptée via une ESN, phase qui couvre aujourd'hui) : le groupe « Suivi mission » du menu l'ouvre, h1 à son nom et badge « via » l'ESN, faits Rôle (phase en cours dessous), Période, TJM (rien de facturé sans CRA envoyé) et Rythme. « Nouvelle phase » avec un bon de commande non signé déposé en PDF : la phase est « À signer » et la card Pièces liste la pièce. Modifier la phase et renseigner « Signé le » : elle n'est plus « À signer » (« À venir » sur une période future). Le lien de la card Pièces ouvre le fichier (200). Supprimer la pièce pointée : refus « Une phase pointe cette pièce. » sans rien écrire. Supprimer la phase puis la pièce, dont l'objet R2 part avec elle. Opportunité acceptée : « Suivi de mission » mène à la page du client, `?mission=<id>` | `suivi-mission` |
| `components/features/admin/missions/workstreams/`, `components/features/admin/board/`, `lib/missions/workstream-view.ts`, `server/queries/workstreams.ts` | Admin, sur la page du même client de test : « Nouveau chantier » (priorité Haute, types Architecture et Développement, estimation 8) : en Backlog dans la table avec « 0/0 », titres du gabarit dans le détail. Sur Board, le glisser de Backlog à En cours : toast « Chantier déplacé », colonne conservée au rechargement. Dans le détail (`?detail=`) : deux tâches dont une cochée (barrée, « 1 sur 2 », « 1/2 » en table) ; « Nouvel epic » par son seul nom, en tête, sa première tâche saisie sans clic, un nom déjà pris refusé, une tâche rangée par « Modifier », un epic supprimé dont les tâches passent dans « Sans epic » ; un chantier lié depuis le formulaire ; un point ouvert coché (barré dans la liste, pastille absente de la table), sa résolution saisie par « Modifier ». Supprimer le chantier : il quitte table et board, ses epics et ses tâches partent | `chantiers-mission` |
| `components/features/admin/missions/cra/`, `app/admin/(protected)/missions/[companyId]/cra/`, `app/admin/(protected)/api/activity-reports/`, `server/missions/activity-report-pdf.tsx`, `lib/missions/activity-report-*.ts`, `components/features/admin/companies/CompanyToolsField.tsx`, `components/features/admin/companies/company-detail.tsx` | Admin : deux outils déclarés dans « Outils des relevés » de la fiche du client de test (l'un validé par Entrée puis typé Temps par son sélecteur, l'autre saisi sans Entrée, resté Autre), la vue détail les liste en « Outils des relevés » avec le badge de leur type ; sur sa page CRA, « Nouveau CRA » d'un mois couvert par une phase : phase proposée, destinataire choisi, « Pré-remplir » (semaines, note, tâche cochée sous « chantier · epic », point ouvert), enregistré en « Brouillon » avec les deux outils « manquant », la table regroupée par année. CRA envoyé : son total « facturés » sous le TJM de la page Mission, absent pour un brouillon. Dans le détail (clic sur la ligne) : une capture PNG et un PDF de deux pages déposés par « Déposer », un fichier au-dessus du plafond de fichier (`src/lib/file-limits.ts`) refusé avec le message du plafond (« Fichier trop volumineux (N Mo maximum). »), le glyphe du type devant chaque outil typé (libellé au survol), la table montre les deux outils en liens. « Exporter le PDF » : fichier `<AAAA-MM>_<Client>_CRA.pdf`, la capture Temps dans le corps sous « Temps passé » (après le Récap de « Présence »), puis les pages du PDF de l'outil Autre en annexe. Date d'envoi renseignée : la table la montre à la place de « Brouillon ». Supprimer le CRA : ses relevés partent avec lui | `cra-mission` |
| `components/features/admin/signals/`, `server/actions/signals.ts`, `lib/crm/signals.ts` | Admin : « Nouveau signal » sur la page d'une entreprise, badge « Récent » dans la card et la vue détail, filtre « Récent » de la liste Entreprises | `signaux` |
| écran `contacts` | Admin : créer un contact, promouvoir un lead en contact : une personne, deux fiches liées | `contacts` |
| `persons/OptOutPersonDialog`, `server/crm/person-guards.ts`, `server/mcp/crm/person-write-tool.ts` | Admin : « Ne plus contacter » sur un lead : nom effacé, relance disparue du journal, sorti des contacts. MCP, clé du seul domaine CRM : `crm_create` d'un lead au même e-mail refusé (« opted out »), `crm_fetch` rend la fiche réduite | `opposition` |
| écran `revues-hebdo`, `lib/crm/review-counters.ts` | Admin : les compteurs suivent le travail de la semaine, la revue s'enregistre sur un vendredi libre | `revue-hebdo` |
| `proxy.ts`, `lib/auth.ts`, `lib/get-current-user.ts`, `lib/admin-whitelist.ts`, `app/admin/layout.tsx`, `app/admin/login/`, `app/api/auth/` | sans session : 307. Cookie forgé : « Accès non autorisé », aucun contenu de l'écran. `just dev-login` puis déconnexion : une ligne `auth.session` en moins | `admin-acces` |
| `proxy.ts`, `i18n/routing.ts` | Site, navigateur vierge : `/` redirige en 307 vers `/en` avec une langue anglaise, vers `/fr` avec une langue non gérée, `/fr` reste `/fr` | `visiteur-langue` |
| `components/layout/admin/`, `components/ui/sidebar.tsx`, `config/admin-nav-items.ts` | Admin à 390 px : sidebar masquée, tiroir ouvert par le header, entrée du tiroir menant à son écran, aucun débordement horizontal | `admin-mobile` |
| `app/admin/(protected)/page.tsx`, `components/features/admin/home/`, `lib/crm/home.ts`, `lib/missions/home.ts` | Admin : `/admin` salue et date le jour. Une action à faire datée d'hier figure dans les Actions du jour, « En retard de 1 j » ; un clic ouvre sa vue détail sans quitter l'accueil, le retour du navigateur la ferme. Calendrier du mois avec les actions et les entretiens planifiés. Suivi mission, sur le client de test : sa carte (badge « via » l'ESN, phase du jour, jours consommés, chantiers, CRA du mois « à créer ») ouvre la mission ; le « CRA `<mois>` à envoyer » de l'agenda ouvre son onglet CRA | `accueil`, `suivi-mission` |
| `app/api/assets/`, `server/assets/`, `lib/r2.ts` | Site : le lien du CV de l'accueil télécharge un PDF non vide | `visiteur-cv` |
| `app/api/assets/`, `server/assets/`, `lib/r2.ts`, écran `assets` | `GET /api/assets/<clé>` : 200 pour l'asset d'un projet publié, 404 sinon. Dossiers privés par `/admin/api/assets/<clé>` avec le jar. Admin : l'écran Assets liste les fichiers des deux buckets, relevés de CRA et pièces contractuelles compris, sous leur nom d'origine, le dossier du filtre en seconde ligne et la fiche qui les utilise en rattachement, sur une seule rangée. La recherche les trouve par ces trois libellés. « Ouvrir » sert l'image ou le PDF en ligne (200, sans `attachment`). Filtre rangé par rubrique (Portfolio, CRM, Suivi mission) : deux dossiers de deux rubriques s'additionnent | aucun |
| `app/api/mcp/`, `server/mcp/`, `lib/mcp-domains.ts`, écran `cles-api` | MCP : `initialize` sans clé : 401. Avec une clé créée par l'écran, appeler l'outil touché puis relire la fiche par l'écran admin. CRM : l'entité légale écrite par `crm_update` se relit dans la card Entité légale, les points d'un lead donnent un score par `crm_fetch`, un candidat de sourcing se crée, s'écarte puis se refuse à la recréation, une entreprise « Ma société » refuse l'entité légale par `crm_update` et son formulaire n'offre pas « Pré-remplir » | `agents-crm`, `agents-portfolio` |
| `server/mcp/delete-input.ts`, `server/mcp/portfolio/`, `server/mcp/upload/`, `app/api/mcp/uploads/`, `server/assets/`, `app/api/assets/`, `server/portfolio/` | Clé du domaine portfolio. **`portfolio_delete`** sur un tag fictif et un projet fictif sous le préfixe du passage : libellé (`nameFr` du tag, `titleFr` du projet) différent refusé et la fiche reste, tag porté par un projet refusé avec la liste des projets, projet publié refusé (« archive it first »), projet archivé supprimé avec sa couverture dans la `cascade` et plus servie (404), tag libéré supprimé ensuite. **`portfolio_upload`** : la commande rendue (`curl -sS --fail-with-body --upload-file`, adresse jamais citée dans le rapport) dépose une couverture de projet, rejouée elle est refusée (« call the upload tool of its domain again »). CV français : lire le PDF et son ETag, `If-None-Match` avec cet ETag sur `/api/assets/documents/cv/cv-thibaud-geisler-fr.pdf` répond 304, remplacer le CV par `portfolio_upload` `{ file: "cv-fr" }` puis `curl`, la même requête répond alors 200 avec un autre ETag, et 304 avec le nouveau. Une clé de projet ne se revalide pas : `If-None-Match` répond 200. Le cache d'un an d'une image de projet (`public, max-age=31536000, immutable`) n'est servi qu'en production, `just dev` répond `no-cache` partout : il n'est observable que sur un `next start` du build, jamais joué par la recette. Rétablir le CV d'origine avant de rendre la main (Effets et limites) | `agents-portfolio-suppression-depot` |
| `server/mcp/crm/` (`delete-refusals.ts`, `uploads.ts`, `entities/`), `server/crm/` (suppressions, `setCompanyLogo`), `server/queries/leads.ts`, `server/company-logo/`, `app/api/mcp/uploads/` | Clé du seul domaine CRM, entités fictives sous le préfixe du passage. **`crm_delete`** : un lead PERDU en conservation est refusé avec son jour de fin (création + 3 ans) et reste. `crm_query` d'un lead avec `retentionOver`, borné par `companyId` à l'entreprise du passage, ne rend que le lead échu (créé par `crm_create`, vieilli par SQL : création et réponse d'une action d'il y a plus de 3 ans). Ce lead est supprimé malgré son statut PERDU, la `cascade` nomme sa personne et son action, un libellé différent est refusé. Une entreprise portant des personnes est refusée avec leur liste et `crm_update`. **`crm_upload`** : la commande rendue (`curl -sS --fail-with-body --upload-file`, adresse jamais citée dans le rapport) dépose un logo PNG d'au moins 32 px, rangé dans `freelance/crm/entreprises/<slug>/` du bucket admin et lu par `/admin/api/assets/<clé>` avec la session. Rejouée, l'adresse est refusée. Un second logo remplace le premier, l'ancien répond 404. Une image de 16 px est refusée en 422 avec sa raison, ticket consommé. L'entreprise supprimée emporte son logo | `agents-crm-suppression-depot` |
| `server/mcp/missions/`, `server/missions/` (suppressions, dépôts), `lib/missions/report-sections.ts`, `components/features/admin/detail/page-record.tsx`, `lib/assistant/page-context.ts` | Clé créée par l'écran (jamais lue), domaines CRM, coché d'office, et `missions`, mission fictive sous le préfixe du passage créée par `crm_create` puis `missions_create`. `missions_search`, `missions_fetch` et `missions_query` en lecture. **`missions_delete`** d'une tâche d'essai : libellé différent refusé et la tâche reste, libellé exact supprimé avec une `cascade` vide. **`missions_upload`** d'un PDF fictif sur une pièce contractuelle d'essai : la commande rendue (`curl -sS --fail-with-body --upload-file`, adresse jamais citée dans le rapport) dépose le fichier, la pièce le porte et la page Mission le montre, rejouée l'adresse est refusée. Contexte de l'assistant : fenêtre ouverte avant le détail, la requête d'envoi (`POST` qui porte `detailEntity`, captée sans agent-os) nomme la fiche mission sur la page Mission et sur la page CRA, et la reprend à la fermeture du détail. Un détail modal garde le focus : le champ de l'assistant n'y reçoit rien, `workstream` ne s'observe pas par l'écran | aucun |
| `server/agent-os/`, `lib/agent-os/`, `app/admin/(protected)/api/runs/[id]/events/` | Relais d'un run : sans session 307, cookie forgé 401 sans appel amont. Sous `just dev-login`, contre le faux agent-os (§ Faux agent-os) : événements traduits avec leur `id`, finding et `kind` inconnu absents, `end` après un statut final, aucun `end` pour un run actif, `Last-Event-ID` transmis | aucun |
| `server/actions/agent-jobs.ts`, `server/queries/job-runs.ts`, `components/features/admin/agents/`, `components/features/admin/companies/`, `components/features/admin/leads/`, `components/features/admin/sourcing/`, `components/features/admin/prospecting-actions/`, `components/features/admin/weekly-reviews/`, `components/features/admin/missions/MissionJobButtons.tsx`, `MissionHeader.tsx`, `server/missions/mission-jobs.ts`, `lib/missions/cra-weeks.ts`, écrans `entreprises`, `leads`, `leads/sourcing`, `actions-prospection`, `revues-hebdo`, `missions` (Mission et CRA) | Jobs du CRM. L'intégration (boutons, badges, fils, garder, écarter, refus) se pilote contre le faux agent-os (§ Faux agent-os). Le run réel ne contrôle que le contrat (un job de chaque sorte jusqu'à sa proposition, après une montée d'agent-os ou de `freelance-toolkit`), contre un agent-os local en v1.2.1 ou plus sur l'`AGENT_OS_URL` du portfolio, `GET /health` répondant d'abord (Effets et limites). Admin, sur une entreprise de test (société publique choisie au passage, Effets et limites) et un lead de test fictif (`Jane Doe`) : **Enrichir** : glyphe « En cours » à côté du nom dans la liste, fil ouvert (étapes et texte au fil de l'eau), puis la proposition « Écrire la fiche … ? » : l'accepter, la fiche écrite apparaît avec son lien. Le lancement est refusé (« Un run est déjà en cours pour cette fiche ») tant que le dernier run de la fiche est actif, tous jobs confondus : jouer l'arrêt sur une seconde entreprise de test. Arrêter avec confirmation : « Interrompu », « Enrichir » revient. Annuler un arrêt : retour à la vue détail. Demander une suite sur un run terminé. Dictée sous Chrome : le texte s'écrit dans le champ, micro enfoncé (la reconnaissance réelle ne se joue pas en headless). Repli de la dictée, contre le faux agent-os qui sert `POST /transcriptions` : Chrome lancé avec `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream`, permission `microphone` accordée, `SpeechRecognition` et `webkitSpeechRecognition` retirés par un script d'init ; micro enfoncé pendant l'enregistrement, désactivé avec la roue pendant la transcription, texte écrit à la suite de la saisie, corps reçu en `audio/webm` (octets `1a45dfa3`) ; texte vide : rien d'écrit ; 502 : toast « Transcription impossible, réessayez » ; 503 : toast « Dictée indisponible pour le moment », micro désactivé et infobulle « Dictée indisponible » ; une frappe pendant l'enregistrement n'envoie rien, pendant la transcription n'écrit rien. `Permissions-Policy` de `/admin` : `microphone=(self)`. **Pré-remplir** (card Entité légale, édition) : run et fil, bouton à l'état du run ; absent du formulaire de la société du propriétaire. **Qualifier** : card Qualification et pied du détail du lead : glyphe en liste et ligne Run du détail, « Arrêter le run » pendant le run, second lancement refusé. **Rechercher et créer** (modale « Nouveau lead ») : entreprise vide ou guillemet double refusé sous son champ sans run, sinon run `add_lead`, modale fermée, fil ouvert. **Revue du jour** (écran des actions) et **Préparer avec l'agent** (écran des revues, vendredi proposé par « Clôturer la semaine ») : un run chacun, arrêtés à leur proposition. **Lancer un sourcing** (vue Sourcing) : les candidats déposés apparaissent à la fin du run. Sur deux candidats semés en SQL à trier dont un sans contact : **garder** les deux (« Garder la sélection (2) », sans case ni contact, badge de run jusqu'à la fin de l'ajout), en **écarter** un autre (« Écarter » : quitte la vue), relancer l'ajout d'un candidat gardé dont le run a échoué. **Formulaire dépassé** : ouvrir le formulaire de l'entreprise de test dans un second onglet (celui du fil se recharge seul en fin de run), faire écrire son entité légale par un run, enregistrer sans recharger : refus « La fiche a changé depuis son ouverture : rechargez la page », entité légale de l'agent conservée. **Jobs de mission**, contre le faux agent-os, sur une mission fictive (Acme via Globex, en cours, chantier et phases semés en SQL sous le préfixe du passage) : en-tête de la page Mission et de l'onglet CRA, « Revue du matin », « Clôture du soir » et le menu « CRA de la semaine » à droite de la phase et du badge « via ». « Revue du matin » : glyphe « En cours », fil ouvert, `opportunity_id` de la mission reçu par le faux agent-os, puis sa proposition. « Clôture du soir » refusée (« Un run « Revue du matin » est déjà en cours pour cette mission ») tant que la revue tourne. Menu du CRA : « Cette semaine » en tête, les semaines passées à écrire en « Semaine n » avec leurs dates ; une semaine choisie lance un run dont le faux agent-os reçoit `mission_cra` et le jour de cette semaine ; sans semaine à écrire le bouton est désactivé (« Aucune semaine à écrire »). Mission terminée en direct : ni revue ni clôture, le menu seul, sans séparateur orphelin. Mission supprimée dans un second onglet puis job lancé : refus « Cette mission n'existe plus ». Relire la mission, ses chantiers et son CRA. Fin, même après un échec : supprimer la mission fictive et ses `CrmJobRun`, arrêter le faux agent-os. **Boutons carrés au téléphone** : à 390 px, les trois boutons de l'en-tête mesurent 32 × 32 (styles calculés, libellé masqué, glyphe centré) et le groupe passe en entier à la ligne suivante quand la ligne ne le tient pas, sans troncature ni débordement horizontal ; à 1280 px, libellés visibles. Relire les fiches. Fin, même après un échec : supprimer les entreprises, le lead et les candidats de test (SQL pour les candidats), arrêter l'agent-os local | aucun |
| `app/admin/(protected)/historique/`, `components/features/admin/engagements/`, `components/features/admin/display/`, `server/crm/engagement-journals.ts`, `server/queries/engagements.ts`, `lib/crm/engagements.ts` | Admin, sur des opportunités acceptées fictives (un CDI via une ESN, une alternance, un stage) et une refusée : « Historique » du menu Suivi mission liste les trois expériences de la plus récente à la plus ancienne, « via » l'ESN, contrat, période, journal « — » tant qu'il est à écrire, l'opportunité refusée absente. Corbeille du journal désactivée sans journal. Le clic d'une ligne, ou son crayon, ouvre la page de l'expérience, qui s'écrit en direct : h1 au nom de l'entreprise, faits dont la localité, éditeur au gabarit du bilan, carte Sortie, notes, fiches rattachées, ni phases ni chantiers. Rôle de sortie et bilan saisis, puis première note ajoutée avant d'enregistrer : la note crée le journal sans effacer la saisie, l'enregistrement qui suit n'est pas refusé et revient à la liste (« Rempli », « → <rôle de sortie> »). Mission freelance (jouée en direct, hors scénario) : mois de fin grisé, lu dans ses phases. Notes : modifiée puis supprimée par sa ligne (boutons au survol). Mission freelance terminée rouverte par une phase en cours (jouée en direct, hors scénario) : sa période et son « en cours » suivent ses phases. Fiches rattachées d'une mission freelance : « Suivi de mission » puis « CRA » (compte, montant facturé), qui ouvre l'écran CRA de la mission, client sorti du menu compris. Ligne « Journal » de la vue détail de l'opportunité acceptée vers la fiche. Supprimer l'opportunité, ou changer son statut hors de « Acceptée » par son formulaire : refusé « Supprimez d'abord le journal de cette expérience. », rien n'est écrit (statut inchangé en base). Supprimer le journal depuis la liste, après confirmation (« Le bilan et les notes sont supprimés. L'opportunité reste au CRM. ») : notes parties, page revenue au gabarit, liste à « — ». `/admin/historique/note/<id>` mène à la fiche de sa note, id inconnu : 404 | `historique-experiences` |
| `server/mcp/crm/entities/engagement-journal.ts`, `engagement-note.ts`, `server/mcp/crm/delete-refusals.ts`, `components/features/admin/detail/page-record.tsx` (`PageRecordPublisher`), `components/features/admin/agents/ThreadContentItem.tsx` | Clé du domaine CRM, opportunités acceptées fictives sous le préfixe du passage. `crm_create` d'un journal puis `crm_update` avec `detailsSection` (la section Ressenti se remplit, l'état passe à rempli), note par `crm_create`. `crm_delete` d'un journal rempli refusé et le journal reste, d'un journal vide supprimé, l'opportunité reste. `crm_update` du statut d'une opportunité qui porte un journal : refusé en anglais (« must stay ACCEPTEE »), statut inchangé en base. Contexte de l'assistant : fenêtre ouverte sur `/admin/historique/<id>`, la requête d'envoi (`POST`, captée sans agent-os) nomme la fiche `engagement-journal`. Fil d'un run contre le faux agent-os (§ Faux agent-os) : ligne « Fiche écrite » d'une note vers `/admin/historique/note/<id>` | `historique-experiences` (outils du CRM), le contexte de l'assistant et le fil se jouent en direct |
| `app/admin/(protected)/missions/fiche/`, `lib/missions/record-links.ts`, `findMissionRecordLocation`, `lib/agent-jobs/tool-labels.ts`, `components/features/admin/agents/ThreadContentItem.tsx`, `tool-icons.ts` | Admin, sur une mission fictive sous le préfixe du passage (chantier, tâche, CRA semés en SQL) : `/admin/missions/fiche/workstream-task/<id>` mène à la page Mission avec le détail de son chantier, `…/activity-report/<id>` à l'onglet CRA avec le détail du CRA, `…/phase/<id>` à la page Mission sans détail ; id inconnu, id hors uuid ou entité inconnue : 404 sans erreur serveur. Fil d'un run contre le faux agent-os (§ Faux agent-os) : étapes `missions_*` libellées « … le suivi de mission » avec le glyphe valise, ligne « Fiche écrite » vers la fiche de mission, entité `deleted` en « Fiche supprimée » sans lien | aucun |
| `app/admin/(protected)/api/runs/active/`, `lib/agent-jobs/active-runs.ts`, `lib/schemas/active-runs.ts`, `server/queries/active-runs.ts`, `components/features/admin/agents/ActiveRuns*.tsx`, `RunGlyph.tsx` | Runs en cours, contre le faux agent-os (§ Faux agent-os). `GET /admin/api/runs/active` : sans session 307, cookie forgé 401 sans aucun run, sous session 200 et la liste. Admin : pastille de la barre du haut sans compteur au repos ; lancer « Enrichir » sur une entreprise de test : compteur à 1 sans recharger, glyphe à côté du nom dans la liste ; ouvrir le panneau, cliquer la ligne : panneau fermé, fil ouvert, adresse inchangée. Faire échouer le run chez le faux agent-os : l'échec passe dans le panneau avec « Relancer », qui lance un run du même job sur la même fiche. Même chose pour une « Clôture du soir » de la mission fictive en échec : « Relancer » lance une clôture sur la même mission. Un « CRA de la semaine » en échec n'entre pas dans le panneau (sa semaine se relance depuis le menu de l'en-tête de mission). Run d'une carte de Dev en attente : en tête de liste (« Implémentation », « C-<n> · <projet> »), son clic ouvre le fil sans changer d'écran ; échoué, « Relancer » garde le même run, dont le fil resté ouvert repart. Une douzaine de runs : la liste défile dans le panneau. Faux arrêté : le panneau garde son dernier état, aucune erreur de console sans run suivi. Après la déconnexion, la route n'est plus lue | aucun |
| `server/actions/assistant.ts`, `server/assistant/`, `components/features/admin/assistant/`, `components/features/admin/agents/AgentPanelProvider.tsx`, `app/admin/(protected)/api/attachments/`, `lib/assistant/attachments.ts`, écran `conversations` | Assistant, sur de vrais runs (Effets et limites). Admin, liste des leads filtrée sur un lead de test fictif sous le préfixe du passage (`Jane Doe`, entreprise `Acme`) : ouvrir le détail du lead de test en cliquant sa ligne, le fermer, puis bouton Assistant de l'en-tête : fenêtre ouverte sur « Page : Leads ». Envoyer une demande qui ne vise que ce lead (lui ajouter une note) : le contexte reçu par le run nomme `fiche lead <id>` (le log `assistant:message_sent` ne porte aucun texte), texte au fil de l'eau, puis la proposition : l'accepter : toast « Proposition acceptée », proposition marquée « Acceptée », fiche relue. Toute autre proposition : « Refuser », noter l'écart dans le rapport. Second message, l'arrêter : « Tour arrêté ». Pièces jointes, fichiers générés dans un dossier temporaire sous des noms fictifs (`fiche-acme.pdf`) : `POST /admin/api/attachments` sans session puis avec le cookie forgé répond 401 sans appel amont, jamais 307 (seule route admin hors du matcher du proxy, elle se garde seule). Joindre le PDF : chargement terminé, envoyer sans texte : le tour garde le nom de la pièce, sans bulle vide. Un `.docx` puis un fichier de plus de 32 Mio sont refusés à l'ajout (« Format non pris en charge », « Fichier de plus de 32 Mio »), sans requête d'envoi. Conversations : la conversation en tête de liste, la reprendre (« Reprise · commencée depuis Leads », fil rechargé), la supprimer avec confirmation : « Conversation supprimée ». Log : les `assistant:*` sans aucun texte de message. Fin, même après un échec : conversation, lead et entreprise de test supprimés, agent-os local arrêté | aucun |
| Fin de la feature agents internes, montée d'agent-os ou du toolkit | Campagne des agents internes : les scénarios cités par le spec `agents-internes/08`, mêmes effets que les deux flux précédents. Pile locale (Effets et limites) : api par `just dev` du dépôt agent-os, workers contenu et assistant en conteneurs de l'image `agent-os:local` lancés par un justfile temporaire qui charge la configuration d'agent-os, `APP_MCP_URL` vers `http://host.docker.internal:3000/api/mcp` et une clé du seul domaine CRM créée par l'écran. Cas forcés : `QUOTA_GUARD_THRESHOLDS` posée au lancement de `just dev`, worker contenu arrêté par `docker stop` (le run perdu ne se marque qu'à son redémarrage), api arrêtée. Commandes du poste : `claude -p "/<commande>"` depuis le dossier du toolkit, une config MCP qui ne déclare qu'un serveur `crm-local` vers l'app locale, le `crm` de production refusé par `--settings` (`deniedMcpServers`), outils pré-autorisés par `--allowedTools`, propositions et questions reprises par `--resume <session>` | aucun |
| `app/admin/(protected)/dev/projets/`, `components/features/admin/dev/`, `server/dev/`, `server/actions/dev-projects.ts`, `server/queries/dev-projects.ts`, `server/queries/dev-cards.ts`, `lib/dev/`, `server/mcp/dev/` | Admin : créer un projet de développement sans dépôt, le relire sur sa page, le passer en Actif (entrée du sous-menu « Projets » du groupe Dev), remplir « Ressenti » par `dev_update` avec une clé du seul domaine `dev`, `dev_delete` refusé, supprimer par la liste, projets publics intacts. Champ Dépôt, contre le faux agent-os (§ Faux agent-os), joué en direct : dépôts proposés (« archivé » marqué), dépôt choisi enregistré, pris par un autre onglet puis soumis : « Ce dépôt a déjà un projet », saisie gardée ; panne ou lenteur de `GET /repos` : dépôt en lecture seule, le reste s'enregistre. Cartes, par les seuls outils `dev_*` : `dev_create` sur un projet de test, `dev_search` par « C-<numéro> », `dev_update` en `PRET`, `dev_query` avec `open` dans l'ordre des priorités, puis suppression du projet refusée à l'écran (« Ce projet a des cartes : archivez-le. ») ; les cartes partent par `dev_delete` avant lui | `projets-dev` (hors choix du dépôt et cartes) |
| `app/admin/(protected)/dev/kanban/`, `components/features/admin/dev/cards/`, `components/features/admin/board/`, `components/features/admin/table/PeriodSelect.tsx`, `server/actions/dev-cards.ts`, `server/dev/dev-cards.ts`, `server/queries/dev-cards.ts`, `lib/dev/dev-cards.ts` | Admin, sur un projet de développement semé en SQL : créer une carte depuis le board (« Kanban » du groupe Dev), la glisser de Backlog à Prêt, colonne conservée au rechargement, sa référence de sub-project refusée à une seconde carte. Une carte faite de 31 jours est absente du board, visible sur « Toute la période » et au journal ; supprimer par le journal. Sélecteur de période touché : le mesurer à 390 et 1280 px sur le board, le pipeline des actions et la vue Revue des revues hebdo | `kanban-dev` |
| `server/dev/card-runs.ts`, `server/dev/dev-runs.ts`, `server/actions/dev-card-runs.ts`, `lib/dev/card-runs.ts`, `lib/dev/run-refusals.ts`, `components/features/admin/dev/cards/use-dev-card-run.tsx`, `AbandonRunDialog.tsx` | Admin, contre le faux agent-os (§ Faux agent-os), sur un projet de développement avec dépôt et deux cartes d'une même feature semés en SQL : « Lancer » depuis la fiche d'une carte « Prêt » (corps reçu par le faux : `implementation`, feature, numéro, `card_id`), carte « En cours » avec son badge au board et son glyphe au journal. Sur l'autre carte, « Lancer » est refusé (« Un run travaille déjà sur cette feature ») et rien ne bouge. Run terminé puis board rouvert : « En revue », sans badge. Run en échec : raison dans la fiche, « Relancer », puis « Arrêter le run » et « Abandonner », chacun annulé (retour à la fiche) puis confirmé : la carte revient à « Prêt ». « Clôturer la feature » : proposé sur une carte « En revue » quand toute la feature est « En revue » ou « Fait », absent sinon et sur une carte « Fait ». Carte d'issue Sentry : run `correction`. Carte déplacée à la main pendant un run : elle ne bouge plus à la lecture suivante. Projet sans dépôt : aucun bouton, « Ce projet n'a pas de dépôt. » Carte engagée : suppression et changement de sub-project refusés. Faux arrêté : les deux écrans s'ouvrent sur le dernier état connu, une action finit en toast d'erreur. Un run réel ne se joue qu'après une montée d'agent-os, sur un dépôt de test (Effets et limites). Fin : cartes puis projet supprimés en SQL, leurs runs partent avec les cartes | aucun |
| `app/api/webhooks/github/`, `server/github/`, `server/dev/pull-requests.ts`, `lib/dev/pull-requests.ts` | Événements fictifs signés (§ Webhook GitHub), sur un projet et des cartes semés en SQL. Ouverture depuis `feat/<feature>` : la carte « En cours » passe « En revue » au board, celle en Backlog ne change pas, aucun numéro de pull request sur le board. Lien « #148 » des cartes commencées dans la colonne « PR » du journal, « PR #148 » dans les liens de la fiche, avec « · fermée » après une fermeture sans merge, et dans le fil d'un run ouvert depuis la carte. Merge : cartes « Fait » ; ouverture renvoyée après le merge : rien ne bouge. Signature fausse : 401, dépôt sans projet et fork : 204, rien d'écrit. Projet et « Spec et plan » d'une carte dont la pull request est ouverte : refus au bas du formulaire | `pull-request-dev` |
| `components/features/admin/agents/DevRunThread.tsx`, `Run*.tsx`, `use-thread-activity.ts`, `use-smoothed-text.ts`, `lib/dev/run-*.ts`, `lib/agent-jobs/thread*.ts`, `app/admin/(protected)/api/runs/[id]/attachments/` | Fil d'un run de dev, contre le faux agent-os (§ Faux agent-os), sur une carte lancée depuis sa fiche : le badge « En cours » de la ligne « Run » ouvre la fenêtre (origine, spec). Événements `todo` : la card « Avancement » passe de « 2 sur 5 » à « 3 sur 5 », l'anneau de la carte et la fiche suivent en 15 s au plus sans recharger. Sous-agent parti puis fini avec sa durée. Blocs de texte espacés de 0,5 s : le message se tape, sans indicateur ; une seconde après le dernier, « Le run travaille… », effacé au texte suivant ; onglet rouvert en cours de message : texte déjà écrit d'un coup. Image puis question : vignette avant la question, ouverte en grand (200, `nosniff`), 401 ou redirection sans session, « Image indisponible » pour une image inconnue. Répondre par une option puis par la saisie : « Réponse envoyée », le run reprend. Question tranchée ailleurs : toast d'erreur, fil rechargé. Échec : tâche en cours en rouge, raison et renvoi à la carte ; « Relancer » avec le fil ouvert : il repart. Même texte en direct et même indicateur sur un fil de job et dans l'assistant. À 1280 et 390 px, clair et sombre | aucun |
| `app/sitemap.ts`, `app/robots.ts`, `app/llms.txt/`, `lib/seo.ts` | `sitemap.xml`, `robots.txt` et `llms.txt` ne listent que les pages et projets publiés | `referencement`, `publication` |
| `env.ts`, `instrumentation.ts`, `instrumentation-client.ts`, racine : `next.config.ts`, `sentry.*.config.ts` | démarrage sans erreur dans le log, en-têtes de `/fr/contact`, une page de chaque domaine | aucun |
| Racine : `package.json`, `pnpm-lock.yaml`, `Dockerfile`, `compose.yaml` | image de production : build, migrations listées, routes publiques en 200 | tous |
| Racine : `prisma/` | `just db`, relancer le serveur, rejouer l'écran qui lit la table touchée. Migration de données : la jouer d'abord sur une base temporaire, jamais par `just db-restore` qui vise `portfolio_dev`. Créer `portfolio_replay`, y appliquer par `psql` sur stdin le `migration.sql` de chaque migration antérieure, restaurer un dump par `pg_restore --data-only --disable-triggers --no-owner`, compter, appliquer les nouvelles migrations une à une, recompter, puis `drop database` |

## Pièges

Environnement et serveur :

- `just dev` échoue sur « port 3000 tenu par un autre process » : vérifier son propriétaire (`netstat -ano`, `tasklist //FI "PID eq <pid>"`), ou lancer `PORT=3001 just dev`, qu'arrête `PORT=3001 just stop`. Les scénarios lisent aussi `PORT` : poser avec lui `NEXT_PUBLIC_SITE_URL` et `BETTER_AUTH_URL` (§ Lancer, Isolation)
- Sur un autre port que 3000, la déconnexion par `curl` répond 403 `INVALID_ORIGIN` : supprimer en SQL la ligne `auth.session` créée par `dev-login`
- Toutes les pages répondent 500 avec `SyntaxError: Unexpected non-whitespace character after JSON` : `just build` a tourné pendant `just dev` et corrompu le cache `.next`. Relancer `just dev`
- Une écriture sur une colonne neuve renvoie `unknown_error` sans rien écrire : le serveur, lancé avant la migration, garde l'ancien client Prisma. Le relancer
- `just build` échoue en `TS2307` après la suppression d'une route temporaire pendant que le serveur tournait : supprimer `.next/dev/types/validator.ts` et `.next/dev/types/routes.d.ts`, qui se régénèrent
- Tous les assets répondent 404 : le bucket R2 de dev est vide ou désynchronisé, ce n'est pas un défaut de code
- Un argument qui commence par `/` arrive transformé en chemin Windows sous Git Bash : préfixer la commande par `MSYS_NO_PATHCONV=1`. Un chemin passé à `just dev-login` s'écrit en `C:/…`
- Le shell développe `$$` dans un SQL passé en argument : l'envoyer sur stdin
- Un script `.mjs` ad hoc qui lit la base (`_common.mjs`) échoue en `client password must be a string` hors de `just` : le lancer par `just --command node <script>`, qui charge l'environnement du Justfile
- Le port 8010 de `.env.example` (`AGENT_OS_URL`) peut être tenu par une autre application : `GET /health` doit répondre comme agent-os avant le flux
- `claude -p` lancé sous `MSYS_NO_PATHCONV=1` : les hooks du poste ne se résolvent plus et bloquent ses outils. Le lancer sans cette variable

Lire ce que l'app renvoie :

- Une fiche inexistante répond 200 en dev, le streaming a déjà envoyé les en-têtes : prouver « introuvable » par le texte rendu dans le navigateur
- « Accès non autorisé » et « This page could not be found » figurent dans le HTML de toute page admin, valide et connectée comprise : Next sérialise ces écrans dans le payload. Prouver une page par son contenu propre, jamais par la présence ou l'absence de ces textes
- Un événement du log reste introuvable : Pino est en pretty et colorisé en dev, des codes ANSI séparent `event` de sa valeur. Chercher `event.*"<nom>"`
- Un nom d'événement apparaît sur une ligne `prisma:error` : Prisma logue l'extrait du code appelant sur une violation de contrainte que l'action intercepte pourtant. Compter les lignes `event:`
- Le log porte « Could not validate `instant` … 401 » sous cookie forgé : attendu. « encountered uncached data … outside of `<Suspense>` » sur une page admin est un vrai défaut
- `?error=state_mismatch` après une connexion Google : callback rejoué, repartir d'une fenêtre neuve
- Après une déconnexion par `curl` sans `-c`, le jar renvoie le cookie supprimé et `/admin` répond 200 au lieu de 307
- Les URLs d'image sont encodées dans le HTML (`/_next/image?url=%2Fapi%2Fassets%2F…`) : chercher aussi cette forme
- La première requête après une invalidation par un outil MCP sert encore l'ancienne valeur, la suivante la nouvelle. Une action admin est lisible dès la requête suivante
- « Garder la sélection » ou « Écarter » répond « Demande invalide » sur des candidats semés en SQL : leur id se valide en uuid, les semer par `gen_random_uuid()`
- Un `total` ne prouve rien sur la base de dev, déjà peuplée : contrôler la présence de l'id semé dans les lignes rendues

Piloter le navigateur :

- `browser_navigate` refuse une URL `file:` : lire le jar par le `page.goto` de `browser_run_code_unsafe`. Une capture n'est acceptée que sous le dossier de sortie du MCP
- « Browser is already in use » au premier appel : un Chrome d'une session précédente tient le profil du MCP. Fermer cette session, ou piloter depuis un script `.mjs` d'un dossier temporaire, sur un profil temporaire : `createRequire("<cache npx>/_npx/<hash>/node_modules/@playwright/mcp/package.json")("playwright-core")` puis `chromium.launch({ channel: "chrome", headless: true })`. Si la révision du navigateur manque, passer `executablePath` vers le `chrome-headless-shell` déjà installé
- Les pages déjà visitées restent cachées dans le DOM : cibler `form:visible`, `table:visible tbody tr`, `article:visible`, `[role="dialog"][data-state="open"]` en dernier. Repartir d'un `goto` donne un DOM propre
- Une erreur d'hydratation `data-aria-hidden` sort quand un clic part dès que la table existe ou que le menu mobile du site s'ouvre : attendre 1,5 s après le chargement
- Une modale semble rester ouverte : lire `data-state="closed"`, l'animation de sortie la garde visible près d'une seconde. Échap ferme d'abord la couche la plus haute, une infobulle comprise
- Un popover se referme entre deux appels du MCP : l'ouvrir et y cliquer dans le même appel
- Un glisser ne fait rien : les listes admin suivent le drag natif HTML5 (`locator.dragTo`), le calendrier et le kanban les événements pointeur (`mouse.down`, un petit `move`, un `move` en `steps`, `up`)
- Un clic sur un lien vers un formulaire lourd reste pendu : suivre son `href` par `goto` avec `waitUntil: "commit"`, puis attendre un élément de la page
- Un écart d'hydratation lié au fuseau ne se voit pas en heure de Paris : ouvrir un contexte en `timezoneId: "UTC"`, le fuseau du serveur de production
- L'éditeur de texte riche se lit par son champ caché et se pilote au clavier. Sur un contenu existant, vider par `Control+A` puis `Delete`. Après l'enregistrement, recharger par un `goto` neuf
- Sur la page de contact, le widget Calendly vit dans son onglet et empêche `networkidle` une fois monté : attendre `load`. Seules les erreurs de console de `localhost:3000` comptent, les domaines tiers en émettent toujours
- Un avertissement `[c15t] Local mode…` sort en console sur chaque page : attendu

## Rapport

```
## Vérification : <ce qui a changé, en une ligne>

**Verdict :** PASS | FAIL | BLOCKED | SKIP

**Attendu :** <ce que le changement doit faire d'après le diff et ce qui est annoncé, leur écart s'il y en a un>

**Méthode :** <mode, ce qui a été lancé>

### Étapes

1. ✅/❌/⚠️/🔍 <action sur l'app lancée> → <ce qu'elle a rendu>
   <evidence : capture, réponse HTTP, ligne de log, état en base>

**Capture :** <l'image ou l'extrait qui montre le changement>

### Constats

<ce qui a fait hésiter pendant le pilotage>
```

- Une étape est une action sur l'app lancée : build, installation, tests et typecheck n'en sont pas
- 🔍 marque une sonde hors du chemin nominal. Au moins une : un rapport sans sonde ne rejoue que le cas nominal, encore PASS mais à moitié fait
- Constats : frictions, surprises, casse sans rapport avec le changement, notes d'environnement, une ligne par sonde même quand elle tient. ⚠️ en tête pour ce qui mérite d'interrompre le lecteur. Rien de ce qui se lit déjà sur la PR

- **PASS** : l'app a tourné et le changement fait ce qu'il doit à sa surface. Tests verts, build propre ou code qui semble juste ne suffisent pas
- **FAIL** : il ne le fait pas, il casse autre chose, ou l'annonce et le diff divergent sur le fond. Dans le doute, FAIL avec la capture brute
- **BLOCKED** : impossible d'atteindre un état où le changement s'observe (build cassé, base absente, session admin impossible). Dire où ça s'arrête, sans jugement sur le changement
- **SKIP** : aucune surface exécutable, en une ligne
- Pas de succès partiel : 3 sur 4 est un FAIL tant que le quatrième n'est pas passé ou expliqué
- L'evidence voyage dans le rapport : réponses et lignes de log en ligne, chemin d'une capture seulement si le lecteur partage le disque

## Tenir la recette

- Modifier ce fichier seulement s'il a induit en erreur : commande fausse, étape manquante
- Un parcours métier livré prend une ligne dans `Flux par zone`
- Ni liste d'assertions, ni récit daté, ni scénario qui redit un test
