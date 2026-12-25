---
paths:
  - "src/server/**/*.ts"
---

# Prisma 7 : verrous en SQL brut

## À faire
- Prendre le verrou par un **tagged template Prisma** (`tx.$queryRaw`, `tx.$executeRaw`) sur le client `tx` de la transaction de l'écriture qu'il protège : hors transaction, il tombe à la fin de sa propre instruction
- Poser le verrou en **premier ordre de la transaction** : les lectures qui suivent voient l'écriture du concurrent qui l'a précédé
- Sérialiser les écritures d'une ligne existante par **`SELECT … FOR UPDATE`**, puis relire la ligne dans la transaction : `lockRow` (`src/server/record-version.ts`) pour une fiche, dont les tables forment une liste fermée où une fiche qui rejoint la protection ajoute sa ligne, `lockPerson` (`src/server/crm/person-guards.ts`) pour une personne
- Sérialiser une décision qui ne porte pas sur une ligne existante par **`pg_advisory_xact_lock(hashtext(<clé>))`** : « y a-t-il un run actif ? » puis « créer le run » (`withLaunchLock` dans `src/server/agent-os/launch-lock.ts`). La clé nomme la cible (`launch:<scope>`)
- Qualifier le nom de table par son schema (`"freelance"."Company"`) : le SQL brut ne passe pas par les `@@schema` de Prisma

## À éviter
- `pg_advisory_lock` : verrou de session, il survit à la transaction sur la connexion du pool
- `$queryRawUnsafe` ou une valeur interpolée dans la chaîne SQL : les valeurs passent en paramètres du tagged template

## Exemples
```typescript
// ✅ Verrou de ligne, premier ordre de la transaction, table qualifiée
await prisma.$transaction(async (tx) => {
  await tx.$queryRaw`SELECT id FROM "freelance"."Item" WHERE id = ${id} FOR UPDATE`
  // lecture puis écriture ...
})

// ❌ Verrou hors transaction : relâché avant l'écriture
await prisma.$queryRaw`SELECT id FROM "freelance"."Item" WHERE id = ${id} FOR UPDATE`
await prisma.item.update({ ... })
```
