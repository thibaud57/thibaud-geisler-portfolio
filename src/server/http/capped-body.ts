import "server-only"

type CappedBody =
  { readonly kind: "read"; readonly bytes: Uint8Array } | { readonly kind: "too_long" }

/** Lit un corps en flux et s'arrête au plafond : un corps trop long n'est jamais tamponné en entier. */
export async function readCappedBody(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<CappedBody> {
  if (body === null) return { kind: "read", bytes: new Uint8Array() }

  const reader = body.getReader()
  const bytes = new Uint8Array(maxBytes)
  let received = 0
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    if (received + chunk.value.length > maxBytes) {
      await reader.cancel()
      return { kind: "too_long" }
    }
    bytes.set(chunk.value, received)
    received += chunk.value.length
  }
  return { kind: "read", bytes: bytes.subarray(0, received) }
}
