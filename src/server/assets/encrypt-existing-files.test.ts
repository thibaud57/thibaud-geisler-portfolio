import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  r2: { send: vi.fn() },
  R2_BUCKET: "test-bucket",
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
vi.mock("@/lib/prisma", () => ({ prisma: {} }))
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), error: vi.fn() } }))

const config = vi.hoisted(() => ({ PRIVATE_FILES_KEY: "" }))

vi.mock("@/env", () => ({ env: config }))

vi.mock("./private-files", async (orig) => {
  const actual = await orig<typeof import("./private-files")>()
  return { ...actual, decryptPrivateFile: vi.fn(actual.decryptPrivateFile) }
})

import { logger } from "@/lib/logger"
import { icoBytes, pdfBytes, utf8 } from "@/testing/files"
import { objectMatch } from "@/testing/matchers"
import { OTHER_FILES_KEY, TEST_FILES_KEY } from "@/testing/private-files"
import { fakeBucket } from "@/testing/r2"
import { mockedAdminR2Send } from "@/testing/upload"

import { encryptExistingFiles } from "./encrypt-existing-files"
import { decryptPrivateFile, encryptPrivateFile } from "./private-files"

const PURCHASE = "freelance/comptabilite/achats/exemple.pdf"
const INVOICE = "freelance/comptabilite/factures/exemple.pdf"
const DOCUMENT = "freelance/missions/pieces/exemple.pdf"
const SEALED = "freelance/missions/pieces/scelle.pdf"
const LOGO = "freelance/crm/entreprises/acme/logo.png"

const sendAdmin = mockedAdminR2Send()

let bucket = fakeBucket()

// `before` joue ce qui arrive au bucket pendant la reprise, avant la réponse à la commande.
const meanwhile = (before: (command: unknown) => void) =>
  sendAdmin.mockImplementation(async (command) => {
    before(command)
    return bucket.send(command)
  })

const storedBytes = (key: string) => bucket.objects.get(key)?.body

const failureOf = (key: string) => objectMatch({ event: "private_files:encryption_failed", key })

beforeEach(() => {
  config.PRIVATE_FILES_KEY = TEST_FILES_KEY
  bucket = fakeBucket({ [PURCHASE]: pdfBytes(), [INVOICE]: pdfBytes(), [DOCUMENT]: pdfBytes() })
  sendAdmin.mockImplementation(bucket.send)
})

