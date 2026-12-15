import "server-only"
import { createHash } from "node:crypto"

const HASH_LENGTH = 12

// Le hash du contenu dans le nom d'un fichier : le cache d'un an reste juste, et un même fichier retombe sur la même clé.
export const contentHash = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex").slice(0, HASH_LENGTH)
