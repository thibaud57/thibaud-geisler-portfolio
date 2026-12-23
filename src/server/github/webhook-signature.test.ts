import { describe, expect, it } from "vitest"

import { isSignedByGithub } from "./webhook-signature"

// L'exemple de la documentation de GitHub, « Validating webhook deliveries ».
const SECRET = "It's a Secret to Everybody"
const SIGNATURE = "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17"

const bytes = (text: string) => new TextEncoder().encode(text)

describe("isSignedByGithub", () => {
  it("accepts the example GitHub documents", () => {
    expect(isSignedByGithub(bytes("Hello, World!"), SIGNATURE, SECRET)).toBe(true)
  })

  it("refuses a body changed by one byte", () => {
    expect(isSignedByGithub(bytes("Hello, World?"), SIGNATURE, SECRET)).toBe(false)
  })

  it("refuses the signature of another secret", () => {
    expect(isSignedByGithub(bytes("Hello, World!"), SIGNATURE, "another secret")).toBe(false)
  })

  it.each([null, "", "sha256=", "sha1=abc", "sha256=zz", SIGNATURE.slice(0, -2), `${SIGNATURE}00`])(
    "refuses the header %s",
    (header) => {
      expect(isSignedByGithub(bytes("Hello, World!"), header, SECRET)).toBe(false)
    },
  )
})
