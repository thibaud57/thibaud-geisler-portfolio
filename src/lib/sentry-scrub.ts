import type { ErrorEvent, init, Log } from "@sentry/nextjs"

// Sentry 11 collecte tout quand `dataCollection` est absent (IP, cookies, corps de requête,
// variables locales, paramètres des requêtes Prisma) : chaque catégorie est fermée explicitement.
export const SENTRY_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  genAI: { inputs: false, outputs: false },
  graphQL: { document: false, variables: false },
} satisfies NonNullable<Parameters<typeof init>[0]["dataCollection"]>

// Les sous-domaines sont consommés avant le TLD, sinon un domaine composé
// (`exemple.co.uk`) ne serait masqué que jusqu'au premier point.
const EMAIL_PATTERN = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi

function redactEmails(value: string): string {
  return value.replace(EMAIL_PATTERN, "[email redacted]")
}

// Un rejet SMTP embarque souvent l'adresse du destinataire dans son message d'erreur
// (ex: contact.ts capture les erreurs de transporter.sendMail) : ce n'est jamais dans
// event.user, donc le scrub sur user seul laisserait fuiter cet email.
function redactExceptionMessages(event: ErrorEvent): ErrorEvent {
  if (!event.exception?.values) return event

  return {
    ...event,
    exception: {
      ...event.exception,
      values: event.exception.values.map((value) =>
        value.value ? { ...value, value: redactEmails(value.value) } : value,
      ),
    },
  }
}

function dropUserIdentity(event: ErrorEvent): ErrorEvent {
  if (!event.user) return event
  const { email, ip_address, ...safeUser } = event.user
  return { ...event, user: safeUser }
}

function redactMessage(event: ErrorEvent): ErrorEvent {
  return event.message ? { ...event, message: redactEmails(event.message) } : event
}

// Le jeton de l'adresse de dépôt (`PUT /api/mcp/uploads/<jeton>`) est le seul justificatif de la route :
// toute URL ou chemin qui le porte (log, requête, breadcrumb, span, message d'erreur) le masque.
const UPLOAD_TICKET_PATTERN = /(\/api\/mcp\/uploads\/)[^/?#\s"']+/g

export function redactUploadTicket(text: string): string {
  return text.replace(UPLOAD_TICKET_PATTERN, "$1[ticket]")
}

function isPlainObject(value: object): value is Record<string, unknown> {
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

// Seuls les tableaux et les objets simples sont parcourus : reconstruire une `Date`, une `Map`
// ou une instance de classe en objet simple en perdrait le contenu.
function mapStrings(value: unknown, transform: (text: string) => string): unknown {
  if (typeof value === "string") return transform(value)
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, transform))
  if (value && typeof value === "object" && isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [key, mapStrings(nested, transform)]),
    )
  }
  return value
}

// Un event ou un span est un objet JSON : l'URL peut se trouver dans `request`, les breadcrumbs,
// les attributs d'un span, ou le texte d'une erreur, sans position fixe.
function redactUploadTickets<T extends object>(event: T): T {
  return mapStrings(event, redactUploadTicket) as T
}

// Le SDK 11 envoie des spans en flux par défaut : `beforeSendTransaction` n'a plus d'effet dans ce mode.
type StreamedSpan = Parameters<NonNullable<Parameters<typeof init>[0]["beforeSendSpan"]>>[0]

export function scrubSentryEvent(event: ErrorEvent): ErrorEvent {
  return redactUploadTickets(redactExceptionMessages(redactMessage(dropUserIdentity(event))))
}

export function scrubSentrySpan(span: StreamedSpan): StreamedSpan {
  return redactUploadTickets(span)
}

function redactDeep(value: unknown): unknown {
  return mapStrings(value, (text) => redactUploadTicket(redactEmails(text)))
}

// `pinoIntegration` alimente deux pipelines : les issues (filtrées par `beforeSend`) et les
// logs Sentry, qui ne passent que par `beforeSendLog`. Sans ce second filtre, l'objet Pino
// complet — `err` sérialisé compris — partirait en clair alors que l'issue correspondante
// est masquée.
export function scrubSentryLog(log: Log): Log {
  const message = redactUploadTicket(redactEmails(log.message)) as Log["message"]

  if (!log.attributes) return { ...log, message }

  return { ...log, message, attributes: redactDeep(log.attributes) as Log["attributes"] }
}
