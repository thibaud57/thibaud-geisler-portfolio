---
paths:
  - "src/{app,components}/**/*.tsx"
  - "src/app/globals.css"
---

# Tailwind CSS : conventions de code et usage

## À faire
- **`cn()` obligatoire** : composer les classes Tailwind par `cn()` (paquet `cn`, réexporté par `src/lib/utils.ts`, même sortie que `clsx` + `tailwind-merge` v3) pour un override propre par props, sans conflit
- Référencer les couleurs par **token CSS sémantique** (`bg-primary`, `text-foreground`, `border-border`, `bg-card`), jamais par une couleur Tailwind brute (`bg-green-600`) ni un hex (`text-[#8FA68E]`) : seuls les tokens suivent le passage light/dark
- Respecter les **breakpoints projet**, sans breakpoint custom : `sm` (≥640px), `md` (≥768px, navigation desktop), `lg` (≥1024px, grids 3 col), `xl` (≥1280px, container max)
- Extraire une **classe réutilisable** en composant React, jamais en `@apply` : `@apply` ne reste autorisé que dans `@layer base`, pour les resets HTML globaux (`*`, `body`, `html`) qu'aucun composant ne peut cibler
- Utiliser les **opacity modifiers** (`bg-black/50`, `text-foreground/80`) au lieu de `bg-opacity-*` / `text-opacity-*` (supprimés en v4)
- **Border radius via `--radius`** : modifier uniquement `--radius` dans `globals.css`, l'échelle sm/md/lg/xl en dérive
- **Curseurs posés une fois en `@layer base`** : preflight v4 retire le curseur des boutons et laisse le curseur texte hériter partout. `globals.css` pose les trois règles : `cursor-default` sur `body`, `cursor: text` sur `input` (hors case et radio), `textarea, [contenteditable]`, `cursor: pointer` sur les boutons, `select` et `summary` natifs, les items à rôle ARIA (`option`, `menuitem`, `menuitemcheckbox`, `menuitemradio`, hors `aria-disabled`) et les `label` qui enveloppent une case ou un radio. Un nouvel élément cliquable se couvre en ajoutant son rôle à cette liste
- **Retirer tout `cursor-default` ou `cursor-pointer` d'un composant livré par `add`** (`SelectItem`, `CommandItem`, items de `DropdownMenu`, menu de l'éditeur) : un utilitaire l'emporte sur `@layer base` et rend la flèche sur un item cliquable. Un `cursor-*` local ne reste légitime que sur un élément sans rôle ni bouton (ligne de table cliquable, zone de dépôt)
- **Scale typo H1/H2/H3 appliquée par `@layer base`** dans `globals.css` : ne pas répéter les classes de taille sur chaque heading. Override local pour les exceptions (`font-display` des cards marketing, `text-xs uppercase` des labels visuels). Garder `prose-h2:*` / `prose-h3:*` dans `MarkdownContent` (spécificité `.prose`)

## À éviter
- **`!important`**, suffixe `!` compris : corriger la cascade par `cn()` ou la structure du composant
- **`style={{}}`** hors valeur calculée à l'exécution (position, dimension variable)
- **CSS modules, styled-components, fichier CSS par composant** : tout le styling passe par Tailwind, `globals.css` ne recevant que tokens, styles de base et keyframes

## Gotchas
- **Exceptions admises aux interdits ci-dessus et aux couleurs par token** : fichiers livrés par un registry (valeurs d'origine, un `add --overwrite` les rétablirait) ; slots de `c15t`, qui demandent le suffixe `!` (VERSIONS.md) ; template OG (Satori ne résout ni variables CSS ni classes) ; `themeColor` du viewport en hex, lu hors du CSS ; largeur du rail admin par le `style` de `SidebarProvider`, seul moyen de poser `--sidebar-width` ; `transition: none !important` éphémère du store de thème ; `::view-transition-*` coupés en `!important` sous `prefers-reduced-motion`
- Pour la **config initiale** (`@import "tailwindcss"`, `@theme`, `@custom-variant dark`, PostCSS, breaking changes v3→v4) : voir `tailwind/setup.md`
- Pour la **palette de couleurs du projet** (tokens OKLCH, vert sauge `--primary`, dark/light variants) : voir `DESIGN.md` section Palette de Couleurs
- **Un conteneur qui défile rogne l'anneau de focus** des éléments collés à son bord : `overflow-y-auto` passe aussi l'axe horizontal en `auto` quand `overflow-hidden` coupe tout. Les 3px du `ring-3` disparaissent sans erreur (constaté le 2026-10-09 sur le formulaire d'action, la vue détail et les listes). Réserver la place au lieu de rétrécir le contenu :
  - **Dans une modale** : `DialogBody` (`ui/dialog.tsx`), qui défile jusqu'au bord de la modale (`-mx-4 px-4`). Les champs ne bougent pas
  - **Ailleurs** : marge négative compensée par un padding au moins égal à l'anneau (`-mx-1 px-1`, comme les colonnes du Pipeline)
  - **Ligne de table cliquable** : contour de focus en retrait (`focus-visible:-outline-offset-2`)

## Exemples
```typescript
// ✅ Token sémantique : suit le dark mode
<button className="bg-primary text-primary-foreground hover:bg-primary/90">Action</button>

// ❌ Couleur brute ou hex : ignore le dark mode
<button className="bg-green-600 text-[#ffffff]">Action</button>
```
