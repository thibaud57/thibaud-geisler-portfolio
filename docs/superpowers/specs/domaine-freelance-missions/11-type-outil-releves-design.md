---
feature: "Feature 5 : Domaine freelance Missions"
subproject: "type-outil-releves"
goal: "Donner un type (Présence, Temps, Autre) à chaque outil de relevé d'un client et placer les captures de présence et de temps dans le corps du PDF du CRA, les autres relevés restant en annexe."
status: "implemented"
complexity: "M"
tdd_scope: "partial"
execution: "inline"
model: "opus"
effort: "high"
depends_on: ["01-phases-cra-donnees-design.md", "05-onglet-cra-design.md"]
date: "2026-12-17"
---

# Type des outils de relevé et captures dans le corps du CRA

## Scope

Ajoute un type à l'outil de relevé d'une entreprise (Présence, Temps, Autre), le choix du type dans la fiche entreprise, son glyphe dans les écrans du CRA, et la mise en page du PDF qui place les captures de présence et de temps dans le corps du document. Exclus : la conversion d'un relevé PDF en image, un relevé CSV ou Excel, un changement du gabarit markdown du CRA ou de ses sections lues par les jobs et les agents, l'exposition du type par les outils MCP.

### État livré

À la fin de ce sub-project, on peut : typer les outils d'une entreprise fictive (Acme : « Calendrier d'équipe » en Présence, « Timesheet » en Temps), exporter le PDF d'un CRA qui porte les deux captures et lire, page 1, le Récap puis la capture de présence sous « Présence », puis une section « Temps passé » avec la capture de temps, un relevé PDF restant en annexe.

## Dependencies

- `01-phases-cra-donnees-design.md` (statut: implemented) : modèles `CompanyTool` et `ActivityReportDocument`, outils attendus d'un CRA
- `05-onglet-cra-design.md` (statut: implemented) : liste et modale des CRA, export PDF (ADR-028)

## Références de design

- **Maquette** : maquette du scratchpad « Type d'outil des relevés », validée par le propriétaire le 2026-12-17 (option A : Récap au-dessus de la capture ; modale du CRA au rendu de la liste) ; aucun écran de la maquette externe ne porte ce sous-projet
- **Design system** : badge à glyphe des types de chantier et d'entreprise (`WORKSTREAM_TYPE_ICONS`, `COMPANY_TYPE_ICONS`), sélecteur d'enum de l'admin (`.claude/rules/shadcn-ui/admin.md`)

## Files touched

