---
feature: "Feature 7 : Finances"
subproject: "fichiers-prives-chiffres"
goal: "Chiffrer chaque fichier privé de l'app avant son dépôt sur Cloudflare R2, le déchiffrer à la lecture et ramener la session de l'admin à 24 heures."
status: "implemented"
complexity: "M"
tdd_scope: "full"
execution: "subagent-driven"
model: "opus"
effort: "xhigh"
depends_on: []
date: "2026-12-24"
---

# Fichiers privés chiffrés

## Scope

Couvre le chiffrement et le déchiffrement de tout fichier du bucket admin que seule la route gardée sert (pièces contractuelles, relevés de CRA, factures, justificatifs de déclaration, factures d'achat et tout dossier ajouté ensuite sous `freelance/`), la reprise des fichiers déjà déposés en dev puis en production, la clé et ce qu'entraîne sa perte, la session admin de 24 heures. Exclut les logos d'entreprise (servis au site public), les textes et montants en base, la copie de secours des fichiers (Feature 13, Google Drive), les fichiers des finances (leurs specs).

### État livré

À la fin de ce sub-project, on peut : ouvrir une facture dans l'admin comme avant, télécharger le même objet depuis Cloudflare et n'y trouver que des octets illisibles.

## Dependencies

Aucune : ce sub-project est autoporté.

## Files touched

- **À créer** : `src/server/assets/private-files.ts` (format, chiffrement, déchiffrement, `PrivateFileError`)
- **À créer** : `src/server/assets/encrypt-existing-files.ts` (reprise des fichiers en clair au démarrage, provisoire)
- **À créer** : `src/testing/r2.ts` (faux bucket en mémoire)
- **À créer** : `src/server/assets/private-files.test.ts`, `src/server/assets/buckets.test.ts`, `src/server/assets/encrypt-existing-files.test.ts`, `src/app/admin/(protected)/api/assets/[...path]/route.test.ts`
- **À modifier** : `src/server/assets/buckets.ts` (`putAsset` chiffre une clé privée, `readAssetBytes` remplace `getAssetObject`)
- **À modifier** : `src/server/assets/serve-asset.ts` (déchiffre une clé privée avant de répondre)
- **À modifier** : `src/server/missions/activity-report-pdf.tsx` (`readObject` remplacé par `readAssetBytes`)
- **À modifier** : `src/instrumentation.ts` (lance la reprise)
- **À modifier** : `src/lib/auth.ts` (durée de session)
- **À créer** : `prisma/migrations/<horodatage>_close_admin_sessions/migration.sql` (ferme les sessions ouvertes pour 7 jours)
- **À modifier** : `src/env.ts`, `.env.example`, `compose.yaml`, `vitest.env-loader.ts` (`PRIVATE_FILES_KEY`)
- **À modifier** : `src/server/missions/storage.test.ts`, `src/app/admin/(protected)/api/activity-reports/[id]/pdf/route.integration.test.ts` (objets chiffrés)
- **À créer** : `docs/adrs/029-chiffrement-fichiers-prives.md`
- **À modifier** : `docs/ARCHITECTURE.md`, `docs/PRODUCTION.md`, `.claude/rules/nextjs/assets.md`, `.claude/rules/nextjs/auth.md`, `.claude/skills/verify/SKILL.md`, `docs/registre-traitements.md` (hors dépôt)

## Architecture approach

- **Le chiffrement tient à la clé d'objet, pas à l'appelant** (`.claude/rules/nextjs/assets.md`, ADR-029) : l'écriture et la lecture chiffrent et déchiffrent dès que `isGuardedAssetKey(key)` est vrai. Les dépôts de l'admin (`withCheckedStoredFile`), ceux des agents (`missions_upload`, `comptabilite_upload`) et ceux des specs suivantes n'ont rien de plus à appeler. La rule du projet impose `putAsset` pour écrire et `readAssetBytes` pour lire côté serveur, jamais une commande S3 directe.
- **Les routes gardent chacune leur bucket** : `serveAsset` lit par le client que sa route lui passe, puis déchiffre ce qu'il a lu si la clé est privée. Il n'appelle jamais `readAssetBytes`, qui choisit le bucket d'après la clé : la route publique servirait sinon les fichiers privés sans session. Le test existant « serves no other freelance/ key from the admin bucket » en est la garde.
- **Format d'un fichier chiffré** : marque `TGPF` (4 octets ASCII), version `0x01` (1 octet), nonce (12 octets), contenu chiffré en AES-256-GCM par `node:crypto`, tag (16 octets), soit 33 octets de plus que l'original. Nonce aléatoire, neuf à chaque chiffrement. Données authentifiées : la marque, la version, puis la clé d'objet en UTF-8, si bien qu'un fichier recopié sous une autre clé ne s'ouvre pas. `authTagLength: 16` au déchiffrement, sans quoi un tag raccourci serait accepté.
- **Rien ne sort avant la vérification** : GCM n'authentifie qu'à la fin, un flux relâcherait des octets non vérifiés. Un fichier privé se lit en entier en mémoire (32 Mio au plus, `src/lib/file-limits.ts`), se vérifie, puis part. Les assets en clair gardent leur flux.
- **Lecture stricte** : un objet privé sans marque (`not_encrypted`) ou qui ne se vérifie pas (`unreadable` : altéré, tronqué, déplacé ou chiffré par une autre clé) lève `PrivateFileError`, dont le message porte la raison et la clé d'objet, jamais la clé de chiffrement. `serveAsset` le journalise par son `asset:serve_failed` existant et relance : réponse 500, issue Sentry, aucun octet servi.
- **Objet dans R2** : `Content-Type` `application/octet-stream`. La route sert le type du catalogue d'après l'extension et la longueur du fichier déchiffré, sans `ETag` (celui de R2 décrit l'objet chiffré).
- **Clé** : `PRIVATE_FILES_KEY`, 32 octets en base64 (`openssl rand -base64 32`), validée au format exact dans `src/env.ts` (`.claude/rules/nextjs/configuration.md`), une valeur par environnement. Absente ou mal formée, chaque requête répond 500, site public compris, comme pour toute variable requise (`docs/PRODUCTION.md` § Règles) : son format se contrôle avant le tag. Les tests posent la leur dans `vitest.env-loader.ts`, qui prime sur celle du poste.
- **Reprise au démarrage, provisoire** (`.claude/rules/sentry/instrumentation.md`, `.claude/rules/pino/usage.md`) : `register()` lance `encryptExistingFiles()` en Node seulement, sans l'attendre. Elle liste `freelance/`, écarte les logos et les objets qui portent déjà la marque (lue par un `Range` de 5 octets), puis traite les autres un par un : lire, chiffrer, déchiffrer en mémoire et comparer à l'original, écrire. L'écriture porte `IfMatch` sur l'`ETag` lu et `ContentMD5` : R2 refuse des octets abîmés en route et remplace l'objet d'un bloc, si bien qu'il est toujours soit l'original soit le fichier chiffré déjà vérifié. Un échec se journalise (`private_files:encryption_failed`, avec la clé d'objet) et n'arrête ni les fichiers suivants ni l'app. Le résumé `private_files:encrypted` (`encrypted`, `failed`) sort dès qu'un fichier était en clair. Le module porte un `TODO` : il se retire au sub-project `08-reprise-gel-notion-finances`, une fois la production reprise. Il se branche dans `register()` en dernier : le premier `just dev` qui le contient réécrit le bucket de dev, commun à tous les worktrees et rempli de fichiers fictifs.
- **Session** : `expiresIn` de 24 heures et `disableSessionRefresh: true` dans `src/lib/auth.ts` (`.claude/rules/nextjs/auth.md`, ADR-002). La durée court depuis la connexion : la prolongation de Better Auth n'atteint le cookie que depuis une Server Action ou un Route Handler, jamais depuis le rendu d'une page, si bien que la durée réelle serait imprévisible. Une session garde l'échéance fixée à sa création : une migration vide `auth.session`, sinon celles déjà ouvertes vaudraient encore 7 jours. Les clés d'API des agents ne changent pas.
- **Mise en production, une seule fois** :
  - avant le tag : clé créée et conservée par le propriétaire, puis posée dans l'Environment du Compose (44 caractères, `=` final, sans espace) ; chaque fichier privé de l'écran Assets a son original chez le propriétaire, ceux qui manquent étant téléchargés depuis l'admin ;
  - après le déploiement : `private_files:encrypted` avec `failed` à 0 dans les logs ; une facture, une facture d'achat, un contrat et le PDF d'un CRA ouverts ; un objet téléchargé depuis Cloudflare illisible.

## Acceptance criteria

### Scénario 1 : une facture s'ouvre comme avant
**GIVEN** une facture dont le PDF a été déposé par l'admin
**WHEN** l'admin ouvre son fichier
**THEN** la route gardée répond 200 avec le PDF d'origine à l'octet près, `Content-Type: application/pdf` et la longueur du PDF
**AND** la réponse ne porte pas d'`ETag`

### Scénario 2 : le même fichier est illisible chez Cloudflare
**GIVEN** cette facture
**WHEN** l'objet est lu directement dans le bucket
**THEN** il commence par la marque `TGPF`, compte 33 octets de plus que le PDF et ne contient pas `%PDF`

### Scénario 3 : un dépôt d'agent est chiffré sans rien changer à l'outil
**GIVEN** une pièce contractuelle déposée par `missions_upload`
**WHEN** l'objet est lu dans le bucket
**THEN** il porte la marque
**AND** la page de la mission ouvre la pièce

### Scénario 4 : le PDF d'un CRA garde ses relevés
**GIVEN** un CRA avec une capture et un PDF joints, tous deux chiffrés
**WHEN** l'admin exporte le PDF
**THEN** les deux relevés y figurent comme avant

### Scénario 5 : un logo d'entreprise reste public
**GIVEN** une entreprise dont un projet est publié
**WHEN** un visiteur ouvre la page du projet
**THEN** le logo s'affiche, son objet n'étant pas chiffré

### Scénario 6 : un fichier altéré n'est jamais servi
**GIVEN** un objet privé dont un octet a changé, ou chiffré par une autre clé, ou en clair
**WHEN** l'admin l'ouvre
**THEN** la route répond 500 sans aucun octet du fichier
**AND** le log porte `asset:serve_failed` avec la raison

### Scénario 7 : les fichiers déjà déposés sont repris au démarrage
**GIVEN** trois fichiers privés en clair, un déjà chiffré et un logo dans le bucket
**WHEN** l'app démarre
**THEN** les trois sont chiffrés et s'ouvrent dans l'admin, le quatrième et le logo n'ont pas été réécrits
**AND** le log porte `private_files:encrypted` avec `encrypted: 3` et `failed: 0`

### Scénario 8 : un nouveau démarrage ne réécrit rien
**GIVEN** un bucket déjà repris
**WHEN** l'app redémarre
**THEN** aucun objet n'est écrit

### Scénario 9 : la session tombe 24 heures après la connexion
**GIVEN** un admin connecté qui utilise l'app sans interruption
**WHEN** 24 heures se sont écoulées depuis sa connexion
**THEN** la page suivante le renvoie à la connexion Google

### Scénario 10 : la route publique ne sert aucun fichier privé
**GIVEN** une pièce contractuelle chiffrée et un visiteur sans session
**WHEN** il demande `/api/assets/` suivi de la clé de la pièce
**THEN** la route répond 404 sans lire le bucket admin

## Tests à écrire

### Unit
- `src/server/assets/private-files.test.ts` :
  - rend les octets d'origine après un aller-retour
  - ne laisse rien lire de l'original et ajoute 33 octets
  - produit deux résultats différents pour le même fichier
  - ouvre un fichier chiffré figé dans le test : le format des fichiers de production ne peut pas changer sans le casser
  - refuse en `unreadable` un octet changé, un fichier tronqué, une autre clé d'objet, une autre clé de chiffrement
  - refuse en `not_encrypted` un PDF en clair
- `src/server/assets/buckets.test.ts` :
  - chiffre une facture, une pièce de mission et un dossier de `freelance/` encore inconnu
  - écrit tels quels un logo d'entreprise et un asset du site
  - rend l'original d'un objet chiffré
- `src/server/assets/encrypt-existing-files.test.ts` :
  - reprend les fichiers en clair, laisse les logos et les fichiers déjà chiffrés
  - n'écrit rien au second passage
  - continue après l'échec d'un fichier et le compte dans `failed`
  - laisse l'original en place quand l'écriture est refusée
  - ne recrée pas un fichier supprimé pendant la reprise
  - n'échoue pas quand le bucket est injoignable
- `src/app/admin/(protected)/api/assets/[...path]/route.test.ts` :
  - sert le PDF déchiffré avec son type, sa longueur et sans `ETag`
  - sert un logo tel quel
  - ne sert aucun octet d'un fichier altéré

### Integration
- `src/app/admin/(protected)/api/activity-reports/[id]/pdf/route.integration.test.ts` (existant) :
  - le PDF d'un CRA reprend des relevés lus chiffrés

## Edge cases

- **Arrêt pendant la reprise** : chaque fichier est soit en clair soit chiffré, le démarrage suivant reprend ceux qui restent.
- **Fichier ouvert avant sa reprise** : erreur 500 pendant ces quelques secondes, puis il s'ouvre.
- **Fichier supprimé pendant sa reprise** : `IfMatch` refuse l'écriture, il est compté en échec sans être recréé.
- **Retour arrière** : la procédure de `docs/PRODUCTION.md` § Rollback annule les commits fautifs. Annuler celui-ci servirait les fichiers chiffrés tels quels et remettrait les nouveaux dépôts en clair : la section dit qu'il se corrige par un commit suivant, jamais par une annulation.
- **Branche de travail sans ce code** : le bucket de dev est commun à tous les worktrees, elle ne lit plus les fichiers privés de dev avant d'avoir intégré `develop`.
- **Clé perdue** : les fichiers privés sont perdus, sauf ceux dont le propriétaire garde l'original. La base et les assets du site ne sont pas touchés. Après la perte du serveur, la clé se repose à l'identique : une nouvelle clé n'ouvre pas les anciens fichiers.
- **Objet copié d'un environnement à l'autre** : il porte la marque mais la clé de l'autre environnement, la reprise l'ignore et il répond 500. Les reprises de données déposent les fichiers par l'app ou ses outils, ou copient l'original en clair, que le démarrage suivant chiffre.
- **Clé divulguée** : seule, elle n'ouvre rien, il faut aussi lire le bucket. Premier geste, régénérer le token R2 du bucket admin. Remplacer la clé demande de rechiffrer tous les fichiers, ce que ce sub-project n'outille pas.
- **Taille affichée dans l'écran Assets** : celle de R2, 33 octets au-dessus de l'original, sans effet visible.

## Architectural decisions

Le chiffrement par l'app plutôt que par R2 est porté par l'ADR-029.

### Décision : reprise des fichiers déjà déposés

**Options envisagées :**
- **A. Au démarrage de l'app, en tâche de fond** : aucune commande à lancer, la clé reste dans le container ; du code provisoire à retirer ensuite.
- **B. Commande lancée à la main** : rien dans l'app, mais l'image de production ne contient aucun script et, depuis le poste, la clé et le token de production devraient y être copiés.
- **C. Lire aussi les fichiers en clair, sans les reprendre** : rien à convertir, mais les factures et contrats déjà déposés restent lisibles chez Cloudflare et un objet en clair glissé dans le bucket serait servi.

**Choix : A**

**Rationale :**
- La clé et le token de production ne quittent pas l'Environment du Compose.
- Les migrations de la base s'appliquent déjà au démarrage : même habitude de déploiement.
- Chaque fichier est vérifié en mémoire avant l'écriture, et R2 contrôle les octets reçus.

### Décision : durée de la session admin

**Options envisagées :**
- **A. 7 jours prolongés à l'usage (défaut de Better Auth)** : presque jamais de reconnexion, une session volée reste utilisable des jours.
- **B. 24 heures depuis la connexion** : un clic Google par jour, une session volée expire le lendemain.
- **C. 12 heures depuis la connexion** : coupure le soir, une seconde connexion pour un travail en soirée.

**Choix : B**

**Rationale :**
- Choix du propriétaire.
- 24 heures est le plafond recommandé par NIST SP 800-63B-4 au niveau AAL2 (relevé le 2026-12-24 dans l'[OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)).
