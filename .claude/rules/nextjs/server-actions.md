---
paths:
  - "src/server/actions/**/*.ts"
---

# Next.js : Server Actions et mutations

## À faire
- Déclarer `'use server'` en haut du fichier pour un module d'actions, ou inline dans un Server Component pour une action locale
- Envelopper le corps de chaque action dans **`createActionLogger(action, handler)`** (`src/lib/server-utils.ts`) : il fournit `log` et `ip` puis pose l'instrumentation Sentry, aucune action ne peut l'oublier. La garde d'authentification, elle, se place avant (cf. `nextjs/server-actions-security.md`)
- Retourner un état typé consommé par `useActionState` (`{ ok, errors, message }`) plutôt que de throw : le formulaire affiche les erreurs sans perdre sa saisie
- Appeler `redirect()` **hors** de tout `try/catch`, ou appeler `unstable_rethrow(error)` en tête du `catch` : sinon `redirect()`, `notFound()`, `unauthorized()` sont avalés en silence
- Invalider par `revalidatePath(path)` (layout ou page entière) ou `revalidateTag(tag, profile)` (par tag)
- Privilégier `updateTag(tag)` (read-your-writes) quand l'auteur doit voir sa modification immédiatement
- Exporter l'état initial et les types qu'importe le client depuis un module voisin `<module>.types.ts` : un module `'use server'` n'exporte que des fonctions async, toute autre valeur casse le build
- Pour un domaine qui a sa couche `src/server/<domaine>/` (CRM), l'action ne fait qu'adapter (`FormData`, état du formulaire, `updateTag`) et appelle la fonction de domaine : ne jamais y réécrire la règle métier, les outils MCP appellent la même fonction
- Rendre l'erreur attendue du domaine en `DomainResult` et la traiter par `onDomainError` de `saveEntity` : il rend l'état du formulaire et décide aussi de l'invalidation (`invalidate: true` quand la cible a disparu)
- Ranger les helpers partagés par les actions, sans `'use server'`, dans `src/server/actions/_support/` : chaque export d'un module `'use server'` devient un endpoint public

## À éviter
- `revalidateTag(tag)` avec un seul argument : **déprécié** Next 16, signature `revalidateTag(tag, profile)` où profile est `'max'`, `'hours'`, `'days'` ou `{ expire: 0 }`
- Lire un champ à valeurs multiples par `Object.fromEntries(formData)` : il ne garde que la dernière valeur, passer par `formData.getAll` (`stringValues` de `server-utils.ts`)

## Gotchas
- **Le navigateur exécute les Server Actions une à la fois** : une lecture répétée ou lente écrite en action (polling, appel d'`agent-os`) retient derrière elle chaque enregistrement. La servir par un Route Handler `GET` lu par `fetch` (`nextjs/api-routes.md`)
- **React 19 réinitialise les champs non contrôlés d'un `<form action>` après l'action**, sans code à écrire. Changer la `key` ne sert qu'à remettre à zéro l'état des composants placés sous elle (champs contrôlés), un state du parent y survit. Ce reset natif efface aussi les contrôles Radix : d'où `useFormActionSubmit` (cf. `shadcn-ui/components.md`)
- `useActionState`, `useFormStatus`, `useOptimistic` côté client : voir `react/components.md`
- Authentification, rate limiting, fichiers et CSRF : voir `nextjs/server-actions-security.md`. Logging : `pino/usage.md`. Email : `nodemailer/sending.md`

## Exemples
```typescript
// ✅ Action enveloppée, validée, état structuré, redirect hors try/catch
'use server'
export async function submitForm(prev: FormState, formData: FormData): Promise<FormState> {
  return createActionLogger('submitForm', async ({ log }) => {
    const result = Schema.safeParse(Object.fromEntries(formData))
    if (!result.success) return { ok: false, errors: z.flattenError(result.error).fieldErrors, message: null }
    await save(result.data)
    log.info({ event: 'form:saved' })
    revalidatePath('/items')
    redirect('/items')
  })
}

// ❌ redirect dans un try/catch sans unstable_rethrow : avalé
try { redirect('/items') } catch (e) { return { error: 'Erreur' } }
```
