import * as Sentry from "@sentry/nextjs"
import type { Logger } from "pino"
import type { Instrumentation } from "next"

import { redactUploadTicket } from "./lib/sentry-scrub"

let unhandledErrorLogger: Logger | undefined

export async function register() {
  if (process.env["NEXT_RUNTIME"] === "nodejs") {
    // Sentry avant le logger : l'intégration Pino doit être active avant la première émission.
    await import("../sentry.server.config")
    const { logger } = await import("./lib/logger")

    // Untrack sur un child dédié, pas le singleton : untracker le logger global masquerait aussi
    // les vraies erreurs applicatives loggées ailleurs (ex. Server Actions). Sans untrack ici, le
    // `logger.error()` qui suit doublonnerait l'issue Sentry déjà capturée par `captureRequestError`,
    // via l'auto-capture Pino de `pinoIntegration`.
    unhandledErrorLogger = logger.child({})
    Sentry.pinoIntegration.untrackLogger(unhandledErrorLogger)

    const { encryptExistingFiles } = await import("./server/assets/encrypt-existing-files")
    // Sans await : le serveur répond pendant la reprise.
    void encryptExistingFiles()
  }

  if (process.env["NEXT_RUNTIME"] === "edge") await import("../sentry.edge.config")
}

// Sans ce hook, une erreur non gérée d'un rendu serveur sort en texte brut et échappe au
// filtre `"level":"error"` sur lequel repose l'investigation d'incident (PRODUCTION.md).
function logUnhandledError(err: unknown, path: string) {
  if (process.env["NEXT_RUNTIME"] !== "nodejs" || !unhandledErrorLogger) return

  unhandledErrorLogger.error({ err, event: "request:unhandled_error", path })
}

// Le chemin de la route de dépôt porte le jeton à usage unique : il ne sort ni en log ni vers Sentry.
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  const safeRequest = { ...request, path: redactUploadTicket(request.path) }
  Sentry.captureRequestError(error, safeRequest, context)
  logUnhandledError(error, safeRequest.path)
}
