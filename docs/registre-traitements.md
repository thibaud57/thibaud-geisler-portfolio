---
title: "Registre des traitements"
description: "Registre des activités de traitement de données personnelles (RGPD art. 30)."
date: "2026-11-27"
keywords: ["rgpd", "registre des traitements", "données personnelles", "cnil", "conformité"]
scope: ["docs", "legal"]
---

# Registre des traitements

> Document interne. Tenu au titre du RGPD art. 30, présenté à la CNIL sur demande lors d'un contrôle.

## Responsable de traitement

| Champ | Valeur |
|---|---|
| Identité | Thibaud Geisler |
| SIRET | <SIRET> |
| Contact | contact@thibaud-geisler.com |
| Coordonnées complètes | voir les [mentions légales](https://thibaud-geisler.com/fr/mentions-legales) |
| Délégué à la protection des données | Non désigné (non obligatoire) |

## Traitement 1 : demandes de contact

| Champ | Détail |
|---|---|
| Finalité | Répondre aux demandes envoyées via le formulaire de contact |
| Base légale | Intérêt légitime (art. 6.1.f) |
| Personnes concernées | Visiteurs utilisant le formulaire de contact |
| Données | Nom, email, entreprise (optionnel), sujet, message |
| Destinataire | Thibaud Geisler |
| Sous-traitant | IONOS (acheminement email SMTP) |
| Transferts hors UE | Aucun |
| Conservation | Boîte du destinataire, sans purge automatisée. Aucune copie côté site |
| Stockage | Aucune persistance en base, données acheminées par email |
| Sécurité | HTTPS/TLS, validation des champs du formulaire côté serveur, limitation à 5 soumissions par adresse IP sur 10 minutes, SMTP chiffré |

## Traitement 2 : logs serveur

| Champ | Détail |
|---|---|
| Finalité | Sécurité, détection d'abus, débogage |
| Base légale | Intérêt légitime (art. 6.1.f) |
| Personnes concernées | Visiteurs du site |
| Données | Empreinte de l'IP (SHA-256 salé et tronqué, jamais en clair), événements techniques |
| Destinataire | Thibaud Geisler |
| Sous-traitant | IONOS (hébergeur du VPS) |
| Transferts hors UE | Aucun |
| Conservation | 180 jours maximum, tenus par un `logrotate` du VPS |
| Sécurité | IP pseudonymisée, aucun secret journalisé. Ni le contenu des messages de contact ni l'identité de leur auteur ne sont journalisés, hors message d'erreur d'un rejet SMTP |

## Traitement 3 : prise de rendez-vous (Calendly)

| Champ | Détail |
|---|---|
| Finalité | Réservation d'un créneau via le widget Calendly |
| Base légale | Consentement (art. 6.1.a) |
| Personnes concernées | Visiteurs réservant un créneau |
| Données | Nom, email, informations saisies dans Calendly, adresse IP et données techniques de connexion collectées par Calendly au chargement du widget |
| Destinataire | Thibaud Geisler |
| Sous-traitant | Calendly LLC |
| Transferts hors UE | États-Unis (EU-US Data Privacy Framework) |
| Conservation | Fixée par Calendly, sans durée chiffrée : tant que nécessaire au service et aux obligations légales, suppression à la demande du compte ou à sa fermeture ([Privacy Notice](https://calendly.com/legal/privacy-notice), [DPA](https://calendly.com/legal/data-processing-addendum)). Un rendez-vous et ses données se suppriment depuis le compte ([procédure](https://calendly.com/help/how-to-delete-personal-data-in-calendly)) |
| Sécurité | Widget chargé après consentement (CMP c15t), HTTPS |

## Traitement 4 : erreurs applicatives (Sentry)

| Champ | Détail |
|---|---|
| Finalité | Diagnostic et correction des erreurs applicatives |
| Base légale | Intérêt légitime (art. 6.1.f) |
| Personnes concernées | Visiteurs du site déclenchant une erreur applicative |
| Données | Trace technique de l'erreur : message, pile d'appels, URL et méthode de la requête ; journaux d'avertissement et d'erreur du serveur (empreinte d'IP comprise) ; traces de performance des requêtes. Identité, adresse IP, cookies, en-têtes et contenu des requêtes sont exclus, et une adresse email citée dans un message d'erreur est masquée avant envoi. Sentry déduit de l'adresse IP de connexion une localisation approximative (pays, ville) sans conserver l'adresse : pour une erreur survenue dans le navigateur, c'est celle du visiteur |
| Destinataire | Thibaud Geisler |
| Sous-traitant | Sentry (Functional Software, Inc.) |
| Transferts hors UE | Événements stockés en région européenne (organisation `<org>`, ingestion `de.sentry.io`, Francfort). Functional Software, Inc. étant établie aux États-Unis, un accès depuis les États-Unis reste possible, encadré par l'EU-US Data Privacy Framework (puis clauses contractuelles types) selon le [DPA Sentry](https://sentry.io/legal/dpa/) |
| Conservation | 30 jours (plan Developer), géré par Sentry |
| Sécurité | Collecte restreinte à la source par la configuration du SDK, masquage des emails avant envoi (erreurs et logs), stockage des adresses IP désactivé côté Sentry, HTTPS/TLS |

## Traitement 5 : hébergement des assets du site (Cloudflare R2)

| Champ | Détail |
|---|---|
| Finalité | Stockage et diffusion des assets publics du site (CV, portrait, visuels de projets) |
| Base légale | Intérêt légitime (art. 6.1.f) |
| Personnes concernées | Thibaud Geisler (CV, portrait) |
| Données | CV PDF, photo de portrait, visuels de projets et de marque |
| Destinataire | Thibaud Geisler |
| Sous-traitant | Cloudflare, Inc. (bucket `portfolio-assets`) |
| Transferts hors UE | Tous les buckets Cloudflare du projet (assets du site, sauvegardes de la base, documents de mission) : stockage en juridiction `eu` ; accès possible depuis les États-Unis par le support de Cloudflare, Inc., encadré par le Data Privacy Framework et les clauses contractuelles types de son [DPA](https://www.cloudflare.com/cloudflare-customer-dpa/) (relevé le 2026-12-10) |
| Conservation | Durée de vie du site, fichier remplacé à chaque mise à jour |
| Sécurité | Bucket privé sans adresse publique, servi par le seul site avec une clé d'accès limitée à ce bucket, HTTPS/TLS |

## Traitement 6 : authentification de l'administrateur (Better Auth)

| Champ | Détail |
|---|---|
| Finalité | Contrôle d'accès à l'espace d'administration et au serveur MCP par lequel les agents agissent sur l'app |
| Base légale | Intérêt légitime (art. 6.1.f), le responsable de traitement étant aussi l'unique personne concernée |
| Personnes concernées | Thibaud Geisler, seul compte Google autorisé par la whitelist |
| Données | Email, nom et photo de profil renvoyés par Google, données techniques de session (dont le user-agent du navigateur), jetons OAuth du compte Google. Clés d'API des agents : nom, préfixe, empreinte, domaines autorisés, dernière utilisation |
| Destinataire | Thibaud Geisler |
| Sous-traitants | IONOS (hébergeur du VPS), Cloudflare (bucket `portfolio-backups` des sauvegardes de la base, juridiction `eu`). Google Ireland Limited reste responsable du traitement des données du compte Google ([règles de confidentialité](https://policies.google.com/privacy)) |
| Transferts hors UE | Aucun pour les données conservées sur le VPS IONOS. Sauvegardes chez Cloudflare : voir Traitement 5 |
| Conservation | Durée de vie du compte, les sessions expirent d'elles-mêmes |
| Sécurité | Connexion par Google uniquement, aucun mot de passe stocké. Seul l'email autorisé peut créer un compte, tout autre est rejeté avant création. Aucune adresse IP conservée : lue en mémoire pour limiter les tentatives, retirée avant l'écriture de la session, comme pour le formulaire de contact (Traitement 1). Agents : une clé d'API par usage, stockée hachée, limitée à ses domaines et révocable depuis l'espace admin |

## Traitement 7 : relations professionnelles (prospection et réseau)

| Champ | Détail |
|---|---|
| Finalité | Prospection commerciale des services du freelance, suivi de son réseau professionnel et exécution de ses missions (compte rendu d'activité mensuel adressé à des contacts des entreprises de la mission), et bilan et recul personnel sur le parcours (journal des expériences), depuis l'espace admin |
| Base légale | Intérêt légitime (art. 6.1.f) : développer l'activité en proposant ses services à des professionnels, la sollicitation restant en rapport avec leur profession ([CNIL, prospection par courrier électronique](https://www.cnil.fr/fr/la-prospection-commerciale-par-courrier-electronique-sms-mms-et-automate-dappel)). Exécution des missions : intérêt légitime (art. 6.1.f) à les mener avec l'employeur des contacts (client, intermédiaire, cocontractant) : seul l'employeur est partie au contrat, pas les contacts, donc pas l'art. 6.1.b. Mise en balance : l'intérêt est d'exécuter et de justifier la mission ; les contacts s'y attendent raisonnablement, désignés par leur employeur, et les données se limitent à leurs coordonnées professionnelles |
| Personnes concernées | Leads : prospects et auteurs de demandes entrantes. Contacts : réseau professionnel (anciens collègues, clients, partenaires). Candidats du sourcing : personne citée comme contact par une offre ou un signal, quand la source la nomme. Entité légale d'un prospect ou d'un client individuel : nom, identifiants légaux (SIRET, TVA, RCS), adresse et téléphone de l'entreprise ; la personne physique derrière cette entité a les mêmes droits qu'un lead. Contacts de mission : personnes désignées par le client, l'intermédiaire ou les cocontractants d'une mission (destinataires des comptes rendus d'activité) et signataires nommés sur les pièces contractuelles. Collègues et interlocuteurs cités dans le bilan d'une expérience |
| Données | Identité, poste, entreprise, zone géographique, coordonnées professionnelles (email, téléphone), profil LinkedIn, date de rencontre, signaux d'activité professionnelle (publications, commentaires, présence en conférence, interactions directes), notes d'échange, paliers de qualification (budget, besoin, autorité, fit) saisis dans le formulaire ou renseignés par un agent, score calculé par l'application depuis ces paliers, candidats du sourcing (entreprise, intitulé, nom et poste du contact quand la source le donne, lien de la source), historique des actions de prospection (message envoyé et réponse reçue) et des entretiens, conversations de l'assistant de l'espace admin (messages tapés ou dictés, réponses de l'assistant, pièces jointes, nom et contenu), qui peuvent citer un lead ou une donnée de sa fiche, destinataires des comptes rendus d'activité (contacts du client, de l'intermédiaire ou des cocontractants de la mission), documents de mission (pièces contractuelles et justificatifs des comptes rendus d'activité), qui peuvent porter des noms de signataires, données de facturation des cocontractants (numéro, dates d'émission et de paiement, montants, PDF de la facture), bilan personnel des expériences (rôle, ressenti, rémunération, raison du départ) et notes datées qui s'y rattachent, qui peuvent nommer des collègues |
| Sources | Profils professionnels publics (LinkedIn, site de l'entreprise), candidatures et plateformes de mission (dont leurs alertes d'offres reçues dans la boîte Gmail du propriétaire et lues par le job de sourcing d'`agent-os`), recommandations, événements professionnels, échanges directs. Contacts et signataires de mission : le client, l'intermédiaire ou les cocontractants, et les documents de la mission |
| Destinataires | Thibaud Geisler, directement ou par `agent-os`, son service d'agents hébergé sur le VPS du site, qui exécute les jobs et l'assistant de l'espace admin en sessions Claude Code. Responsables de traitement distincts : Anthropic Ireland, Limited (assistant IA Claude), quand le propriétaire consulte ou met à jour les fiches, la facturation ou les données de suivi des missions (contacts, signataires, pièces), par l'assistant ou qu'une session d'`agent-os` les traite : ces sessions et l'assistant lisent, mettent à jour et suppriment les fiches du suivi de mission, et y déposent des fichiers (pièces, documents de compte rendu d'activité), par les outils `missions_*`, dont les contacts destinataires des comptes rendus, les notes et les points des chantiers ; ils lisent, écrivent et suppriment de même le journal des expériences (rémunération, ressenti) par les outils `crm_*`, la suppression se limitant à un journal vide ; c'est aussi le cas lors des reprises de données depuis Notion (chargement du 2026-10-14, puis instantané de la bascule) ; par les outils `comptabilite_*`, l'assistant lit, écrit et supprime les factures (cocontractant et client compris) et les déclarations URSSAF et TVA et y dépose des fichiers (PDF de facture, justificatifs de déclaration) ; Telegram Messenger Inc. (bot qui relaie au propriétaire les questions, accords et alertes des sessions), quand l'un d'eux porte une donnée de lead ([politique de confidentialité](https://telegram.org/privacy)). Données de mission ou de facturation confiées à l'assistant : l'entraînement des modèles est désactivé dans le compte (réglage « aider à améliorer Claude » coupé), et la clause de confidentialité du contrat du client ou de l'intermédiaire est relue avant de lui confier une information du client, à défaut d'un accord écrit ou d'une pseudonymisation |
| Sous-traitants | IONOS (hébergeur du VPS et de la base), Cloudflare, Inc. (États-Unis ; bucket `portfolio-backups` des sauvegardes de la base et bucket `portfolio-admin` des PDF de facture et des documents de mission, pièces contractuelles et justificatifs des comptes rendus d'activité, qui peuvent porter des noms de signataires, juridiction `eu` pour les deux ; [DPA](https://www.cloudflare.com/cloudflare-customer-dpa/) intégré aux conditions self-serve). Pour les sessions d'`agent-os` : OpenRouter, Inc. (criblage des résultats web et du texte des pièces jointes, [DPA](https://openrouter.ai/data-processing-agreement)), qui appelle le modèle Jev de TypeSafe AI, Inc., et transcription des dictées de l'assistant quand la dictée sur l'appareil est indisponible, qui appelle le modèle Voxtral de Mistral AI par son point d'accès ZDR ; Anthropic Ireland, Limited par l'API, avec une clé propre à `agent-os` (relais du criblage des images et PDF joints quand l'abonnement ne répond pas, [DPA](https://www.anthropic.com/legal/data-processing-addendum) intégré aux conditions commerciales) ; Jina AI GmbH, groupe Elastic (recherche et lecture de pages web des jobs et de l'assistant, DPA Elastic selon ses [conditions](https://jina.ai/legal)) ; Bright Data Ltd. (pages web des mêmes sessions, [DPA](https://brightdata.com/static/web/Bright-Data-Data-Protection-Agreement.pdf)), que ses [conditions](https://brightdata.com/license) autorisent aussi à conserver et réutiliser pour ses propres fins les données collectées par son navigateur de scraping ; Sentry (Functional Software, Inc.), erreurs des sessions, qui peut recevoir une donnée citée par un message d'erreur ([DPA](https://sentry.io/legal/dpa/)) |
| Transferts hors UE | Cloudflare : voir Traitement 5. Anthropic Ireland, Limited (responsable de traitement distinct) reçoit les données dans l'UE et les transfère sous sa propre responsabilité vers les États-Unis et d'autres pays hors EEE, sur décision d'adéquation ou clauses contractuelles types, selon sa [politique de confidentialité](https://www.anthropic.com/legal/privacy) ; pour les données de mission, sur clauses contractuelles types. Telegram : données d'un compte inscrit depuis l'EEE stockées aux Pays-Bas, partageables avec les sociétés de son groupe (îles Vierges britanniques, Dubaï) sous clauses contractuelles types. OpenRouter : États-Unis, clauses contractuelles types (module 2) ; TypeSafe : États-Unis, Jev étant absent du routage européen d'OpenRouter. Mistral AI : siège en France, hébergement dans l'UE par défaut selon son centre d'aide ; région du point d'accès ZDR choisi par OpenRouter non publiée. Anthropic par l'API : stockage et inférence aux États-Unis (workspace restreint à la zone `us`), clauses contractuelles types (modules 2 et 3) du DPA. Jina : États-Unis, Belgique et Singapour (recherche), proxy de lecture au lieu non publié, EU-US Data Privacy Framework et clauses contractuelles types. Bright Data : Israël (décision d'adéquation de la Commission européenne), mécanisme de transfert approuvé, dont les clauses contractuelles types, vers les autres pays. Sentry : événements stockés en région européenne, accès possible depuis les États-Unis encadré par l'EU-US Data Privacy Framework puis clauses contractuelles types. Conditions des fournisseurs d'`agent-os` relevées le 2026-11-25, celles de Mistral AI et de l'API Anthropic le 2026-12-15 |
| Conservation | Prospect : 3 ans à compter de la collecte ou du dernier contact émanant de lui (réponse autre qu'un refus, call ou entretien qu'il a tenu), puis relance pour savoir s'il souhaite rester, suppression sans réponse positive ([délibération CNIL n° 2021-131 du 23 septembre 2021](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000045538574)). Un refus n'est pas un contact qui prolonge la conservation, et le prospect dont le dernier échange est un refus n'est pas relancé : sa fiche se supprime à l'échéance. Un refus qui demande l'arrêt des sollicitations vaut opposition : « Ne plus contacter » le traite. Personne qui s'est opposée : son identité se réduit à l'email et au profil LinkedIn, son rôle de prospect (statut, intérêt, canal, score) et sa place d'apporteur d'une opportunité restant, conservés 3 ans, durée minimale recommandée par la CNIL, pour la seule gestion de l'opposition ([CNIL, liste repoussoir](https://www.cnil.fr/fr/comment-utiliser-une-liste-repoussoir-pour-respecter-lopposition-la-prospection-commerciale), consultée le 2026-09-26). Ses signaux d'activité sont supprimés dès l'opposition, leur seule finalité étant la prospection. Elle n'est plus candidate aux destinataires d'un compte rendu d'activité et n'est pas reprise du CRA précédent dans un nouveau ; un CRA déjà envoyé garde sa liste. L'historique de ses échanges (actions de prospection) est conservé sans être réutilisé jusqu'au terme de sa durée de conservation, et supprimé dès qu'elle en demande l'effacement : l'opposition (art. 21) n'emporte pas l'effacement (art. 17), qui reste une demande distincte. Données de mission : base active pendant la mission, puis archive intermédiaire à accès restreint (délibération CNIL n° 2021-131, référentiel gestion des activités commerciales). Factures, comptes rendus d'activité et pièces qui justifient une facture (bons de commande, contrats rattachés) : 10 ans à compter du 31 décembre de l'année de la pièce (C. com. art. L123-22 ; LPF art. L102 B, porté à 10 ans par la loi n° 2026-534 du 25 juin 2026), archive fondée sur l'obligation légale (art. 6.1.c). Contrat-cadre, avenants et accords de confidentialité sans facture rattachée : fin du contrat plus 5 ans (C. civ. art. 2224, C. com. art. L110-4), archive fondée sur l'intérêt légitime (art. 6.1.f) de constater, exercer ou défendre des droits en justice. Le référentiel CNIL distingue la base légale de l'archive de celle de la base active. Noms des signataires : durée de la pièce qui les porte. Destinataires des comptes rendus : supprimés à la fin de la mission, hors ce que porte le compte rendu archivé (minimisation). Réseau : durée de la relation, suppression à la demande de la personne ; aucune durée CNIL n'existe hors prospection, choix du responsable. Candidat du sourcing : 18 mois à compter de son repérage (`CANDIDATE_RETENTION_MONTHS`), purge à chaque création ou tri d'un candidat, sans tâche planifiée ; nom et poste du contact effacés dès le tri. Journal des expériences : à définir. Chez Anthropic : selon ses conditions, avec la rétention de 30 jours du compte dont l'entraînement des modèles est désactivé. Sessions d'`agent-os` : transcripts 30 jours, résultats d'outils mis en cache compris (durée par défaut de Claude Code, `cleanupPeriodDays`) ; texte des sessions en base (runs et événements de run) 30 jours ; pièces jointes supprimées avec les runs de leur session, 30 jours après la dernière activité, une pièce jamais citée sous 48 heures, et leurs copies remises aux sessions 30 jours après la dernière écriture de la session. Conversations de l'assistant de l'espace admin : supprimées à la première lecture de la liste des conversations ou d'une conversation qui suit les 30 jours écoulés depuis leur dernier message (suppression à la lecture, sans tâche planifiée), ou plus tôt par le propriétaire. Une donnée supprimée de la base subsiste jusqu'à 30 jours dans ses sauvegardes quotidiennes. Chez les fournisseurs des sessions : Telegram garde l'historique du chat jusqu'à sa suppression ou 18 mois d'inactivité du compte ; OpenRouter ne stocke ni entrées ni sorties, hors obligation légale ou détection d'abus, la clé d'`agent-os` ayant la journalisation désactivée et n'étant routée que vers des fournisseurs sans conservation, dont le point d'accès ZDR de TypeSafe (réglages relevés le 2026-11-25) et celui de Mistral pour les dictées, que le portfolio et `agent-os` relaient en mémoire sans les stocker ni les journaliser ; Anthropic par l'API supprime entrées et sorties sous 30 jours, un contenu signalé par sa détection d'abus gardé jusqu'à 2 ans ; Jina les garde le temps nécessaire au service, sans durée chiffrée ; Sentry, 30 jours (plan Developer) ; Bright Data, cf. Sous-traitants |
| Information des personnes | Au plus tard au premier message (art. 14.3.b), en couches : le message, signé et motivé, nomme ou rend évidente la source (profil ou publication consultés) et se termine par une invitation claire à dire non, présentée séparément du reste (art. 21.4), en langage courant ; le lien vers la [politique de confidentialité](https://thibaud-geisler.com/fr/confidentialite) figure dans la section Infos du profil LinkedIn et dans la signature email, la politique portant le détail (source, durées, droits). Le recours à l'assistant et aux sessions d'`agent-os`, avec leurs destinataires, figure dans la politique (puces « Prospection » et « Missions », tableau des destinataires). Destinataires des comptes rendus d'activité : information au plus tard au premier envoi (art. 14.3.b), par une phrase et le lien vers la politique dans le premier email de chaque mission, conservé comme preuve ; la signature email complète le dispositif ; exception de l'art. 14.5.b écartée, le contact étant joignable. Droit d'opposition (art. 21.1) mentionné clairement et séparément du reste (art. 21.4) : une personne opposée n'est plus destinataire, le client désigne un autre destinataire. Personne jamais contactée : exception d'effort disproportionné (art. 14.5.b), l'information étant rendue publique par la politique |
| Stockage | Base PostgreSQL, schemas `freelance` (CRM et conversations de l'assistant) et `public` (entités légales et adresses), joignable du seul réseau Docker interne. Sessions d'`agent-os` : schema `dev` de la même base, volumes des transcripts et des pièces jointes sur le VPS, exclus des sauvegardes |
| Sécurité | Espace admin single-user derrière Google OAuth et whitelist, accès des agents par clé d'API limitée aux domaines `crm`, `missions` et `comptabilite` (Traitement 6), HTTPS/TLS. Les workers d'`agent-os` partagent une clé : `comptabilite` est réservé à l'assistant par leur profil, pas par la clé. Sessions d'`agent-os` : résultats web et pièces jointes criblés contre l'injection de prompt, personnes en opposition masquées aux agents par les outils de l'app, boîte Gmail lue par le seul job de sourcing, aucun envoi de mail, runs de développement sans accès à l'app, traces sans le contenu des échanges, erreurs sans prompt ni variables locales, bot Telegram limité au chat privé du propriétaire. Documents de mission : pas encore de copie de secours, relevé le 2026-12-10 ([PRODUCTION.md § Backup & Recovery](PRODUCTION.md#-backup--recovery)) |
| Analyse d'intérêt légitime | Tenue en interne (mise en balance des intérêts), revue à chaque nouvelle source, nouveau canal ou changement d'outil |
| AIPD | Voir [aipd-prospection.md](aipd-prospection.md), qui porte l'analyse d'impact du profilage par agents |