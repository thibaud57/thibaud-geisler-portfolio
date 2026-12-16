import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3"
import sharp from "sharp"
import { vi, type Mock } from "vitest"

import { adminR2, r2 } from "@/lib/r2"
import type { UploadTarget } from "@/server/mcp/upload/targets"
import { prisma } from "@/testing/prisma"

// Adossé à un ArrayBuffer : seul un tel corps est un `BodyInit`.
export type Bytes = Uint8Array<ArrayBuffer>

// `S3Client.send` est surchargé (callback ou promesse) : le test n'en utilise que la forme promesse.
// Le `vi.mock("@/lib/r2", ...)` reste dans chaque fichier de test.
export const mockedR2Send = () =>
  // eslint-disable-next-line @typescript-eslint/unbound-method -- `r2.send` est un mock `vi.fn()`, jamais appelé avec un `this`
  vi.mocked(r2.send) as unknown as Mock<
    (command: { input: { Key: string; ContentType?: string } }) => Promise<unknown>
  >

// Le bucket du CRM (logos d'entreprise) a son propre client, mocké comme `r2`.
export const mockedAdminR2Send = () =>
  // eslint-disable-next-line @typescript-eslint/unbound-method -- `adminR2.send` est un mock `vi.fn()`, jamais appelé avec un `this`
  vi.mocked(adminR2.send) as unknown as Mock<
    (command: { input: { Key: string; ContentType?: string } }) => Promise<unknown>
  >

const adminObjectKeys = (kind: typeof PutObjectCommand | typeof DeleteObjectCommand) =>
  mockedAdminR2Send().mock.calls.flatMap(([command]) =>
    command instanceof kind ? [command.input.Key] : [],
  )

// Clés écrites et supprimées dans le bucket admin, relues sur le mock de `adminR2.send`.
export const uploadedKeys = () => adminObjectKeys(PutObjectCommand)

export const deletedKeys = () => adminObjectKeys(DeleteObjectCommand)

export const coverTarget = (id: string) =>
  ({ kind: "record", entity: "project", id, slot: "cover" }) as const satisfies UploadTarget

export const logoTarget = (id: string) =>
  ({ kind: "record", entity: "company", id, slot: "logo" }) as const satisfies UploadTarget

export const logoOf = async (slug: string) =>
  (await prisma.company.findUniqueOrThrow({ where: { slug } })).logoFilename

export const coverOf = async (slug: string) =>
  (await prisma.project.findUniqueOrThrow({ where: { slug } })).coverFilename

// Image carrée de `size` px : 8 par défaut, sous le seuil d'un logo.
export const imageOf = (format: "png" | "jpeg" | "webp" | "gif", size = 8): Promise<Bytes> =>
  sharp({ create: { width: size, height: size, channels: 3, background: "#336699" } })
    [format]()
    .toBuffer()
    .then((buffer) => new Uint8Array(buffer))