- **À modifier** : `prisma/schema.prisma` (enum `CompanyToolKind` : `PRESENCE`, `TEMPS`, `AUTRE`, schéma `freelance` ; champ `kind` de `CompanyTool`, défaut `AUTRE`)
- **À créer** : `prisma/migrations/<horodatage>_company_tool_kind/migration.sql` (généré par `prisma migrate dev --create-only`)
- **À modifier** : `src/lib/schemas/company-tool.ts` (`kind` requis sur chaque outil)
- **À modifier** : `src/lib/missions/activity-reports.ts` (libellés et glyphes du type, `COMPANY_TOOL_KIND_LABELS` et `COMPANY_TOOL_KIND_ICONS` ; type porté par les outils attendus)
- **À modifier** : `src/lib/missions/activity-report-content.ts` (type porté par les lignes de relevé)
- **À modifier** : `src/lib/missions/activity-report-pdf-blocks.ts` (point d'insertion après la section « Présence », répartition des relevés entre corps et annexe)
- **À modifier** : `src/server/missions/company-tools.ts` (écriture du type à la création et à la mise à jour)
- **À modifier** : `src/server/actions/companies.ts` (lecture du champ répété `toolKinds`)
- **À modifier** : `src/server/queries/companies.ts` (type des outils de la fiche et du formulaire)
- **À modifier** : `src/server/queries/missions.ts` (type des outils attendus et des relevés déposés)
- **À modifier** : `src/server/missions/activity-report-pdf.tsx` (captures dans le corps, section « Temps passé », annexe réduite aux PDF et aux « Autre »)
- **À modifier** : `src/components/features/admin/companies/CompanyToolsField.tsx` (sélecteur du type à côté du nom)
- **À modifier** : `src/components/features/admin/companies/company-detail.tsx` (bloc « Outils des relevés » avec badge du type)
- **À modifier** : `src/components/features/admin/missions/cra/ActivityReportDocumentsBlock.tsx` (glyphe du type devant le nom, fichier dessous)
- **À modifier** : `src/components/features/admin/missions/cra/ActivityReportsCard.tsx` (glyphe du type devant le nom de l'outil dans la colonne Relevés)
- **À modifier** : `src/testing/prisma.ts` (fabrique d'outil avec type)
- **À modifier** : `src/lib/missions/activity-report-pdf-blocks.test.ts`, `src/lib/schemas/company-tool.test.ts`, `src/server/missions/company-tools.integration.test.ts`, `src/app/admin/(protected)/api/activity-reports/[id]/pdf/route.integration.test.ts`, `src/components/features/admin/companies/CompanyToolsField.test.tsx`
- **À modifier** : `docs/DESIGN.md` (§ Icônes : glyphes du type d'outil)

## Architecture approach

- **Modèle** : un seul type par outil, enum Prisma de trois valeurs, défaut `AUTRE` à la migration pour les outils existants (`.claude/rules/prisma/schema-migrations.md`). Le type se lit à la source, jamais déduit du nom de l'outil
- **Formulaire** : le champ répété `toolKinds` suit l'ordre de `toolNames` et `toolIds` ; le sélecteur rend glyphe et libellé par `EnumSelectItems` (`.claude/rules/shadcn-ui/admin.md`), dans un formulaire qui passe par `useFormActionSubmit` (`.claude/rules/shadcn-ui/components.md`, Gotchas)
- **Glyphes** : `COMPANY_TOOL_KIND_ICONS` sur le modèle de `WORKSTREAM_TYPE_ICONS` (calendrier coché pour Présence, horloge pour Temps, document pour Autre), libellé au survol du glyphe dans la modale et la liste des CRA, badge complet dans la fiche entreprise
- **PDF** (ADR-028, `@react-pdf/renderer` pour le corps, `@cantoo/pdf-lib` pour l'annexe) :
  - une fonction pure répartit les relevés lisibles : images (`png`, `jpg`, `jpeg`, `webp`) de type Présence ou Temps dans le corps, relevés PDF et relevés « Autre » en annexe, relevés illisibles en page d'avertissement comme aujourd'hui ;
  - les blocs markdown se coupent à la fin de la section « Présence » (premier titre de niveau 1 qui la suit) ; s'y insèrent les captures de présence sous le Récap, puis un titre « Temps passé » et les captures de temps, avant « Prestations réalisées ». Sans section « Présence » dans le contenu, les deux blocs ouvrent le corps sous un titre « Présence » ;
  - chaque capture porte le nom de son outil en légende et occupe la largeur du texte, sans couper une capture entre deux pages ; une section sans capture n'est pas rendue (pas de cadre vide ni de mention « manquant ») ;
  - les captures `webp` passent en PNG par `sharp` avant le rendu, comme aujourd'hui en annexe ; une capture que `sharp` ne décode pas sort du corps et rejoint l'annexe en page d'avertissement
- **Gabarit inchangé** : « Temps passé » n'existe que dans le PDF, calculé depuis les relevés ; le contenu markdown, ses sections et `reportSection` des outils MCP ne bougent pas
- **Reprise des outils existants** : après le déploiement, le propriétaire choisit le type de chaque outil dans la fiche entreprise de production ; jusque-là, un outil `AUTRE` garde son relevé en annexe, comme avant ce sous-projet

## Acceptance criteria

### Scénario 1 : typer les outils d'une entreprise
**GIVEN** l'entreprise fictive Acme sans outil de relevé
**WHEN** le propriétaire ajoute « Calendrier d'équipe » en Présence et « Timesheet » en Temps dans le formulaire de l'entreprise
**THEN** la vue détail d'Acme liste les deux outils avec le badge de leur type
**AND** la modale d'un CRA d'Acme montre chaque relevé avec le glyphe de son type devant le nom, le fichier dessous

### Scénario 2 : captures dans le corps du PDF
**GIVEN** un CRA d'Acme avec une capture PNG du « Calendrier d'équipe » et une capture JPEG du « Timesheet »
**WHEN** le propriétaire exporte le PDF
**THEN** le corps montre, sous « Présence », la ligne « Récap : … » puis la capture du calendrier, puis une section « Temps passé » avec la capture du timesheet, puis « Prestations réalisées »
**AND** le document n'a aucune page d'annexe

### Scénario 3 : relevé PDF et relevé « Autre » en annexe
**GIVEN** un CRA de Globex avec un relevé Temps en PDF de 2 pages et une capture d'un outil « Bon de validation » de type Autre
**WHEN** le propriétaire exporte le PDF
**THEN** le corps ne montre ni section « Temps passé » ni capture
**AND** les 2 pages du relevé PDF puis la page de la capture « Autre » suivent le corps, chacune avec le nom de son outil en pied de page

### Scénario 4 : outil existant sans type choisi
**GIVEN** un outil créé avant la migration, donc de type Autre, et un CRA qui porte sa capture
**WHEN** le PDF du CRA s'exporte
**THEN** la capture reste en annexe, comme avant ce sous-projet

## Tests à écrire

### Unit
- `src/lib/missions/activity-report-pdf-blocks.test.ts` :
  - coupe les blocs à la fin de la section « Présence », avant le titre de niveau 1 suivant
  - sans section « Présence », le point d'insertion est le début du corps
  - répartit une image Présence et une image Temps dans le corps, un PDF Temps et une image Autre en annexe, dans l'ordre des outils
- `src/lib/schemas/company-tool.test.ts` :
  - refuse un outil sans type ou d'un type inconnu

### Integration
- `src/server/missions/company-tools.integration.test.ts` :
  - écrit le type à la création et à la mise à jour d'un outil, position et nom inchangés
- `src/app/admin/(protected)/api/activity-reports/[id]/pdf/route.integration.test.ts` :
  - un CRA à deux captures Présence et Temps rend un PDF sans page d'annexe
  - un CRA à relevé PDF de 2 pages et capture Autre ajoute 3 pages d'annexe au corps
- `src/components/features/admin/companies/CompanyToolsField.test.tsx` :
  - envoie le type choisi avec chaque outil, dans l'ordre des noms

## Edge cases

- **Deux outils du même type** : leurs captures se suivent dans la même section, dans l'ordre des outils de l'entreprise
- **Capture très haute** (calendrier d'un mois en portrait) : réduite pour tenir dans la hauteur de page, jamais coupée
- **CRA en brouillon sans relevé** : le PDF garde son corps habituel, sans section « Temps passé »
- **Changement de type après coup** : le PDF suivant suit le type courant de l'outil, le relevé déposé ne change pas

## Architectural decisions

### Décision : placer les captures

**Options envisagées :**
- **A. Type de l'outil** : chaque outil déclare son rôle ; le PDF place les captures de présence et de temps à leur section. Demande un champ en base, un sélecteur et un glyphe.
- **B. Ordre des outils seul** : toutes les captures à la suite de « Présence », sans nouveau champ. Pas de section « Temps passé » ; un outil d'un autre usage atterrit au même endroit.

**Choix : A** (décision du propriétaire du 2026-12-17)

**Rationale :**
- Le PDF reproduit la structure des CRA remis aujourd'hui : présence avec son récap, puis temps passé, puis prestations
- Le type se dit une fois par outil et vaut pour tous les CRA du client

### Décision : niveau des sections « Présence » et « Temps passé »

**Options envisagées :**
- **A. Même niveau que « Prestations réalisées »** : sections de premier niveau, gabarit markdown inchangé.
- **B. Titre parent avec deux sous-sections** : un niveau de plus pour deux sections qui portent chacune un récap ou une capture, et un gabarit renommé que lisent les jobs, les agents et tous les CRA existants.

**Choix : A** (décision du propriétaire du 2026-12-17)

**Rationale :**
- Le contenu de chaque section est trop mince pour justifier un titre parent
- Le gabarit et ses sections restent la source commune de l'admin, des jobs et des outils MCP
