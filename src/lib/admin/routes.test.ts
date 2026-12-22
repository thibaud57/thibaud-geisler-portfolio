import { describe, expect, it } from "vitest"

import { engagementNoteIdSchema, opportunityIdSchema } from "@/lib/ids"

import {
  engagementJournalEditPath,
  engagementNotePath,
  engagementPagePath,
  isAdminPath,
  requiresSession,
} from "./routes"

describe("engagement paths", () => {
  it("builds the page path of an engagement", () => {
    const id = opportunityIdSchema.parse("0193c0de-0000-7000-8000-000000000002")

    const path = engagementPagePath(id)

    expect(path).toBe("/admin/historique/0193c0de-0000-7000-8000-000000000002")
  })

  it("builds the journal edit path of an engagement", () => {
    const id = opportunityIdSchema.parse("0193c0de-0000-7000-8000-000000000002")

    const path = engagementJournalEditPath(id)

    expect(path).toBe("/admin/historique/0193c0de-0000-7000-8000-000000000002/modifier")
  })

  it("builds the redirect path of an engagement note", () => {
    const id = engagementNoteIdSchema.parse("0193c0de-0000-7000-8000-000000000003")

    const path = engagementNotePath(id)

    expect(path).toBe("/admin/historique/note/0193c0de-0000-7000-8000-000000000003")
  })
})

describe("isAdminPath", () => {
  it.each(["/admin", "/admin/projets", "/admin/login"])(
    "recognizes %j as part of the admin space",
    (pathname) => {
      const result = isAdminPath(pathname)

      expect(result).toBe(true)
    },
  )

  it.each(["/administration", "/adminx", "/", "/fr/projets", "/fr/admin"])(
    "does not recognize %j as part of the admin space",
    (pathname) => {
      const result = isAdminPath(pathname)

      expect(result).toBe(false)
    },
  )
})

describe("requiresSession", () => {
  it.each(["/admin", "/admin/projets"])("requires a session for %j", (pathname) => {
    const result = requiresSession(pathname)

    expect(result).toBe(true)
  })

  it.each(["/admin/login", "/api/auth/callback/google"])(
    "exempts %j from the session check",
    (pathname) => {
      const result = requiresSession(pathname)

      expect(result).toBe(false)
    },
  )
})
