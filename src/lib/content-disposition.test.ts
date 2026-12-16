import { describe, expect, it } from "vitest"

import { contentDispositionOf } from "./content-disposition"

describe("contentDispositionOf", () => {
  it("encodes an accented name per RFC 8187", () => {
    const header = contentDispositionOf("Relevé (juin)*.pdf")

    expect(header).toBe("attachment; filename*=UTF-8''Relev%C3%A9%20%28juin%29%2A.pdf")
  })
})
