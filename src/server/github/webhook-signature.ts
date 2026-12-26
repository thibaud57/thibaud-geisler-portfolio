import "server-only"
import { createHmac, timingSafeEqual } from "node:crypto"

const SIGNATURE_HEADER = /^sha256=(?<digest>[0-9a-f]{64})$/

/** `header` : `X-Hub-Signature-256`. La signature porte sur les octets reçus, jamais sur un JSON reformé. */
export function isSignedByGithub(body: Uint8Array, header: string | null, secret: string): boolean {
  const digest = SIGNATURE_HEADER.exec(header ?? "")?.groups?.["digest"]
  if (digest === undefined) return false

  // Le motif garantit deux tampons de même longueur : `timingSafeEqual` lève sinon.
  const expected = createHmac("sha256", secret).update(body).digest()
  return timingSafeEqual(expected, Buffer.from(digest, "hex"))
}