describe("encryptExistingFiles", () => {
  it("encrypts the files in clear and leaves the logos and the encrypted ones", async () => {
    const sealed = encryptPrivateFile(SEALED, pdfBytes())
    bucket.objects.set(SEALED, { body: sealed })
    bucket.objects.set(LOGO, { body: icoBytes() })

    await encryptExistingFiles()

    expect(bucket.writes).toEqual([PURCHASE, INVOICE, DOCUMENT])
    expect(
      bucket.writes.map((key) => decryptPrivateFile(key, storedBytes(key) ?? utf8(""))),
    ).toEqual([pdfBytes(), pdfBytes(), pdfBytes()])
    expect(bucket.objects.get(INVOICE)?.contentType).toBe("application/octet-stream")
    expect(storedBytes(SEALED)).toEqual(sealed)
    expect(storedBytes(LOGO)).toEqual(icoBytes())
    expect(logger.info).toHaveBeenCalledExactlyOnceWith({
      event: "private_files:encrypted",
      encrypted: 3,
      failed: 0,
    })
  })

  it("writes nothing on a second run", async () => {
    await encryptExistingFiles()
    bucket.writes.length = 0
    vi.mocked(logger.info).mockClear()

    await encryptExistingFiles()

    expect(bucket.writes).toEqual([])
    expect(logger.info).not.toHaveBeenCalled()
    expect(logger.error).not.toHaveBeenCalled()
  })

  it("goes on after a file that fails", async () => {
    meanwhile((command) => {
      if (command instanceof PutObjectCommand && command.input.Key === INVOICE) {
        throw new Error("AccessDenied")
      }
    })

    await encryptExistingFiles()

    expect(bucket.writes).toEqual([PURCHASE, DOCUMENT])
    expect(storedBytes(INVOICE)).toEqual(pdfBytes())
    expect(logger.error).toHaveBeenCalledExactlyOnceWith(failureOf(INVOICE))
    expect(logger.info).toHaveBeenCalledExactlyOnceWith({
      event: "private_files:encrypted",
      encrypted: 2,
      failed: 1,
    })
  })

  it("does not bring back a file deleted meanwhile", async () => {
    meanwhile((command) => {
      if (command instanceof PutObjectCommand && command.input.Key === INVOICE) {
        bucket.objects.delete(INVOICE)
      }
    })

    await encryptExistingFiles()

    expect(bucket.objects.has(INVOICE)).toBe(false)
    expect(logger.info).toHaveBeenCalledExactlyOnceWith(objectMatch({ failed: 1 }))
  })

  it("leaves the original in place when the bytes are damaged on the way", async () => {
    meanwhile((command) => {
      if (command instanceof PutObjectCommand && command.input.Key === INVOICE) {
        command.input.Body = utf8("octets abîmés")
      }
    })

    await encryptExistingFiles()

    expect(storedBytes(INVOICE)).toEqual(pdfBytes())
    expect(logger.error).toHaveBeenCalledExactlyOnceWith(failureOf(INVOICE))
  })

  it("writes nothing when the encrypted copy does not read back", async () => {
    vi.mocked(decryptPrivateFile).mockReturnValueOnce(utf8("autre contenu"))

    await encryptExistingFiles()

    expect(bucket.writes).toEqual([INVOICE, DOCUMENT])
    expect(storedBytes(PURCHASE)).toEqual(pdfBytes())
    expect(logger.error).toHaveBeenCalledExactlyOnceWith(failureOf(PURCHASE))
  })

  it("writes nothing when the file comes without an ETag", async () => {
    sendAdmin.mockImplementation(async (command) => {
      const answer = await bucket.send(command)
      const isWholeInvoice =
        command instanceof GetObjectCommand && command.input.Key === INVOICE && !command.input.Range
      return isWholeInvoice ? { ...(answer as object), ETag: undefined } : answer
    })

    await encryptExistingFiles()

    expect(bucket.writes).toEqual([PURCHASE, DOCUMENT])
    expect(logger.error).toHaveBeenCalledExactlyOnceWith(failureOf(INVOICE))
  })

  // Deux démarrages en parallèle sur le bucket de dev, commun à tous les worktrees.
  it("does not encrypt twice a file encrypted meanwhile", async () => {
    const sealed = encryptPrivateFile(INVOICE, pdfBytes())
    meanwhile((command) => {
      if (
        command instanceof GetObjectCommand &&
        command.input.Key === INVOICE &&
        !command.input.Range
      ) {
        bucket.objects.set(INVOICE, { body: sealed })
      }
    })

    await encryptExistingFiles()

    expect(storedBytes(INVOICE)).toEqual(sealed)
    expect(bucket.writes).toEqual([PURCHASE, DOCUMENT])
  })

  it("leaves a file encrypted with another key untouched", async () => {
    config.PRIVATE_FILES_KEY = OTHER_FILES_KEY
    const foreign = encryptPrivateFile(INVOICE, pdfBytes())
    config.PRIVATE_FILES_KEY = TEST_FILES_KEY
    bucket.objects.set(INVOICE, { body: foreign })

    await encryptExistingFiles()

    expect(storedBytes(INVOICE)).toEqual(foreign)
    expect(bucket.writes).toEqual([PURCHASE, DOCUMENT])
    expect(logger.error).not.toHaveBeenCalled()
  })

  it("ignores an empty folder marker", async () => {
    const marker = "freelance/missions/pieces/"
    bucket.objects.set(marker, { body: new Uint8Array() })

    await encryptExistingFiles()

    expect(storedBytes(marker)).toEqual(new Uint8Array())
    expect(logger.info).toHaveBeenCalledExactlyOnceWith(objectMatch({ encrypted: 3, failed: 0 }))
  })

  it("does not throw when the bucket is unreachable", async () => {
    sendAdmin.mockRejectedValue(new Error("unreachable"))

    const run = encryptExistingFiles()

    await expect(run).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      objectMatch({ event: "private_files:encryption_failed" }),
    )
    expect(logger.info).not.toHaveBeenCalled()
  })
})
