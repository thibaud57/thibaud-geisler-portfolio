import "server-only"
import { createCipheriv, createDecipheriv, type DecipherGCM, randomBytes } from "node:crypto"

import { env } from "@/env"

// Format d'un fichier chiffré (ADR-029) : marque et version, nonce, contenu chiffré, tag.
const ALGORITHM = "aes-256-gcm"
const HEADER = Buffer.from("TGPF\u0001", "ascii")
const NONCE_BYTES = 12
const TAG_BYTES = 16

export const PRIVATE_FILE_HEADER_BYTES = HEADER.byteLength

export class PrivateFileError extends Error {
  override readonly name = "PrivateFileError"
  readonly reason: "not_encrypted" | "unreadable"

  constructor(reason: PrivateFileError["reason"], objectKey: string, options?: ErrorOptions) {
    super(`Fichier privé ${reason} : ${objectKey}`, options)
    this.reason = reason
  }
}

const encryptionKey = (): Buffer => Buffer.from(env.PRIVATE_FILES_KEY, "base64")

// La clé d'objet est authentifiée : un fichier recopié sous une autre clé ne s'ouvre pas.
const authenticatedData = (objectKey: string): Buffer =>
  Buffer.concat([HEADER, Buffer.from(objectKey, "utf8")])

// `Buffer.concat` peut rendre une vue sur le pool partagé de Node : la copie a son propre ArrayBuffer.
const joinBytes = (parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> =>
  new Uint8Array(Buffer.concat(parts))

function verifyTag(decipher: DecipherGCM, objectKey: string): Buffer {
  try {
    return decipher.final()
  } catch (cause) {
    throw new PrivateFileError("unreadable", objectKey, { cause })
  }
}

export const isEncryptedPrivateFile = (bytes: Uint8Array): boolean =>
  HEADER.equals(bytes.subarray(0, PRIVATE_FILE_HEADER_BYTES))

export function encryptPrivateFile(objectKey: string, bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const nonce = randomBytes(NONCE_BYTES)
  const cipher = createCipheriv(ALGORITHM, encryptionKey(), nonce)
  cipher.setAAD(authenticatedData(objectKey))
  return joinBytes([HEADER, nonce, cipher.update(bytes), cipher.final(), cipher.getAuthTag()])
}

export function decryptPrivateFile(objectKey: string, bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  if (!isEncryptedPrivateFile(bytes)) throw new PrivateFileError("not_encrypted", objectKey)

  const contentStart = PRIVATE_FILE_HEADER_BYTES + NONCE_BYTES
  const tagStart = bytes.byteLength - TAG_BYTES
  if (tagStart < contentStart) throw new PrivateFileError("unreadable", objectKey)

  const nonce = bytes.subarray(PRIVATE_FILE_HEADER_BYTES, contentStart)
  // Sans `authTagLength`, un tag raccourci serait accepté.
  const decipher = createDecipheriv(ALGORITHM, encryptionKey(), nonce, {
    authTagLength: TAG_BYTES,
  })
  decipher.setAAD(authenticatedData(objectKey))
  decipher.setAuthTag(bytes.subarray(tagStart))
  const content = decipher.update(bytes.subarray(contentStart, tagStart))

  // Rien ne sort avant `final()` : GCM n'authentifie qu'à la fin.
  return joinBytes([content, verifyTag(decipher, objectKey)])
}
