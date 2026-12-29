import { beforeEach, describe, expect, it, vi } from "vitest"

import { MAX_FILE_BYTES } from "@/lib/file-limits"
import { flipped, pdfBytes } from "@/testing/files"
import { objectMatch } from "@/testing/matchers"
import { OTHER_FILES_KEY, TEST_FILES_KEY } from "@/testing/private-files"

import { decryptPrivateFile, encryptPrivateFile } from "./private-files"

const config = vi.hoisted(() => ({ PRIVATE_FILES_KEY: "" }))

vi.mock("@/env", () => ({ env: config }))

const OBJECT_KEY = "freelance/comptabilite/factures/exemple.pdf"

// Chiffré une fois pour toutes : les fichiers de production sont dans ce format.
const FROZEN = "VEdQRgEDAwMDAwMDAwMDAwMArudFdxlwdXBlZhmkETgusqMuNR9Y2OBWt3cKiQA="

// Marque et version (5 octets) puis nonce (12) précèdent le contenu chiffré.
const FIRST_CONTENT_BYTE = 17

type Tamper = (sealed: Uint8Array) => { objectKey: string; bytes: Uint8Array }

beforeEach(() => {
  config.PRIVATE_FILES_KEY = TEST_FILES_KEY
})

describe("private files", () => {
  it("gives back the original bytes", () => {
    const sealed = encryptPrivateFile(OBJECT_KEY, pdfBytes())

    const opened = decryptPrivateFile(OBJECT_KEY, sealed)

    expect(opened).toEqual(pdfBytes())
  })

  it("handles a file at the size cap", () => {
    const original = new Uint8Array(MAX_FILE_BYTES)

    const opened = decryptPrivateFile(OBJECT_KEY, encryptPrivateFile(OBJECT_KEY, original))

    // `toEqual` sur 32 Mio prend des dizaines de secondes.
    expect(Buffer.from(opened).equals(original)).toBe(true)
  })

  it("leaves nothing of the original readable and adds 33 bytes", () => {
    const original = pdfBytes()

    const sealed = Buffer.from(encryptPrivateFile(OBJECT_KEY, original))

    expect(sealed.subarray(0, 4).toString("ascii")).toBe("TGPF")
    expect(sealed.includes("%PDF")).toBe(false)
    expect(sealed.byteLength).toBe(original.byteLength + 33)
  })

  it("never encrypts the same file twice to the same bytes", () => {
    const first = encryptPrivateFile(OBJECT_KEY, pdfBytes())

    const second = encryptPrivateFile(OBJECT_KEY, pdfBytes())

    expect(second).not.toEqual(first)
  })

  it("opens a file written by an earlier version", () => {
    const sealed = Buffer.from(FROZEN, "base64")

    const opened = decryptPrivateFile(OBJECT_KEY, sealed)

    expect(opened).toEqual(pdfBytes())
  })

  it.each<[string, Tamper]>([
    [
      "a changed content byte",
      (sealed) => ({ objectKey: OBJECT_KEY, bytes: flipped(sealed, FIRST_CONTENT_BYTE) }),
    ],
    [
      "a changed tag byte",
      (sealed) => ({ objectKey: OBJECT_KEY, bytes: flipped(sealed, sealed.byteLength - 1) }),
    ],
    [
      "a file cut by 5 bytes",
      (sealed) => ({ objectKey: OBJECT_KEY, bytes: sealed.subarray(0, -5) }),
    ],
    [
      "a file reduced to the mark",
      (sealed) => ({ objectKey: OBJECT_KEY, bytes: sealed.subarray(0, 5) }),
    ],
    [
      "another object key",
      (sealed) => ({ objectKey: "freelance/comptabilite/achats/exemple.pdf", bytes: sealed }),
    ],
    [
      "another encryption key",
      (sealed) => {
        config.PRIVATE_FILES_KEY = OTHER_FILES_KEY
        return { objectKey: OBJECT_KEY, bytes: sealed }
      },
    ],
  ])("refuses %s as unreadable", (_case, tamper) => {
    const { objectKey, bytes } = tamper(encryptPrivateFile(OBJECT_KEY, pdfBytes()))

    const act = () => decryptPrivateFile(objectKey, bytes)

    expect(act).toThrow(objectMatch({ name: "PrivateFileError", reason: "unreadable" }))
  })

  it("keeps the cause of a failed verification", () => {
    const sealed = encryptPrivateFile(OBJECT_KEY, pdfBytes())

    const act = () => decryptPrivateFile(OBJECT_KEY, flipped(sealed, FIRST_CONTENT_BYTE))

    // `cause` n'est posée que si `final()` a échoué : le contrôle de longueur n'en a pas.
    expect(act).toThrow(objectMatch({ cause: expect.any(Error) as unknown }))
  })

  it("refuses a file in clear as not encrypted", () => {
    const act = () => decryptPrivateFile(OBJECT_KEY, pdfBytes())

    expect(act).toThrow(
      objectMatch({
        name: "PrivateFileError",
        reason: "not_encrypted",
        message: `Fichier privé not_encrypted : ${OBJECT_KEY}`,
      }),
    )
  })
})
