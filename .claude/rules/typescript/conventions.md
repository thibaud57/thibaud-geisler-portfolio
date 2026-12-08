---
paths:
  - "src/**/*.{ts,tsx}"
  - "__mocks__/**/*.ts"
  - "scripts/**/*.ts"
  - "*.config.ts"
  - "vitest.setup.ts"
---

# TypeScript : types et imports

## À faire
- Dériver les types de leur source (`typeof` d'une constante, types exportés par Prisma, `z.infer`), jamais un type dupliqué à la main à côté
- Importer les types Prisma via **`@/generated/prisma/client`** (Prisma 7, plus `@prisma/client`) et utiliser **`Prisma.<Model>GetPayload<T>`** pour typer un résultat avec relations incluses
- Importer un enum Prisma **en valeur** (`z.enum(TagKind)`, une itération) depuis **`@/generated/prisma/browser`** dès que le module est atteignable côté client : c'est le cas des schémas Zod partagés, que la Server Action et le formulaire consomment tous deux. `@/generated/prisma/client` embarque le runtime Node et ne passe pas dans un bundle navigateur. Un `import type` reste sur `client` quelle que soit la couche : TypeScript l'efface à la compilation, il n'atteint jamais le bundle
- Utiliser l'alias **`@/*`** pour tous les imports : jamais de chemins relatifs de plus de 2 niveaux (`../../../lib/foo` → `@/lib/foo`)

## Exemples
```typescript
// ✅ Import Prisma v7 + type avec relations
import type { Prisma } from '@/generated/prisma/client'

type OrderWithItems = Prisma.OrderGetPayload<{
  include: { items: true }
}>

// ❌ Ancien chemin v6
import type { Prisma } from '@prisma/client'
```
