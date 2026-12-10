---
title: "Zod : Validation & Inference"
version: "4.6.7"
description: "Référence technique pour Zod v4 : schémas, safeParse, inference TS et intégration Server Actions."
date: "2026-12-10"
keywords: ["zod", "validation", "typescript", "server-action", "form"]
scope: ["docs"]
technologies: ["TypeScript", "Next.js", "React"]
---

# Description

`Zod` est une librairie de validation de schémas TypeScript-first. Utilisée dans le portfolio comme source unique de vérité pour la validation des Server Actions (formulaire contact), la validation des variables d'environnement, et éventuellement celle des payloads API post-MVP. La v4 apporte un gain de performance massif (14x string, 7x array) et déplace les validateurs de format string en top-level (`z.email()`, `z.url()` au lieu de `z.string().email()`).

La 4.6 (9 septembre 2026) ajoute `.validate()`, qui teste la validité sans construire de `ZodError`, `z.iban()`, et `z.withParser()` pour les environnements qui refusent `new Function`. Elle corrige aussi une rétention mémoire des schémas récursifs apparue en 4.5. La 4.6.3 retire le schéma autonome `z.properties()` introduit en 4.6.0 : `z.properties()` redevient un check (`.check(z.properties({ ... }))`), et la méthode `z.instanceof(Cls).properties({ ... })` reste ([release v4.6.3](https://github.com/colinhacks/zod/releases/tag/v4.6.3), types de `zod` 4.6.7 relus le 2026-11-10).

---

# Concepts Clés

## Schéma et inference de types

### Description

Définir un schéma Zod fournit à la fois un validateur runtime et un type TypeScript via `z.infer`. Pattern canonique : déclarer le schéma une fois au niveau module, en dériver le type, et le réutiliser partout. Source unique de vérité pour les formes de données.

### Exemple

```ts
// src/lib/schemas/contact.ts
import { z } from 'zod'

export const contactSchema = z.object({
  name: z.string().min(1, 'Nom requis').max(100),
  email: z.email('Email invalide'),
  message: z.string().min(10, 'Message trop court').max(5000),
})

export type ContactInput = z.infer<typeof contactSchema>
```

### Points Importants

- Déclarer les schémas au niveau module, pas dans une fonction
- `z.infer<typeof Schema>` extrait le type TypeScript
- `z.input` et `z.output` distinguent avant/après transformation
- Les schémas sont réutilisables client et serveur

---

## safeParse et gestion d'erreurs

### Description

`safeParse` retourne une union discriminée `{ success: true, data } | { success: false, error }` au lieu de lever une exception. À privilégier dans les Server Actions pour un contrôle fin du flot d'erreurs, avec `z.flattenError(error).fieldErrors` pour obtenir un objet prêt à afficher côté formulaire.

### Exemple

```ts
// src/server/actions/contact.ts
'use server'
import { z } from 'zod'
import { contactSchema } from '@/lib/schemas/contact'
import { transporter } from '@/lib/mailer'

export async function submitContact(_prev: unknown, formData: FormData) {
  const result = contactSchema.safeParse(Object.fromEntries(formData))

  if (!result.success) {
    return { errors: z.flattenError(result.error).fieldErrors }
  }

  await transporter.sendMail({
    from: process.env.SMTP_FROM,
    to: process.env.MAIL_TO,
    replyTo: result.data.email,
    subject: `Contact portfolio : ${result.data.name}`,
    text: result.data.message,
  })

  return { success: true }
}
```

### Points Importants

- Préférer `safeParse` à `parse` pour éviter try/catch dans les Server Actions
- `z.flattenError(error).fieldErrors` renvoie `{ champ: string[] }`, utilisable tel quel dans l'UI. La méthode `error.flatten()` est dépréciée, et `@typescript-eslint/no-deprecated` fait échouer le lint du projet
- Le type de `result.data` est automatiquement typé après narrowing
- `safeParseAsync` pour les schémas contenant des refinements asynchrones

---

## Validators top-level (v4)

### Description

En v4, les validateurs de format string sont promus en schémas indépendants top-level. `z.string().email()` devient `z.email()`, plus tree-shakable et plus rapide. Attention : `z.uuid()` en v4 applique RFC 4122 strict, utiliser `z.guid()` pour l'équivalent v3.

### Exemple

```ts
const contactSchema = z.object({
  email: z.email(),              // ex z.string().email()
  website: z.url().optional(),
  userId: z.uuid(),              // RFC 4122 strict
  avatarUrl: z.url().optional(),
  createdAt: z.iso.datetime(),
})
```

### Points Importants

- `z.email()`, `z.url()`, `z.uuid()`, `z.iso.datetime()` remplacent les formes chaînées
- `z.uuid()` ≠ `z.string().uuid()` v3 : version stricte, utiliser `z.guid()` si besoin
- Les anciennes formes chaînées sont dépréciées mais encore fonctionnelles en v4
- Meilleur tree-shaking : seuls les validateurs utilisés sont bundlés

---

## Validation des variables d'environnement

### Description

Pattern fail-fast : valider `process.env` au démarrage de l'application pour détecter immédiatement les variables manquantes ou invalides. Évite les erreurs tardives en production quand une variable est mal configurée.

### Exemple

```ts
// src/env.ts
import { createEnv } from '@t3-oss/env-nextjs'
import { z } from 'zod'

export const env = createEnv({
  server: {
    DATABASE_URL: z.url(),
    SMTP_HOST: z.string().min(1),
    SMTP_PORT: z.coerce.number().int().positive(),
    MAIL_TO: z.email(),
    IP_HASH_SALT: z.string().min(16),
  },
  client: {
    NEXT_PUBLIC_SITE_URL: z.url(),
  },
  runtimeEnv: { /* mapping explicite vers process.env */ },
  skipValidation: process.env.SKIP_ENV_VALIDATION === 'true',
})
```

### Points Importants

- `z.coerce.number()` convertit les strings en nombres (toutes les env vars sont des strings)
- `@t3-oss/env-nextjs` sépare `server` et `client` : une variable serveur importée depuis un Client Component échoue au build
- Validation fail-fast au boot, contournée par `SKIP_ENV_VALIDATION=true` pour le build CI/Docker et Vitest

---

## Refinements et transformations

### Description

`.refine()` ajoute une validation custom mono-champ, `.superRefine()` gère les validations cross-champs ou multi-erreurs. `.transform()` convertit la donnée après validation (trim, lowercase, parse JSON). `z.input` et `z.output` permettent de typer séparément l'entrée et la sortie.

### Exemple

```ts
const EmailSchema = z
  .email()
  .transform((v) => v.toLowerCase().trim())

const PasswordSchema = z
  .object({
    password: z.string().min(8),
    confirm: z.string(),
  })
  .superRefine((data, ctx) => {
    if (data.password !== data.confirm) {
      ctx.addIssue({
        path: ['confirm'],
        code: 'custom',
        message: 'Les mots de passe ne correspondent pas',
      })
    }
  })

type EmailInput = z.input<typeof EmailSchema>   // string
type EmailOutput = z.output<typeof EmailSchema> // string (lowercased)
```

### Points Importants

- `.refine()` pour validation simple, `.superRefine()` pour logique cross-champ
- `.transform()` modifie la donnée, `.refine()` valide uniquement
- `z.input` = avant transformation, `z.output` = après transformation
- `z.infer` est un alias de `z.output`
- Le message d'un `.refine()` se passe par `{ error: "..." }` : `{ message }` est déprécié en Zod 4 et `@typescript-eslint/no-deprecated` fait échouer le lint (constaté le 2026-12-10 avec `typescript-eslint` 8.74.0)

---

## Codecs

### Description

`z.codec(entrée, sortie, { decode, encode })` relie deux schémas par une conversion aller-retour typée (ex. un jour `YYYY-MM-DD` et une `Date`). `parse` applique `decode`, `z.encode` applique `encode` pour resérialiser. Un `.transform()` n'a pas de retour : le codec convient quand la valeur doit ressortir sous sa forme d'entrée. L'usage dans les outils MCP est dans `.claude/rules/modelcontextprotocol-server/input-schema.md`.

### Exemple

```ts
const DayCodec = z.codec(z.iso.date(), z.date(), {
  decode: (day) => new Date(`${day}T00:00:00Z`),
  encode: (date) => date.toISOString().slice(0, 10),
})

DayCodec.parse('2026-02-03')                 // Date
z.encode(DayCodec, new Date('2026-02-03'))   // '2026-02-03'

z.toJSONSchema(DayCodec, { io: 'input' })    // { type: 'string', format: 'date', pattern: … }
z.toJSONSchema(DayCodec)                     // lève : Date cannot be represented in JSON Schema
```

### Points Importants

- `z.toJSONSchema(schema, { io: "input" })` rend le côté entrée du codec (une chaîne `format: date`) ; le côté sortie `Date` n'est pas représentable et lève « Date cannot be represented in JSON Schema »
- Un `.describe()` posé sur le codec place `description` en tête de l'objet JSON Schema ; posé sur le schéma d'entrée, il garde l'ordre des clés
- Un schéma qui contient un codec perd son `default` dans le JSON Schema d'entrée : `prefault` le garde
- Sources : [zod.dev/codecs](https://zod.dev/codecs) et [zod.dev/json-schema](https://zod.dev/json-schema), comportements vérifiés en local sur Zod 4.6.7 le 2026-11-10

---

# Bonnes Pratiques

## ✅ Recommandations

- Déclarer les schémas au niveau module et dériver les types via `z.infer`
- Partager les schémas entre client et serveur dans `src/lib/schemas/`
- Utiliser `safeParse` dans les Server Actions, `parse` au démarrage pour les env vars
- Préférer les validators top-level v4 (`z.email()`, `z.url()`)
- Utiliser `z.flattenError(error).fieldErrors` pour alimenter l'UI de formulaire
- `z.coerce.number()` pour convertir les valeurs `FormData` ou env vars

## ❌ Anti-Patterns

- Ne pas dupliquer les types à la main : toujours passer par `z.infer`
- Ne pas utiliser `parse` dans une Server Action (exception non gérée propre)
- Ne pas valider uniquement côté client : toujours revalider côté serveur
- Ne pas utiliser `z.any()` ou `z.unknown()` pour contourner la validation
- Ne pas mélanger `z.uuid()` v4 (strict RFC 4122) et l'ancien `z.string().uuid()` sans vérification

---

# 🔗 Ressources

## Documentation Officielle

- [Zod : Documentation](https://zod.dev/)
- [Zod v4 : Changelog](https://zod.dev/v4)
- [Basic usage](https://zod.dev/basics)
- [Zod 4.6](https://zod.dev/blog/zod-4-6)
- [Codecs](https://zod.dev/codecs)
- [JSON Schema](https://zod.dev/json-schema)

## Ressources Complémentaires

- [Zod + Next.js Server Actions, freeCodeCamp](https://www.freecodecamp.org/news/handling-forms-nextjs-server-actions-zod/)
- [Migrating to Zod 4](https://dev.to/pockit_tools/migrating-to-zod-4-the-complete-guide-to-breaking-changes-performance-gains-and-new-features-3ll0)
