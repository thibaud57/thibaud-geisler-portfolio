import { describe, expect, it } from "vitest"

import {
  redactUploadTicket,
  scrubSentryEvent,
  scrubSentryLog,
  scrubSentrySpan,
} from "./sentry-scrub"

const TOKEN = "fictional-upload-ticket"

describe("scrubSentryEvent", () => {
  it("removes the email and IP address from the user object", () => {
    const event = {
      type: undefined,
      user: { id: "u1", email: "client@example.com", ip_address: "203.0.113.7" },
    }

    const result = scrubSentryEvent(event)

    expect(result.user).toEqual({ id: "u1" })
  })

  it("keeps the non-sensitive user properties", () => {
    const event = { type: undefined, user: { id: "u1", username: "alice" } }

    const result = scrubSentryEvent(event)

    expect(result.user).toEqual({ id: "u1", username: "alice" })
  })

  it("passes an event without a user object through without throwing", () => {
    const event = { type: undefined, message: "boom" }

    const result = scrubSentryEvent(event)

    expect(result).toEqual({ message: "boom" })
  })

  it("redacts a plain email in an exception message (e.g. an SMTP rejection)", () => {
    const event = {
      type: undefined,
      exception: {
        values: [{ type: "Error", value: "Recipient address rejected: visiteur@example.com" }],
      },
    }

    const result = scrubSentryEvent(event)

    expect(result.exception?.values?.[0]?.value).toBe(
      "Recipient address rejected: [email redacted]",
    )
  })

  it("redacts a plain email in event.message", () => {
    const event = { type: undefined, message: "Échec envoi à visiteur@example.com" }

    const result = scrubSentryEvent(event)

    expect(result.message).toBe("Échec envoi à [email redacted]")
  })

  it("redacts a whole email with a compound domain, leaving no TLD behind", () => {
    const event = { type: undefined, message: "rejet pour Camille.Fictif+tag@sub.example.com" }

    const result = scrubSentryEvent(event)

    expect(result.message).toBe("rejet pour [email redacted]")
  })

  it("leaves strings that only look like an email untouched", () => {
    const event = { type: undefined, message: "user@localhost npm@7 a@b 12@34 @handle" }

    const result = scrubSentryEvent(event)

    expect(result.message).toBe("user@localhost npm@7 a@b 12@34 @handle")
  })
})

describe("scrubSentryLog", () => {
  it("redacts an email from the log message", () => {
    const log = { level: "error" as const, message: "envoi refusé pour visiteur@example.com" }

    const result = scrubSentryLog(log)

    expect(result.message).toBe("envoi refusé pour [email redacted]")
  })

  it("redacts an email nested in the err object serialized by Pino", () => {
    const log = {
      level: "error" as const,
      message: "email:failed",
      attributes: {
        event: "email:failed",
        err: {
          type: "Error",
          message: "Recipient address rejected: visiteur@example.com",
          stack: "Error: Recipient address rejected: visiteur@example.com\n    at send",
        },
      },
    }

    const result = scrubSentryLog(log)

    const err = result.attributes?.["err"] as Record<string, string>
    expect(err["message"]).toBe("Recipient address rejected: [email redacted]")
    expect(err["stack"]).not.toContain("visiteur@example.com")
  })

  it("keeps non-sensitive attributes and non-string values", () => {
    const log = {
      level: "warn" as const,
      message: "rate_limit:exceeded",
      attributes: { retryAfterSeconds: 60, has_company: false, event: "rate_limit:exceeded" },
    }

    const result = scrubSentryLog(log)

    expect(result.attributes).toEqual({
      retryAfterSeconds: 60,
      has_company: false,
      event: "rate_limit:exceeded",
    })
  })

  it("removes the upload ticket from the message and the attributes", () => {
    const log = {
      level: "error" as const,
      message: `unhandled on /api/mcp/uploads/${TOKEN}`,
      attributes: { path: `/api/mcp/uploads/${TOKEN}` },
    }

    const result = scrubSentryLog(log)

    expect(JSON.stringify(result)).not.toContain(TOKEN)
  })
})

