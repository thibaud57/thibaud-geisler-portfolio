import "server-only"
import { createHash } from "node:crypto"
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3"

import { isGuardedAssetKey } from "@/lib/asset-keys"
import { logger } from "@/lib/logger"
import { resolveBucket } from "@/server/assets/buckets"
import {
  decryptPrivateFile,
  encryptPrivateFile,
  isEncryptedPrivateFile,
  PRIVATE_FILE_HEADER_BYTES,
} from "@/server/assets/private-files"
import { listAdminAssets } from "@/server/queries/assets"

// TODO: à retirer avec `finances/08-reprise-gel-notion-finances`, la production reprise.

const HEADER_RANGE = `bytes=0-${PRIVATE_FILE_HEADER_BYTES - 1}`

type Outcome = "encrypted" | "skipped" | "failed"

async function readObject(key: string, range?: string) {
  const { client, bucket } = resolveBucket(key)
  const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: range }))
  if (!object.Body) throw new Error(`Objet R2 sans corps : ${key}`)
  return { bytes: await object.Body.transformToByteArray(), etag: object.ETag }
}

// L'original n'est remplacé que d'un bloc, par une copie relue, s'il n'a pas changé depuis sa lecture.
async function encryptInPlace(key: string): Promise<Outcome> {
  const header = await readObject(key, HEADER_RANGE)
  if (isEncryptedPrivateFile(header.bytes)) return "skipped"

  const { bytes: original, etag } = await readObject(key)
  // Un autre démarrage a pu le chiffrer depuis la première lecture : deux couches le rendraient illisible.
  if (isEncryptedPrivateFile(original)) return "skipped"
  // Sans `ETag`, l'écriture ne serait pas conditionnelle.
  if (!etag) throw new Error(`Objet R2 sans ETag : ${key}`)
  const encrypted = encryptPrivateFile(key, original)
  if (Buffer.compare(decryptPrivateFile(key, encrypted), original) !== 0) {
    throw new Error(`Copie chiffrée différente de l'original : ${key}`)
  }

  const { client, bucket } = resolveBucket(key)
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: encrypted,
      ContentType: "application/octet-stream",
      ContentLength: encrypted.byteLength,
      // R2 refuse des octets abîmés en route.
      ContentMD5: createHash("md5").update(encrypted).digest("base64"),
      IfMatch: etag,
    }),
  )
  return "encrypted"
}

async function encryptOrReport(key: string): Promise<Outcome> {
  try {
    return await encryptInPlace(key)
  } catch (err) {
    logger.error({ err, event: "private_files:encryption_failed", key })
    return "failed"
  }
}

async function encryptEach(keys: readonly string[]): Promise<void> {
  const outcomes: Outcome[] = []
  // Un fichier à la fois, jamais en parallèle : chacun occupe plusieurs fois sa taille en mémoire.
  for (const key of keys) outcomes.push(await encryptOrReport(key))

  const encrypted = outcomes.filter((outcome) => outcome === "encrypted").length
  const failed = outcomes.filter((outcome) => outcome === "failed").length
  if (encrypted + failed === 0) return
  logger.info({ event: "private_files:encrypted", encrypted, failed })
}

/** Chiffre les fichiers privés déposés en clair. Ne rejette jamais : l'appelant ne l'attend pas. */
export async function encryptExistingFiles(): Promise<void> {
  try {
    const assets = await listAdminAssets("freelance/")
    // Un marqueur de dossier est vide : sa lecture par `Range` répondrait 416.
    const files = assets.filter(({ key, size }) => size > 0 && isGuardedAssetKey(key))
    await encryptEach(files.map(({ key }) => key))
  } catch (err) {
    logger.error({ err, event: "private_files:encryption_failed" })
  }
}
