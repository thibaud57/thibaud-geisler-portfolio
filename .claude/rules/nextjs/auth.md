---
paths:
  - "src/lib/{auth*,get-current-user,admin-whitelist}.ts"
  - "src/app/admin/**/*.tsx"
  - "src/app/admin/**/route.ts"
  - "src/app/api/auth/**/*.ts"
---

# Next.js : authentification (Better Auth)

## À faire
- Utiliser Better Auth avec Google OAuth comme unique provider (version exacte : `docs/VERSIONS.md`), whitelist email single-user dans `databaseHooks.user.create.before`
- Laisser à Better Auth les attributs des cookies de session : il les pose `httpOnly` et `secure` en production (`advanced.useSecureCookies` force `secure`). Ne les surcharger que sur un besoin avéré, en gardant `SameSite: 'lax'` (cf. Gotchas)
- Fixer la session à 24 heures depuis la connexion, sans prolongation (`expiresIn`, `disableSessionRefresh: true`) : Better Auth ne renouvelle le cookie que depuis une Server Action ou un Route Handler, jamais depuis le rendu d'une page, une session prolongée à l'usage aurait une durée imprévisible
- Centraliser la vérification de session dans `getCurrentUser()`, enveloppé dans `cache()` de React : layout protégé et page l'appellent dans le même rendu, la session n'est lue qu'une fois
- Protéger `admin/` par un layout protégé qui appelle `getCurrentUser()` en plus du proxy, **et** rappeler `getCurrentUser()` dans chaque page du groupe comme en tête de chaque Server Action (cf. Gotchas)
- Placer `nextCookies()` en **dernier** plugin de la config Better Auth : il gère les `Set-Cookie` des Server Actions
- Activer `experimental: { authInterrupts: true }` pour `unauthorized()` et son fichier `unauthorized.tsx`
- Tainter dans `getCurrentUser()` l'objet `user` (`experimental_taintObjectReference`) et les tokens (`experimental_taintUniqueValue`) : aucune fuite vers un Client Component (Taint API : `nextjs/server-client-components.md`)

## À éviter
- Valider la session en base dans `proxy.ts` : il ne teste que la présence du cookie (cf. `nextjs/proxy.md`)
- Passer `user` complet en prop à un Client Component : choisir les champs exposables (`name`, `email`), jamais les tokens

## Gotchas
- Better Auth + Next 16 : `use cache` + `getServerSession` = extraire les cookies avant le scope cache et les passer en argument (Issue #5584, contrainte Next.js pas bug Better Auth)
- Better Auth + Prisma 7 : l'erreur P1010 « User was denied access » vient d'une `DATABASE_URL` non chargée (voir `prisma/client-setup.md`)
- Refus dans un `databaseHooks` pendant le callback OAuth : lever `APIError` avec un `code` dans le body, sinon le callback relance l'erreur en 403 JSON au lieu de rediriger vers `onAPIError.errorURL` (`docs/knowledges/better-auth.md` § Hooks de base de données)
- `advanced.ipAddress.disableIpTracking` coupe aussi le rate limiting natif : pour ne pas persister l'IP, la retirer dans `databaseHooks.session.create.before` (`docs/knowledges/better-auth.md` § Hooks de base de données)
- **Un layout protégé ne protège pas le contenu de ses pages** : Next rend page et layout en parallèle et sérialise le payload RSC de la page même quand le layout lève `unauthorized()`. Un cookie forgé, qui passe le proxy, reçoit alors le contenu. Chaque page appelle `getCurrentUser()` avant de lire ou rendre quoi que ce soit
- **Chaque segment protégé porte son `loading.tsx`**, une ligne qui réexporte celui de `(protected)/` : `getCurrentUser()` lit les en-têtes, donc rend la page dynamique et sans frontière `<Suspense>` propre au segment Next lève « encountered uncached data during prerendering ». Celui du layout partagé ne couvre pas les segments imbriqués, qu'une navigation entre pages sœurs ne traverse pas. L'erreur n'apparaît qu'en dev sous session valide
- La whitelist de `databaseHooks.user.create.before` ne s'exécute qu'à la création du compte : `getCurrentUser()` revérifie `isAdminEmail` sur chaque session, sinon un compte créé avant un changement d'`ADMIN_EMAIL` garde l'accès
- `SameSite: 'strict'` bloque aussi les navigations top-level cross-site (liens entrants) : garder `'lax'`
- **Monter Next dès qu'une release de sécurité sort** : plusieurs bypass du proxy (sévérité High), corrigés en mai et juillet 2026, n'avaient pas d'autre mitigation complète que le patch. Next annonce ces releases environ une fois par mois sur son blog

## Exemples
```typescript
// ✅ Helper de session : lu une fois par rendu, objet tainté
export const getCurrentUser = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) unauthorized()
  experimental_taintObjectReference('No session leak to client', session)
  return session.user
})

// ✅ nextCookies() toujours en dernier
plugins: [otherPlugin(), nextCookies()]

// ❌ Session entière passée à un Client Component
<ClientComponent user={session.user} />
```
