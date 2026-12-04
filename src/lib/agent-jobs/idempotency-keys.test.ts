import { createIdempotencyKeys } from "./idempotency-keys"

const sequentialKeys = () => {
  let count = 0
  return () => `key-${++count}`
}

describe("createIdempotencyKeys", () => {
  it("hands out the same key for a scope until it is forgotten", () => {
    const keys = createIdempotencyKeys(sequentialKeys())

    const first = keys.keyFor("company-1")
    const retry = keys.keyFor("company-1")

    expect(retry).toBe(first)
  })

  it("hands out a different key per scope", () => {
    const keys = createIdempotencyKeys(sequentialKeys())

    const first = keys.keyFor("company-1")
    const other = keys.keyFor("company-2")

    expect(other).not.toBe(first)
  })

  it("draws a new key once the scope is forgotten", () => {
    const keys = createIdempotencyKeys(sequentialKeys())
    const first = keys.keyFor("company-1")

    keys.forget("company-1")
    const next = keys.keyFor("company-1")

    expect(next).not.toBe(first)
  })

  it("keeps the other scopes when one is forgotten", () => {
    const keys = createIdempotencyKeys(sequentialKeys())
    const kept = keys.keyFor("company-2")
    keys.keyFor("company-1")

    keys.forget("company-1")

    expect(keys.keyFor("company-2")).toBe(kept)
  })
})
