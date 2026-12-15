import { describe, expect, it } from "vitest"

import { contentHash } from "./content-hash"

describe("contentHash", () => {
  it("names the first twelve hex characters of the SHA-256 of the bytes", () => {
    const bytes = new TextEncoder().encode("abc")

    const hash = contentHash(bytes)

    expect(hash).toBe("ba7816bf8f01")
  })

  it("gives a Buffer and a Uint8Array of the same bytes the same hash", () => {
    const bytes = new Uint8Array([1, 2, 3])

    const hash = contentHash(Buffer.from(bytes))

    expect(hash).toBe(contentHash(bytes))
  })
})
