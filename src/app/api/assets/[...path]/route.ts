import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import { adminR2, r2, R2_ADMIN_BUCKET, R2_BUCKET } from "@/lib/r2"
import { isCompanyLogoKey, isHardcodedAssetKey } from "@/lib/asset-keys"
import { serveAsset } from "@/server/assets/serve-asset"

const ROUTE_LABEL = "/api/assets/[...path]"

export async function GET(
  request: Request,
  context: RouteContext<"/api/assets/[...path]">,
): Promise<Response> {
  const { path: raw } = await context.params
  const key = raw.join("/")

  // Seule clé de portfolio-admin servie sans session : le logo d'une entreprise, seulement si
  // l'un de ses projets est publié (sinon 404, comme si absent, quel que soit le slug deviné).
  // Jamais mis en cache : remplacé sur la même clé au redépôt.
  if (isCompanyLogoKey(key)) {
    const shown = await prisma.company.findFirst({
      where: { logoFilename: key, clientMetas: { some: { project: { status: "PUBLISHED" } } } },
      select: { id: true },
    })
    if (!shown) return NextResponse.json({ error: "Not found" }, { status: 404 })

    return serveAsset(raw, {
      client: adminR2,
      bucket: R2_ADMIN_BUCKET,
      cacheControl: "no-cache, no-store, must-revalidate",
      routeLabel: ROUTE_LABEL,
    })
  }

  const isFixedKey = isHardcodedAssetKey(key)
  return serveAsset(raw, {
    client: r2,
    bucket: R2_BUCKET,
    // Clé au nom lié au contenu : immuable (convention : renommer le fichier pour invalider).
    // Clé fixe, remplacée sur place : revalidée par ETag. En dev, revalider à chaque requête
    // sinon Chrome garde 1 an le premier fichier servi localement.
    cacheControl:
      process.env.NODE_ENV !== "production"
        ? "no-cache, no-store, must-revalidate"
        : isFixedKey
          ? "no-cache"
          : "public, max-age=31536000, immutable",
    ifNoneMatch: isFixedKey ? request.headers.get("If-None-Match") : null,
    routeLabel: ROUTE_LABEL,
  })
}