describe("redactUploadTicket", () => {
  it.each([
    [`/api/mcp/uploads/${TOKEN}`, "/api/mcp/uploads/[ticket]"],
    [`/api/mcp/uploads/${TOKEN}?retry=1`, "/api/mcp/uploads/[ticket]?retry=1"],
    [
      `https://www.example.com/api/mcp/uploads/${TOKEN}`,
      "https://www.example.com/api/mcp/uploads/[ticket]",
    ],
    [`PUT /api/mcp/uploads/${TOKEN} failed`, "PUT /api/mcp/uploads/[ticket] failed"],
  ])("replaces the ticket segment of %s", (text, expected) => {
    const result = redactUploadTicket(text)

    expect(result).toBe(expected)
  })

  it.each(["/api/mcp/portfolio", "/api/assets/branding/portrait.jpg", "/api/mcp/uploads/"])(
    "leaves %s unchanged",
    (path) => {
      const result = redactUploadTicket(path)

      expect(result).toBe(path)
    },
  )
})

describe("scrubSentryEvent, upload ticket", () => {
  it("removes the ticket from the request URL, breadcrumbs and exception messages", () => {
    const event = {
      type: undefined,
      request: { url: `https://www.example.com/api/mcp/uploads/${TOKEN}`, method: "PUT" },
      breadcrumbs: [{ category: "http", data: { url: `/api/mcp/uploads/${TOKEN}` } }],
      exception: { values: [{ type: "Error", value: `failed on /api/mcp/uploads/${TOKEN}` }] },
    }

    const result = scrubSentryEvent(event)

    expect(JSON.stringify(result)).not.toContain(TOKEN)
    expect(result.request?.url).toBe("https://www.example.com/api/mcp/uploads/[ticket]")
  })
})

class Fictional {
  constructor(readonly label: string) {}
}

describe("scrubSentryLog, non-plain objects", () => {
  it("keeps a Date, a Map and a class instance as they are while redacting a sibling ticket URL", () => {
    const date = new Date("2026-01-02T03:04:05.000Z")
    const map = new Map([["k", "v"]])
    const instance = new Fictional("fictional")
    const log = {
      level: "info" as const,
      message: "upload",
      attributes: { date, map, instance, url: `/api/mcp/uploads/${TOKEN}` },
    }

    const result = scrubSentryLog(log)

    expect(result.attributes?.["date"]).toBe(date)
    expect(result.attributes?.["map"]).toBe(map)
    expect(result.attributes?.["instance"]).toBe(instance)
    expect(result.attributes?.["url"]).toBe("/api/mcp/uploads/[ticket]")
  })
})

describe("scrubSentryEvent, non-plain objects", () => {
  it("keeps a Date nested in the extra data while redacting a ticket URL in the request", () => {
    const date = new Date("2026-01-02T03:04:05.000Z")
    const event = {
      type: undefined,
      extra: { when: date, instance: new Fictional("fictional") },
      request: { url: `/api/mcp/uploads/${TOKEN}` },
    }

    const result = scrubSentryEvent(event)

    expect(result.extra?.["when"]).toBe(date)
    expect(result.extra?.["instance"]).toBeInstanceOf(Fictional)
    expect(result.request?.url).toBe("/api/mcp/uploads/[ticket]")
  })
})

describe("scrubSentrySpan", () => {
  it("removes the ticket from the name and the attributes of a span", () => {
    const url = `https://www.example.com/api/mcp/uploads/${TOKEN}`
    const span = {
      trace_id: "t1",
      span_id: "s1",
      name: `PUT /api/mcp/uploads/${TOKEN}`,
      start_timestamp: 1,
      status: "ok" as const,
      is_segment: true,
      attributes: {
        "url.full": url,
        "http.target": `/api/mcp/uploads/${TOKEN}`,
        "http.status_code": 200,
      },
    }

    const result = scrubSentrySpan(span)

    expect(JSON.stringify(result)).not.toContain(TOKEN)
    expect(result.attributes["http.status_code"]).toBe(200)
  })
})
