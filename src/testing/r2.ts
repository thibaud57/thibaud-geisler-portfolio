import { createHash } from "node:crypto"
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  PutObjectCommand,
  S3ServiceException,
} from "@aws-sdk/client-s3"

interface StoredObject {
  readonly body: Uint8Array
  readonly contentType?: string
}

const md5Of = (bytes: Uint8Array, encoding: "hex" | "base64"): string =>
  createHash("md5").update(bytes).digest(encoding)

const etagOf = (bytes: Uint8Array): string => `"${md5Of(bytes, "hex")}"`

const refusal = (name: string, httpStatusCode: number): S3ServiceException =>
  new S3ServiceException({ name, $fault: "client", $metadata: { httpStatusCode } })

// Seule forme prise en charge : `bytes=<début>-<fin>`, fin incluse.
function rangeOf(bytes: Uint8Array, range: string | undefined): Uint8Array<ArrayBuffer> {
  if (range === undefined) return bytes.slice()
  const match = /^bytes=(\d+)-(\d+)$/.exec(range)
  if (!match) throw new Error(`fakeBucket : Range non pris en charge : ${range}`)
  const start = Number(match[1])
  if (start >= bytes.byteLength) throw refusal("InvalidRange", 416)
  return bytes.slice(start, Number(match[2]) + 1)
}

/** Bucket R2 en mémoire : `send` remplace celui d'un client S3 mocké. */
export function fakeBucket(initial: Record<string, Uint8Array> = {}) {
  const objects = new Map<string, StoredObject>(
    Object.entries(initial).map(([key, body]) => [key, { body }]),
  )
  const writes: string[] = []

  const list = ({ input }: ListObjectsV2Command) => ({
    Contents: [...objects]
      .filter(([key]) => key.startsWith(input.Prefix ?? ""))
      .map(([key, { body }]) => ({ Key: key, Size: body.byteLength })),
    IsTruncated: false,
  })

  const get = ({ input }: GetObjectCommand) => {
    const stored = objects.get(input.Key ?? "")
    if (!stored) {
      throw new NoSuchKey({ message: "NoSuchKey", $metadata: { httpStatusCode: 404 } })
    }
    const bytes = rangeOf(stored.body, input.Range)
    return {
      ContentLength: bytes.byteLength,
      ETag: etagOf(stored.body),
      Body: {
        transformToByteArray: () => Promise.resolve(bytes),
        transformToWebStream: () => new Blob([bytes]).stream(),
      },
    }
  }

  const put = ({ input }: PutObjectCommand) => {
    const { Key: key = "", Body: body, IfMatch: ifMatch, ContentMD5: contentMd5 } = input
    if (!(body instanceof Uint8Array)) throw new Error("fakeBucket : corps non pris en charge")
    const current = objects.get(key)
    if (ifMatch !== undefined && (!current || etagOf(current.body) !== ifMatch)) {
      throw refusal("PreconditionFailed", 412)
    }
    if (contentMd5 !== undefined && md5Of(body, "base64") !== contentMd5) {
      throw refusal("BadDigest", 400)
    }
    objects.set(key, {
      body: new Uint8Array(body),
      ...(input.ContentType !== undefined && { contentType: input.ContentType }),
    })
    writes.push(key)
    return {}
  }

  const remove = ({ input }: DeleteObjectCommand) => {
    objects.delete(input.Key ?? "")
    return {}
  }

  const answer = (command: unknown) => {
    if (command instanceof ListObjectsV2Command) return list(command)
    if (command instanceof GetObjectCommand) return get(command)
    if (command instanceof PutObjectCommand) return put(command)
    if (command instanceof DeleteObjectCommand) return remove(command)
    throw new Error("fakeBucket : commande non prise en charge")
  }

  // Par `then` : un refus rejette la promesse au lieu de lever à l'appel, comme le SDK.
  const send = (command: unknown): Promise<unknown> => Promise.resolve().then(() => answer(command))

  return { objects, writes, send }
}
