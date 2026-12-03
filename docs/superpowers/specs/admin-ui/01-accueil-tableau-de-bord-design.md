---
feature: "Corrections UI de l'espace admin"
subproject: "accueil-tableau-de-bord"
goal: "Remplacer les raccourcis de l'accueil admin par le tableau de bord de la maquette : salutation datée, actions du jour, suivi des missions en emplacement réservé et calendrier du mois."
status: "implemented"
complexity: "M"
tdd_scope: "partial"
execution: "inline"
model: "opus"
effort: "high"
depends_on: []
date: "2026-12-02"
---

# Accueil en tableau de bord

## Scope

L'accueil `/admin` suit l'écran `isHome` de la maquette avec les données livrées : actions à faire du jour et en retard, calendrier des actions et des entretiens. Le bloc « Suivi mission » et les envois de CRA dépendent de la feature Missions, non livrée : le bloc s'affiche en emplacement réservé, le calendrier sans CRA. Les raccourcis actuels disparaissent, le menu latéral les porte déjà.

### État livré

À la fin de ce sub-project, on peut : ouvrir `/admin`, lire « Bonjour <prénom> » et la date du jour, ouvrir la vue détail d'une action du jour depuis sa ligne, voir le cadre réservé du suivi des missions et le mois en cours avec ses actions et ses entretiens.

## Dependencies

Aucune : ce sub-project est autoporté.

## Références de design

- **Maquette** : `isHome` (en-tête, card « Actions du jour », section « Suivi mission », `EventCalendar` mensuel), `homeActions`, bloc `/* accueil */` du script
- **Design system** : `Card`, `Badge`, `Button`, `EmptyState`, `TruncateTooltip`, `CompanyLogoTile`, `AdminMonthCalendar`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`

## Files touched

- **À modifier** : `src/app/admin/(protected)/page.tsx` (tableau de bord à la place des raccourcis)
- **À créer** : `src/components/features/admin/home/HomeBoard.tsx` (actions du jour et calendrier, une seule vue détail pour les deux)
- **À créer** : `src/components/features/admin/display/EmptyNote.tsx` (cadre pointillé d'un bloc vide ou réservé)
- **À créer** : `src/lib/crm/home.ts` (actions du jour, libellé d'échéance, événements d'entretien)
- **À créer** : `src/lib/crm/home.test.ts`
- **À modifier** : `src/server/queries/prospecting-actions.ts` (lecture des actions à faire jusqu'à la fin du jour)
- **À modifier** : `src/components/features/admin/display/AdminMonthCalendar.tsx` (hauteur fournie par l'appelant)
- **À modifier** : `src/lib/date-time.ts` (date du jour en toutes lettres)
- **À modifier** : `src/config/admin-nav-items.ts` (`ADMIN_NAV_QUICK_LINKS` retiré, sans appelant)

## Architecture approach

- **Page** : `getCurrentUser()` en tête (`.claude/rules/nextjs/auth.md`), `AdminPageShell` titré « Bonjour <prénom> », sous-titre la date du jour à Paris. Chaque bloc qui lit la base vit sous son `<Suspense>` avec un squelette, lectures admin sans `'use cache'` (`.claude/rules/nextjs/data-fetching.md`).
- **Actions du jour** : une query `findTodayActionsForAdmin(now)` lit les actions `A_FAIRE` datées jusqu'à la fin du jour à Paris, triées de la plus ancienne à la plus récente. La card réutilise `useProspectingActionDetail` pour ouvrir la vue détail (`?detail=` dans l'adresse) ; « Voir tout » mène à la vue « À faire ». Échéance : « Aujourd'hui » ou « En retard de N j », calculée par une fonction pure.
- **Suivi mission** : cadre réservé (`EmptyState`) titré comme la maquette, texte « Arrive avec la gestion des missions ».
- **Calendrier** : `AdminMonthCalendar` en lecture (clic sur une action : sa vue détail ; sur un entretien : sa vue détail dans la liste des entretiens). Événements : `actionEvents` et un adaptateur pur des entretiens planifiés, à la place des envois de CRA de la maquette tant que la feature Missions n'est pas livrée (décision du propriétaire). La hauteur devient une prop : pleine page sur les écrans calendrier, bornée sur l'accueil.
- **Textes** : `.claude/rules/shadcn-ui/admin-textes.md` (« opportunité », apostrophe droite).

## Acceptance criteria

### Scénario 1 : salutation datée
**GIVEN** l'administrateur connecté
**WHEN** il ouvre `/admin`
**THEN** le titre affiche « Bonjour » suivi de son prénom
**AND** le sous-titre affiche la date du jour en toutes lettres, fuseau Paris

### Scénario 2 : actions du jour
**GIVEN** une action à faire datée d'hier et une datée d'aujourd'hui
**WHEN** l'accueil s'affiche
**THEN** la card liste les deux, celle d'hier en premier avec « En retard de 1 j »
**AND** un clic sur une ligne ouvre sa vue détail sans quitter l'accueil

### Scénario 3 : rien à faire
**GIVEN** aucune action à faire jusqu'à aujourd'hui
**WHEN** l'accueil s'affiche
**THEN** la card montre son état vide « Rien à faire aujourd'hui. »

### Scénario 4 : emplacement réservé et calendrier
**GIVEN** la feature Missions non livrée
**WHEN** l'accueil s'affiche
**THEN** le bloc « Suivi mission » montre son cadre réservé
**AND** le calendrier du mois montre les actions et les entretiens planifiés

## Tests à écrire

### Unit
- `src/lib/crm/home.test.ts` :
  - libellé d'échéance : aujourd'hui, en retard de N jours, frontière de minuit à Paris
  - événements d'entretien : seuls les entretiens planifiés, à leur date et heure

## Edge cases

- **Prénom absent** : le titre devient « Bonjour ».
- **Action datée plus tard aujourd'hui** : elle compte dans « Aujourd'hui », jamais en retard.
