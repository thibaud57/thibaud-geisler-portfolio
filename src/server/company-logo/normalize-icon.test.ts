import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { createServer, type Server } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

import sharp from "sharp"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))

import { logger } from "@/lib/logger"

import { type NormalizedIcon, normalizeFetchedIcon } from "./normalize-icon"

async function normalized(icon: Buffer): Promise<NormalizedIcon> {
  const outcome = await normalizeFetchedIcon(icon)
  if (!outcome.ok) throw new Error(`Icône rejetée : ${outcome.message}`)
  return outcome.icon
}

function pngOf(width: number, height = width): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 4, background: { r: 18, g: 52, b: 86, alpha: 1 } },
  })
    .png()
    .toBuffer()
}

async function sizeOf(png: Buffer): Promise<{ width?: number; height?: number }> {
  const { width, height } = await sharp(png).metadata()
  return { width, height }
}

// ICO minimal : en-tête, entrées, images (PNG tel quel ou DIB 32 bits sans masque).
function icoOf(images: { width: number; data: Buffer }[]): Buffer {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  const entries: Buffer[] = []
  let offset = 6 + 16 * images.length
  for (const { width, data } of images) {
    const entry = Buffer.alloc(16)
    entry.writeUInt8(width === 256 ? 0 : width, 0)
    entry.writeUInt8(width === 256 ? 0 : width, 1)
    entry.writeUInt16LE(1, 4)
    entry.writeUInt16LE(32, 6)
    entry.writeUInt32LE(data.length, 8)
    entry.writeUInt32LE(offset, 12)
    entries.push(entry)
    offset += data.length
  }
  return Buffer.concat([header, ...entries, ...images.map(({ data }) => data)])
}

function bmpEntryOf(width: number): Buffer {
  const info = Buffer.alloc(40)
  info.writeUInt32LE(40, 0)
  info.writeInt32LE(width, 4)
  info.writeInt32LE(width * 2, 8)
  info.writeUInt16LE(1, 12)
  info.writeUInt16LE(32, 14)
  const pixels = Buffer.alloc(width * width * 4, 0)
  for (let i = 0; i < width * width; i++) pixels.set([86, 52, 18, 255], i * 4)
  return Buffer.concat([info, pixels])
}

describe("normalizeFetchedIcon", () => {
  it("rejects an icon smaller than 32 px", async () => {
    const icon = await pngOf(16)

    const result = normalizeFetchedIcon(icon)

    await expect(result).resolves.toEqual({ ok: false, message: "icon_too_small", size: 16 })
  })

  it("never enlarges a 48 px icon", async () => {
    const source = await pngOf(48)

    const icon = await normalized(source)

    expect(await sizeOf(icon.png)).toEqual({ width: 48, height: 48 })
  })

  it("scales a large icon down to 256 px", async () => {
    const source = await pngOf(512, 256)

    const icon = await normalized(source)

    expect(await sizeOf(icon.png)).toEqual({ width: 256, height: 128 })
    expect([icon.width, icon.height]).toEqual([512, 256])
  })

  it("renders an svg icon at 256 px", async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><rect width="24" height="24" fill="#123456"/></svg>',
    )

    const icon = await normalized(svg)

    expect(await sizeOf(icon.png)).toEqual({ width: 256, height: 256 })
  })

  it("reads the largest image of an ico, png entries included", async () => {
    const ico = icoOf([
      { width: 16, data: await pngOf(16) },
      { width: 128, data: await pngOf(128) },
    ])

    const icon = await normalized(ico)

    expect(await sizeOf(icon.png)).toEqual({ width: 128, height: 128 })
  })

  it("reads a classic bitmap ico entry", async () => {
    const ico = icoOf([{ width: 48, data: bmpEntryOf(48) }])

    const icon = await normalized(ico)

    expect(await sizeOf(icon.png)).toEqual({ width: 48, height: 48 })
  })

  it("rejects an ico whose largest image is too small", async () => {
    const ico = icoOf([{ width: 16, data: await pngOf(16) }])

    const result = normalizeFetchedIcon(ico)

    await expect(result).resolves.toEqual({ ok: false, message: "icon_too_small", size: 16 })
  })

  it("rejects a file that is not an image", async () => {
    const html = Buffer.from("<html><body>Not found</body></html>")

    const result = normalizeFetchedIcon(html)

    await expect(result).resolves.toEqual({ ok: false, message: "icon_unreadable" })
  })

  it("rejects an ico that cannot be decoded", async () => {
    const ico = Buffer.concat([Buffer.from([0, 0, 1, 0, 1, 0, 0]), Buffer.alloc(8)])

    const result = normalizeFetchedIcon(ico)

    await expect(result).resolves.toEqual({ ok: false, message: "icon_unreadable" })
  })

  it("logs the cause of an image it cannot read", async () => {
    const html = Buffer.from("<html><body>Not found</body></html>")

    await normalizeFetchedIcon(html)

    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: "company_logo:icon_unreadable" }),
    )
  })

  it("rejects an image that fails to render", async () => {
    const png = await pngOf(64)
    const truncated = png.subarray(0, 100)

    const result = normalizeFetchedIcon(truncated)

    await expect(result).resolves.toEqual({ ok: false, message: "icon_unreadable" })
  })

  it("rejects a very wide svg as unreadable instead of failing on density", async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="20000" height="10"><rect width="20000" height="10" fill="#123456"/></svg>',
    )

    const result = normalizeFetchedIcon(svg)

    await expect(result).resolves.toEqual({ ok: false, message: "icon_unreadable" })
  })
})

