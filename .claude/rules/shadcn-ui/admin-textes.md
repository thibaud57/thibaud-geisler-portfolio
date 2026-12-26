---
paths:
  - "src/app/admin/**/*.tsx"
  - "src/components/features/admin/**/*.{ts,tsx}"
  - "src/components/layout/admin/**/*.tsx"
  - "src/server/actions/**/*.ts"
  - "src/lib/admin/**/*.ts"
  - "src/lib/schemas/**/*.ts"
  - "src/lib/crm/**/*.ts"
  - "src/lib/missions/**/*.ts"
  - "src/lib/comptabilite/**/*.ts"
  - "src/lib/finances/**/*.ts"
  - "messages/**/*.json"
---

# shadcn/ui : textes d'interface de l'espace admin

## À faire
- **Valeurs métier** : celles de la base (catégories, statuts, formats), jamais des valeurs d'exemple ; l'ordre d'affichage commence à 1
- **Un même mot pour une même donnée** : colonne, vue détail et formulaire lisent la même constante `*_FIELD_LABELS`, sans abréviation en colonne (« Nature » pour client ou perso), « PR » excepté ; le titre d'une vue nomme l'entité en entier (« Entreprises de recrutement », « Entreprises prospects »)
- **Libellés bilingues** : en toutes lettres, « Nom (français) », jamais « Nom (FR) »
- **Adresse** : l'admin vouvoie, comme le site public, dans tout texte affiché (erreur de champ, toast, état vide, aide) : « rechargez la page », « réessayez », « choisissez », jamais « recharge la page »
- **Libellés du CRM** : « Localité » (zones), « Actions » (compte d'un lead), « Jours par semaine », « Entreprise » pour l'entreprise d'une personne (jamais « Société »), « Conservation » pour l'échéance de conservation d'un lead
- **Vocabulaire du domaine** : « opportunité » partout, placeholders des combobox, messages de recherche et de liste vide compris
- **« expérience »** pour une opportunité acceptée dans l'Historique, sa fiche et son journal : le code, les routes et les outils MCP gardent `engagement`
- **Résumé d'une saisie** : aucun texte ne répète les champs au-dessus (la période sous des dates, par exemple)
- **Mois après « de »** : `ofMonthYear` (`src/lib/date-time.ts`), qui élide avril, août et octobre (« le CRA d'octobre 2026 »), jamais « de » collé devant `formatMonthYear`
- **Montants** : au centime pour une facture (« 11 700,00 € »), à l'euro pour un TJM ou un montant de phase
- **Ponctuation** : apostrophe droite (`'`), jamais typographique (`’`) ; deux-points pour séparer dans un libellé, le tiret cadratin étant réservé à la valeur absente (`EmptyValue`)
- **Aide et placeholder d'un champ** : l'aide n'énonce ni une évidence ni une unité, celle-ci passant dans le libellé (« Durée (mois) ») ; le placeholder tient entier dans son champ
- **« Pièce contractuelle »** pour le document d'une phase ; « Contrat » est réservé au statut (Freelance, CDI…)
- **Texte d'aide d'une card, sous-titre d'une page, description d'une modale** : une phrase courte, ce que l'écran montre ou fait, jamais comment (stockage, agent, notification, etc.)

## À éviter
- **« mission »** pour une opportunité du CRM : le mot ne désigne que l'opportunité acceptée suivie dans les écrans « Suivi mission »
