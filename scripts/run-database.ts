import { realpathSync } from "node:fs"
import { connect } from "node:net"

import type { Client } from "pg"

// node seul, sans tsx ni dépendance installée : il ne résout ni l'alias `@/` ni un nom sans extension
import {
  checkoutRunDatabase,
  createRunDatabase,
  dropRunDatabase,
  dropTestDatabases,
  onServer,
  requiredDatabaseUrl,
  runDatabaseUrl,
  runPort,
  testDatabasePrefix,
} from "../src/testing/test-database.ts"

import { failureReason } from "./failure-reason.mjs"

// Base et port de l'app d'un worktree isolé, lancé par just. L'adresse de la base se lit dans l'environnement,
// jamais en argument : une recette en échec affiche sa commande
// Chemin réel : sous Windows, `c:\` et `C:\` donneraient deux bases au même checkout
const checkout = realpathSync.native(process.cwd())
const port = (): number => Number(process.env["PORT"] ?? runPort(checkout))

async function onCheckoutDatabase(
  work: (admin: Client, name: string) => Promise<void>,
): Promise<string> {
  const { name, adminUrl } = checkoutRunDatabase(process.env, checkout)
  await onServer(adminUrl, (admin) => work(admin, name))
  return name
}

const isListening = (candidate: number): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = connect({ port: candidate, host: "localhost" })
    socket.once("connect", () => {
      socket.destroy()
      resolve(true)
    })
    socket.once("error", () => {
      resolve(false)
    })
  })

const ACTIONS = {
  url: () => {
    console.log(runDatabaseUrl(requiredDatabaseUrl(process.env), checkout))
  },
  port: () => {
    console.log(port())
  },
  create: async () => {
    const name = await onCheckoutDatabase(createRunDatabase)
    console.log(`Base ${name} prête`)
  },
  recreate: async () => {
    const name = await onCheckoutDatabase(async (admin, database) => {
      if (await isListening(port())) {
        throw new Error(`L'app répond sur le port ${port()} : just stop avant de recréer sa base`)
      }
      await dropRunDatabase(admin, database)
      await createRunDatabase(admin, database)
    })
    console.log(`Base ${name} recréée`)
  },
  drop: async () => {
    const name = await onCheckoutDatabase(async (admin, database) => {
      await dropTestDatabases(admin, testDatabasePrefix(database))
      await dropRunDatabase(admin, database)
    })
    console.log(`Base ${name} et ses bases de test retirées`)
  },
} as const

const isAction = (value: string): value is keyof typeof ACTIONS => Object.hasOwn(ACTIONS, value)

try {
  const action = process.argv[2] ?? ""
  if (!isAction(action)) {
    throw new Error(`Usage : run-database.ts ${Object.keys(ACTIONS).join("|")}`)
  }
  await ACTIONS[action]()
} catch (error) {
  console.error(failureReason(error))
  process.exitCode = 1
}
