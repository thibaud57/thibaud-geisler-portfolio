import "server-only"
import {
  DeleteObjectCommand,
  GetObjectCommand,
  type GetObjectCommandOutput,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3"

import { isAdminAssetKey } from "@/lib/asset-keys"
import { adminR2, r2, R2_ADMIN_BUCKET, R2_BUCKET } from "@/lib/r2"

export function resolveBucket(key: string): { client: S3Client; bucket: string } {
  return isAdminAssetKey(key)
    ? { client: adminR2, bucket: R2_ADMIN_BUCKET }
    : { client: r2, bucket: R2_BUCKET }
}

export async function putAsset(key: string, body: Uint8Array, contentType: string): Promise<void> {
  const { client, bucket } = resolveBucket(key)
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      ContentLength: body.byteLength,
    }),
  )
}

export async function deleteAssetObject(key: string): Promise<void> {
  const { client, bucket } = resolveBucket(key)
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
}

export function getAssetObject(key: string): Promise<GetObjectCommandOutput> {
  const { client, bucket } = resolveBucket(key)
  return client.send(new GetObjectCommand({ Bucket: bucket, Key: key }))
}
