import { contentDispositionOf } from "@/lib/content-disposition"
import { type Extension, mimeOf, servingOf } from "@/lib/file-types"

// Sans nom, seul un fichier à télécharger porte une disposition.
function dispositionOf(extension: Extension, fileName: string | undefined): string | null {
  const serving = servingOf(extension)
  if (fileName !== undefined) return contentDispositionOf(fileName, serving)
  return serving === "attachment" ? serving : null
}

// Type, `nosniff` et disposition viennent du catalogue : le navigateur ne devine rien d'un fichier déposé.
export function servingHeadersOf(extension: Extension, fileName?: string): Record<string, string> {
  const disposition = dispositionOf(extension, fileName)
  return {
    "Content-Type": mimeOf(extension),
    "X-Content-Type-Options": "nosniff",
    ...(disposition !== null && { "Content-Disposition": disposition }),
  }
}
