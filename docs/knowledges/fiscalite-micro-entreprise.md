---
title: "Fiscalité d'une micro-entreprise - URSSAF et TVA"
version: "n/a (droit français, barèmes 2026)"
description: "Référence des règles URSSAF et TVA d'un prestataire de services en micro-entreprise : chiffre d'affaires, cotisations, régimes, déclarations, TVA récupérable."
date: "2026-12-24"
keywords: ["urssaf", "tva", "micro-entreprise", "ca3", "tva-deductible", "autoliquidation"]
scope: ["docs"]
technologies: []
---

# Description

Règles que le domaine Comptabilité de l'app applique : ce qui se déclare à l'URSSAF, ce qui se déclare aux impôts et quelle TVA d'achat se récupère. Elles valent pour un prestataire de services en micro-entreprise. Chaque règle renvoie à sa source officielle. En cas d'écart, la source fait foi.

Les articles de TVA du code général des impôts passent au code des impositions sur les biens et services le 1er janvier 2027 : leurs numéros changent, pas les règles citées ici ([note de l'administration](https://www.impots.gouv.fr/professionnel/questions/en-tant-que-micro-entrepreneur-puis-je-etre-redevable-de-la-tva)).

---

# Concepts Clés

## Chiffre d'affaires et cotisations URSSAF

### Description

Les cotisations sont un pourcentage du chiffre d'affaires encaissé, hors TVA. Aucune charge ne s'en déduit : un abattement forfaitaire en tient lieu pour l'impôt ([URSSAF, chiffre d'affaires](https://www.autoentrepreneur.urssaf.fr/portail/accueil/une-question/toutes-les-fiches-pratiques/determiner-mon-chiffre-daffaires.html)).

| Activité | Cotisations 2026 | Formation (CFP) | Abattement pour l'impôt | Versement libératoire |
|---|---|---|---|---|
| Libérale non réglementée (BNC) | 25,6 % | 0,2 % | 34 % | 2,2 % |
| Libérale réglementée, Cipav (BNC) | 23,2 % | 0,2 % | 34 % | 2,2 % |
| Services (BIC) | 21,2 % | 0,3 % artisan, 0,1 % commerçant | 50 % | 1,7 % |
| Vente de marchandises | 12,3 % | 0,3 % artisan, 0,1 % commerçant | 71 % | 1 % |

Sources : [cotisations](https://entreprendre.service-public.gouv.fr/vosdroits/F36232), [CFP](https://www.autoentrepreneur.urssaf.fr/portail/accueil/sinformer-sur-le-statut/lessentiel-du-statut.html), [versement libératoire](https://www.impots.gouv.fr/professionnel/le-versement-liberatoire).

### Exemple

```text
Facture : 1 000 € HT + 200 € de TVA, émise en janvier, payée en février
CA à déclarer      février, 1 000 €
Cotisations        1 000 × 25,6 % = 256 €
Formation (CFP)    1 000 × 0,2 %  = 2 €
```

### Points Importants

- **Encaissé, pas facturé** : le jour du paiement fixe la période. Une facture impayée ne se déclare pas
- **Mensuel ou trimestriel**, au choix. La déclaration se fait avant la fin du mois qui suit la période, même à 0 €. La première attend 90 jours après le début d'activité. Chaque déclaration manquante coûte 60,10 € ([déclaration du CA](https://entreprendre.service-public.gouv.fr/vosdroits/F23257))
- **Frais refacturés à un client** : ils font partie du chiffre d'affaires
- **Client remboursé après la déclaration** : la période d'origine se rectifie
- **ACRE** : cotisations à 75 % du taux normal jusqu'à la fin du troisième trimestre civil, sur demande dans les 60 jours. Une ACRE accordée sous d'anciennes règles garde le taux de sa notification ([ACRE](https://entreprendre.service-public.gouv.fr/vosdroits/F11677))
- **Versement libératoire** : sur option avant le 30 septembre pour l'année suivante, sous un plafond de revenu du foyer. L'impôt payé ainsi n'est jamais remboursé
- **Chiffre d'affaires de l'année** : il se reporte aussi sur la déclaration de revenus, formulaire 2042-C-PRO
- **Plafonds du régime 2026-2028** : 83 600 € pour les services, 203 100 € pour la vente. Deux années de dépassement de suite font sortir du régime ([plafonds](https://www.impots.gouv.fr/professionnel/questions/pour-rester-micro-entrepreneur-quel-montant-de-chiffre-daffaires-ou-de)). De 2023 à 2025, le plafond des services était de 77 700 €. L'année de début d'activité, il se réduit au prorata ([seuils du régime](https://entreprendre.service-public.gouv.fr/vosdroits/F32353), relevé le 2026-12-24).
- **Cotisation foncière des entreprises** : due même en travaillant chez soi. Exonérée l'année de création, sur déclaration 1447-C-SD avant le 31 décembre, puis tant que le chiffre d'affaires de l'avant-dernière année ne dépasse pas 5 000 € ([CFE](https://entreprendre.service-public.gouv.fr/vosdroits/F23999))

---

## Franchise en base ou assujettissement à la TVA

### Description

Sous les seuils, une entreprise est en franchise : elle ne facture pas de TVA et n'en récupère aucune. Au-delà, ou sur option, elle la facture, la déclare et récupère celle de ses achats ([seuils](https://www.impots.gouv.fr/professionnel/questions/en-tant-que-micro-entrepreneur-puis-je-etre-redevable-de-la-tva)).

| Seuils 2026 | Franchise jusqu'à | Seuil majoré |
|---|---|---|
| Services | 37 500 € | 41 250 € |
| Vente | 85 000 € | 93 500 € |

### Exemple

```text
Services, 39 000 € encaissés en 2026   sous le seuil majoré : TVA au 1er janvier 2027
Services, 42 000 € atteints en juin    seuil majoré dépassé : TVA dès le jour du dépassement
```

### Points Importants

- **Mention sur les factures en franchise** : « TVA non applicable, art. 293 B du CGI », ou « article L.233-3 du CIBS » à partir du 1er janvier 2027
- **Sortie de la franchise** : la signaler au service des impôts des entreprises, qui ouvre la déclaration de TVA dans l'espace professionnel
- **Crédit de départ** : en devenant redevable, on récupère la TVA des stocks et du matériel encore utilisé, achetés avant ([BOFiP, § 150 à 180](https://bofip.impots.gouv.fr/bofip/1079-PGP.html))
- **Retour en franchise** : une partie de la TVA récupérée sur les stocks et le matériel peut être à reverser (même source, § 190)
- **Service acheté à un prestataire étranger, même en franchise** : la TVA française est due, quel que soit le montant. Il faut demander un numéro de TVA intracommunautaire aux impôts puis déposer une CA3 pour la période de l'achat. Rien ne se récupère ([échanges de services](https://entreprendre.service-public.gouv.fr/vosdroits/F37527), [franchise](https://entreprendre.service-public.gouv.fr/vosdroits/F21746))

---

## Déclarations de TVA

### Description

| Régime | Déclaration | Date limite |
|---|---|---|
| Réel normal mensuel | CA3 chaque mois | Entre le 15 et le 24 du mois suivant, date propre à chaque entreprise |
| Réel normal trimestriel | CA3 chaque trimestre | Date dans l'espace professionnel |
| Réel simplifié, exercice 2026 au plus tard | Acomptes 3514 en juillet (55 %) et décembre (40 %), puis CA12 | Deuxième jour ouvré après le 1er mai |

Le réel simplifié disparaît au 1er janvier 2027. L'entreprise passe d'office au réel normal, sans démarche : CA3 trimestrielle jusqu'à 1 000 000 € de chiffre d'affaires, mensuelle au-delà. La CA12 de 2026 reste à déposer, au plus tard le 4 mai 2027. Aucun acompte n'est dû en 2027 pour un exercice civil ([suppression du régime simplifié](https://www.impots.gouv.fr/actualite/le-regime-simplifie-dimposition-la-tva-est-supprime-compter-du-1er-janvier-2027), [dates](https://entreprendre.service-public.gouv.fr/vosdroits/F23566), [régimes](https://www.impots.gouv.fr/professionnel/les-regimes-dimposition-la-tva)).

### Exemple

```text
TVA collectée (factures encaissées)     2 400,00
+ TVA autoliquidée                         21,60
- TVA récupérable des achats              221,60
- Autre TVA déductible                      0,00
= À reverser                            2 200,00     négatif : crédit de TVA
```

### Points Importants

- **Taux** : 20 % en règle générale, 10 %, 5,5 % et 2,1 % pour des produits et services listés par la loi ([taux](https://www.economie.gouv.fr/particuliers/impots-et-fiscalite/gerer-mes-autres-impots-et-taxes/tva-quels-sont-les-taux-de-votre-quotidien))
- **Lignes de la CA3** : A1 ventes et services, A3 services achetés à un prestataire étranger, B2 biens achetés dans un autre pays de l'Union, 19 matériel durable, 20 autres biens et services, 21 TVA oubliée d'une période passée ([notice 2026](https://www.impots.gouv.fr/sites/default/files/formulaires/3310-ca3-sd/2026/3310-ca3-sd_5426.pdf))
- **Arrondi à l'euro** sur la déclaration, ligne par ligne : sous 0,50 on néglige, à partir de 0,50 on compte 1
- **Aucune catégorie de dépense n'est demandée** : seule la séparation entre matériel durable et reste compte
- **Période sans opération** : une déclaration « Néant » se dépose quand même
- **Crédit de TVA** : il se reporte sur la déclaration suivante, ligne 22. Son remboursement se demande à partir de 760 € en cours d'année, de 150 € sur la déclaration de décembre ou du quatrième trimestre
- **Date de la TVA d'un service** : l'encaissement par le prestataire, sauf option pour les débits. Pour un bien, la livraison ([exigibilité](https://bofip.impots.gouv.fr/bofip/283-PGP.html/identifiant%3DBOI-TVA-BASE-20-20-20181107))

---

## TVA récupérable sur un achat

### Description

La loi la calcule par trois coefficients ([article 206 de l'annexe II au CGI](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000049904359)) :

```text
TVA récupérable = TVA × part professionnelle × part d'activité taxée × coefficient d'admission
```

La part d'activité taxée vaut 1 pour une activité entièrement soumise à la TVA. Le coefficient d'admission vaut 1, sauf dans les cas que la loi liste :

| Dépense | Admission | Texte |
|---|---|---|
| Bien ou service utilisé à plus de 90 % hors de l'entreprise | 0 | IV-2-1° |
| Logement gratuit des dirigeants ou du personnel, hôtel pour soi compris | 0 | IV-2-2°, [Service-Public](https://entreprendre.service-public.gouv.fr/vosdroits/F23569) |
| Cadeau, sauf jusqu'à 73 € TTC par an et par bénéficiaire | 0 | IV-2-3°, [seuil](https://entreprendre.service-public.gouv.fr/vosdroits/F23569) |
| Transport de personnes et ses accessoires : train, avion, taxi, VTC | 0 | IV-2-5°, [BOFiP](https://bofip.impots.gouv.fr/doctrine/pgp/1193-PGP) |
| Voiture conçue pour transporter des personnes : achat | 0 | IV-2-6°, [BOFiP](https://bofip.impots.gouv.fr/doctrine/pgp/1192-PGP) |
| Pièces et accessoires de cette voiture | 0 | IV-2-7° |
| Location, entretien et autres services liés à cette voiture | 0 | IV-2-10° |
| Essence et gazole d'une voiture particulière | 0,8 | IV-3, [BOFiP](https://bofip.impots.gouv.fr/doctrine/pgp/1194-PGP) |
| Toute autre dépense de l'activité | 1 | IV-1 |

Cas qui prêtent à confusion :

| Dépense | TVA récupérable | Source |
|---|---|---|
| Hôtel payé pour un client | Oui, son identité figure sur la facture | [Logement](https://bofip.impots.gouv.fr/bofip/1190-PGP.html) |
| Train ou taxi refacturé au client | Non, l'exclusion reste chez celui qui paie le billet | [Transport, § 20](https://bofip.impots.gouv.fr/doctrine/pgp/1193-PGP) |
| Envoi de colis | Oui, l'exclusion ne vise que les personnes | [Transport, § 1](https://bofip.impots.gouv.fr/doctrine/pgp/1193-PGP) |
| Stationnement | Oui, pour un déplacement professionnel | [Stationnement, § 30](https://bofip.impots.gouv.fr/bofip/1109-PGP.html/identifiant%3DBOI-TVA-DED-40-40-20120912) |
| Repas pour l'activité | Oui, aucune exclusion ne le vise | [Règle générale](https://bofip.impots.gouv.fr/doctrine/pgp/1182-PGP) |
| Assurance | Rien à récupérer : elle est facturée sans TVA | Facture |
| Camionnette ou utilitaire | Oui, l'exclusion vise les voitures de personnes | [Véhicules, § 35](https://bofip.impots.gouv.fr/doctrine/pgp/1192-PGP) |

```mermaid
flowchart TD
  A[Achat] --> B{Assujetti à la TVA<br/>à la date de la facture ?}
  B -- non --> N[Rien à récupérer]
  B -- oui --> C{Facture au nom<br/>de l'entreprise ?}
  C -- non --> M[En attente de la facture]
  C -- oui --> D{TVA française facturée<br/>ou autoliquidée ?}
  D -- non --> N
  D -- oui --> E{Admission nulle ?<br/>hôtel, train, voiture, cadeau}
  E -- oui --> N
  E -- non --> F{Usage pro<br/>d'au moins 10 % ?}
  F -- non --> N
  F -- oui --> G[TVA × part professionnelle × admission]
```

### Exemple

```text
Écran        1 000 € HT, TVA 200,00 €, usage pro 100 %, admission 1     récupérable : 200,00 €
Téléphone      700 € HT, TVA 140,00 €, usage pro 60 %,  admission 1     récupérable :  84,00 €
Train          163,64 € HT, TVA 16,36 €,                admission 0     récupérable :   0,00 €
Gazole          50 € HT, TVA 10,00 €, usage pro 100 %,  admission 0,8   récupérable :   8,00 €
```

### Points Importants

- **Une facture est obligatoire** : un ticket de carte ou un relevé bancaire ne suffit pas ([conditions](https://entreprendre.service-public.gouv.fr/vosdroits/F23569))
- **Les exclusions valent même pour une dépense entièrement professionnelle**
- **TVA oubliée** : elle se récupère jusqu'au 31 décembre de la deuxième année suivante, ligne 21, selon les règles en vigueur à la date de l'achat ([omissions](https://bofip.impots.gouv.fr/bofip/1133-PGP.html))
- **Seuil des cadeaux** : fixé par arrêté, revu tous les cinq ans
- **Récupérer la TVA n'est pas déduire la dépense** : en micro-entreprise, l'achat ne réduit ni les cotisations ni l'impôt

---

## Fournisseur étranger et autoliquidation

### Description

Un prestataire établi hors de France facture son service sans TVA à une entreprise. Le client la déclare lui-même au taux français, puis la récupère selon les règles de la section précédente.

### Exemple

```text
Hébergement facturé 108,00 € sans TVA, usage pro 100 %
Base ligne A3        108,00
TVA due               21,60     108,00 × 20 %
TVA récupérable       21,60     ligne 20
Effet net              0,00
```

### Points Importants

- **La TVA due compte en entier**, même quand elle ne se récupère qu'en partie
- **Numéro de TVA intracommunautaire** : à donner au fournisseur de l'Union pour qu'il facture sans TVA
- **TVA étrangère sur la facture** : elle ne se récupère pas sur une déclaration française. Demander une facture corrigée à son numéro de TVA. Pour un pays de l'Union, une demande de remboursement se dépose avant le 30 septembre suivant ([procédure](https://bofip.impots.gouv.fr/bofip/1429-PGP.html/identifiant%3DBOI-TVA-DED-50-20-30-30-20120912))
- **Client professionnel d'un autre pays de l'Union** : la facture porte son numéro de TVA et une déclaration européenne de services se fait dès le premier euro ([douane](https://www.douane.gouv.fr/professionnels/commerce-international/echanges-au-sein-de-lunion-europeenne/vous-vendez-des))

---

## Factures et conservation

### Description

Une facture porte sa date, un numéro unique et continu, l'identité du vendeur avec « EI » et son SIREN, celle du client, la date de la prestation, le détail, les prix hors taxes et les taux de TVA. Le numéro de TVA est facultatif jusqu'à 150 € HT ([mentions obligatoires](https://entreprendre.service-public.gouv.fr/vosdroits/F31808)).

### Exemple

```text
Facture reçue, à contrôler avant de l'enregistrer
[ ] nom de l'entreprise, pas seulement un prénom ou un e-mail
[ ] numéro et date
[ ] HT, taux et montant de TVA séparés
[ ] numéro de TVA du fournisseur au-delà de 150 € HT
```

### Points Importants

- **Livre des recettes** : obligatoire, chronologique ([obligations comptables](https://entreprendre.service-public.gouv.fr/vosdroits/F23266))
- **Conservation** : 10 ans en vue d'un contrôle fiscal, 6 ans pour les pièces dont le délai expire avant le 1er janvier 2027 ([durées](https://entreprendre.service-public.gouv.fr/actualites/A18906))
- **Facturation électronique** : réception obligatoire depuis le 1er septembre 2026, émission au 1er septembre 2027 pour une micro-entreprise. Quatre mentions s'ajoutent alors, dont le SIREN du client et la nature de l'opération ([calendrier](https://www.impots.gouv.fr/professionnel/je-decouvre-la-facturation-electronique))

---

# Bonnes Pratiques

## ✅ Recommandations

- Dater chaque taux et chaque régime : une période se calcule avec les règles en vigueur ce jour-là
- Recopier le HT et la TVA de la facture au centime, n'arrondir à l'euro qu'à l'affichage de ce qui se déclare
- Porter la règle de TVA sur la catégorie de l'achat, par son coefficient d'admission, jamais sur une saisie à refaire à chaque achat
- Ranger dans « Autre » ce qu'une catégorie exclue ne vise pas : colis, stationnement, hôtel d'un client, cadeau de 73 € TTC au plus
- Relire cette fiche chaque janvier : taux, seuils et plafonds changent avec l'année

## ❌ Anti-Patterns

- Déclarer à l'URSSAF un montant TTC, ou une facture pas encore payée
- Compter comme récupérable la TVA d'un achat sans facture
- Écrire un taux de cotisations ou un seuil en dur dans le code quand il change d'une année à l'autre

## À vérifier avant de s'y fier

Aucune source officielle lue ne tranche ces cas :

- Péage et stationnement avec une voiture particulière : des cabinets comptables disent la TVA récupérable, la loi exclut les services liés à cette voiture
- Repas pris seul en déplacement : récupérable selon la règle générale, sans texte dédié
- Petit matériel : la limite entre matériel durable (ligne 19) et autres biens (ligne 20)
- TVA autoliquidée : son report, en plus de la ligne A3, dans le décompte par taux (ligne 08)
- Durée de l'option pour la TVA prise en franchise
- Seuils de franchise, taux de cotisations et seuil des cadeaux de 2027

---

# 🔗 Ressources

## Documentation Officielle

- [Autoentrepreneur.urssaf.fr](https://www.autoentrepreneur.urssaf.fr)
- [Fiscalité d'un micro-entrepreneur](https://entreprendre.service-public.gouv.fr/vosdroits/F36244)
- [Cotisations d'un micro-entrepreneur](https://entreprendre.service-public.gouv.fr/vosdroits/F36232)
- [Déductibilité de la TVA](https://entreprendre.service-public.gouv.fr/vosdroits/F23569)
- [Déclarer et payer la TVA](https://entreprendre.service-public.gouv.fr/vosdroits/F23566)
- [BOFiP, exclusions du droit à déduction](https://bofip.impots.gouv.fr/doctrine/pgp/1186-PGP)
