import "server-only"
import { GetObjectCommand, NoSuchKey, S3ServiceException, type S3Client } from "@aws-sdk/client-s3"
import { NextResponse } from "next/server"
import { z } from "zod"

import {
  ASSET_EXTENSION_ERROR_MESSAGE,
  type AssetExtension,
  assetExtensionOf,
} from "@/lib/asset-extensions"
import { ASSET_SEGMENT_PATTERN, isGuardedAssetKey } from "@/lib/asset-keys"
import { logger } from "@/lib/logger"
import { decryptPrivateFile } from "@/server/assets/private-files"
import { servingHeadersOf } from "@/server/file-serving"

const MAX_SEGMENTS = 5
// Limite R2 d'une clé d'objet : au-delà, R2 répond InvalidObjectName et la route tomberait en 500.
const MAX_KEY_LENGTH = 1024

const SegmentSchema = z.string().regex(ASSET_SEGMENT_PATTERN, "Segment invalide")

export const AssetPathSchema = z
  .array(SegmentSchema)
  .min(1)
  .max(MAX_SEGMENTS)
  .refine((segments) => segments.join("/").length <= MAX_KEY_LENGTH, {
    error: "Chemin trop long",
  })

export type ValidateAssetPathResult =
  | { ok: true; segments: string[]; joined: string; extension: AssetExtension }
  | { ok: false; error: string }

export function validateAssetPath(raw: readonly string[]): ValidateAssetPathResult {
  const parsed = AssetPathSchema.safeParse(raw)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Chemin invalide" }
  }
  const joined = parsed.data.join("/")
  const extension = assetExtensionOf(joined)
  if (extension === null) return { ok: false, error: ASSET_EXTENSION_ERROR_MESSAGE }
  return { ok: true, segments: parsed.data, joined, extension }
}

interface ServeAssetOptions {
  client: S3Client
  bucket: string
  cacheControl?: string
  routeLabel: string
  // Transmis à R2 seulement pour une clé fixe : une clé immuable ne se revalide pas.
  ifNoneMatch?: string | null
}

const NOT_MODIFIED = 304

// L'ETag et la longueur de R2 décrivent l'objet chiffré.
function openPrivateFile(key: string, encrypted: Uint8Array) {
  const content = decryptPrivateFile(key, encrypted)
  return { body: content, length: content.byteLength, etag: undefined }
}

// La garde d'auth et le choix du bucket restent dans chaque route : voir nextjs/assets.md.
export async function serveAsset(
  rawPath: readonly string[],
  options: ServeAssetOptions,
): Promise<Response> {
  const log = logger.child({ route: options.routeLabel })

  const validation = validateAssetPath(rawPath)
  if (!validation.ok) {
    log.warn({ event: "asset:invalid_path", raw: rawPath, error: validation.error })
    return NextResponse.json({ error: validation.error }, { status: 400 })
  }

  try {
    const object = await options.client.send(
      new GetObjectCommand({
        Bucket: options.bucket,
        Key: validation.joined,
        ...(options.ifNoneMatch && { IfNoneMatch: options.ifNoneMatch }),
      }),
    )

    if (!object.Body) {
      log.debug({ event: "asset:empty_body", path: validation.joined })
      return NextResponse.json({ error: "Not found" }, { status: 404 })
    }

    const payload = isGuardedAssetKey(validation.joined)
      ? openPrivateFile(validation.joined, await object.Body.transformToByteArray())
      : {
          body: object.Body.transformToWebStream(),
          length: object.ContentLength,
          etag: object.ETag,
        }

    return new Response(payload.body, {
      status: 200,
      headers: {
        ...servingHeadersOf(validation.extension),
        ...(payload.length !== undefined && { "Content-Length": String(payload.length) }),
        ...(payload.etag !== undefined && { ETag: payload.etag }),
        ...(options.cacheControl !== undefined && { "Cache-Control": options.cacheControl }),
      },
    })
  } catch (err) {
    // Le SDK remonte le 304 de R2 en exception : on l'identifie par sa classe et son statut.
    if (
      options.ifNoneMatch &&
      err instanceof S3ServiceException &&
      err.$metadata.httpStatusCode === NOT_MODIFIED
    ) {
      // L'ETag de R2, pas l'en-tête de la requête : `If-None-Match` peut être une liste, un validateur faible ou `*`.
      const etag = err.$response?.headers["etag"]
      return new Response(null, {
        status: NOT_MODIFIED,
        headers: {
          ...(etag && { ETag: etag }),
          ...(options.cacheControl !== undefined && { "Cache-Control": options.cacheControl }),
        },
      })
    }
    if (err instanceof NoSuchKey) {
      log.debug({ event: "asset:not_found", path: validation.joined })
      return NextResponse.json({ error: "Not found" }, { status: 404 })
    }
    log.error({ err, event: "asset:serve_failed", path: validation.joined })
    throw err
  }
}
