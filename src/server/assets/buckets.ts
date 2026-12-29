import "server-only"
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3"

import { isAdminAssetKey, isGuardedAssetKey } from "@/lib/asset-keys"
import { adminR2, r2, R2_ADMIN_BUCKET, R2_BUCKET } from "@/lib/r2"
import { decryptPrivateFile, encryptPrivateFile } from "@/server/assets/private-files"

export function resolveBucket(key: string): { client: S3Client; bucket: string } {
  return isAdminAssetKey(key)
    ? { client: adminR2, bucket: R2_ADMIN_BUCKET }
    : { client: r2, bucket: R2_BUCKET }
}

export async function putAsset(key: string, body: Uint8Array, contentType: string): Promise<void> {
  const { client, bucket } = resolveBucket(key)
  const stored = isGuardedAssetKey(key)
    ? { body: encryptPrivateFile(key, body), contentType: "application/octet-stream" }
    : { body, contentType }
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: stored.body,
      ContentType: stored.contentType,
      ContentLength: stored.body.byteLength,
    }),
  )
}

export async function deleteAssetObject(key: string): Promise<void> {
  const { client, bucket } = resolveBucket(key)
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
}

export async function readAssetBytes(key: string): Promise<Uint8Array> {
  const { client, bucket } = resolveBucket(key)
  const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }))
  if (!object.Body) throw new Error(`Objet R2 sans corps : ${key}`)
  const bytes = await object.Body.transformToByteArray()
  return isGuardedAssetKey(key) ? decryptPrivateFile(key, bytes) : bytes
}