describe("normalizeFetchedIcon on an svg that points outside itself", () => {
  const RED = { r: 255, g: 0, b: 0, alpha: 1 }
  const cleanups: (() => Promise<void>)[] = []

  afterEach(async () => {
    await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()))
  })

  const redPng = () =>
    sharp({ create: { width: 64, height: 64, channels: 4, background: RED } })
      .png()
      .toBuffer()

  // Rouge franc et opaque : seul le chargement de l'image référencée en laisse dans le rendu.
  async function hasRedPixel(png: Buffer): Promise<boolean> {
    const { data } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    return data.some(
      (value, index) =>
        index % 4 === 0 &&
        value > 200 &&
        (data[index + 1] ?? 255) < 60 &&
        (data[index + 2] ?? 255) < 60 &&
        (data[index + 3] ?? 0) > 200,
    )
  }

  const svgPointingTo = (href: string, attribute: "href" | "xlink:href") =>
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="64" height="64"><image ${attribute}="${href}" width="64" height="64"/></svg>`,
    )

  it("sees the red of an svg that draws it itself", async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#ff0000"/></svg>',
    )

    const icon = await normalized(svg)

    expect(await hasRedPixel(icon.png)).toBe(true)
  })

  it.each(["href", "xlink:href"] as const)("loads no local file through %s", async (attribute) => {
    const directory = await mkdtemp(join(tmpdir(), "logo-svg-"))
    cleanups.push(() => rm(directory, { recursive: true, force: true }))
    const file = join(directory, "secret.png")
    await writeFile(file, await redPng())

    const icon = await normalized(svgPointingTo(pathToFileURL(file).href, attribute))

    expect(await hasRedPixel(icon.png)).toBe(false)
  })

  it.each(["href", "xlink:href"] as const)("requests no URL through %s", async (attribute) => {
    const image = await redPng()
    const requests: string[] = []
    const server: Server = createServer((request, response) => {
      requests.push(request.url ?? "")
      response.setHeader("Content-Type", "image/png").end(image)
    })
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
    cleanups.push(
      () =>
        new Promise<void>((resolve) => {
          server.close(() => {
            resolve()
          })
        }),
    )
    const address = server.address()
    if (address === null || typeof address === "string") throw new Error("Port introuvable")

    const icon = await normalized(
      svgPointingTo(`http://127.0.0.1:${address.port}/logo.png`, attribute),
    )

    expect(requests).toEqual([])
    expect(await hasRedPixel(icon.png)).toBe(false)
  })

  it("keeps only the rendered png of an svg that carries a script", async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><script>alert(1)</script><rect width="64" height="64" fill="#123456"/></svg>',
    )

    const icon = await normalized(svg)

    expect(await sharp(icon.png).metadata()).toMatchObject({ format: "png" })
    expect(icon.png.includes(Buffer.from("alert"))).toBe(false)
  })
})
