import { contentDispositionOf } from "@/lib/content-disposition"
import { type Extension, type FileServing, mimeOf, servingOf } from "@/lib/file-types"

// Sans nom, seul un fichier à télécharger porte une disposition.
function dispositionOf(serving: FileServing, fileName: string | undefined): string | null {
  if (fileName !== undefined) return contentDispositionOf(fileName, serving)
  return serving === "attachment" ? serving : null
}

// Type, `nosniff` et disposition viennent du catalogue : le navigateur ne devine rien d'un fichier déposé.
// `serving` force la disposition quand la route sert le fichier autrement que le catalogue (un PDF fabriqué à télécharger).
export function servingHeadersOf(
  extension: Extension,
  fileName?: string,
  serving: FileServing = servingOf(extension),
): Record<string, string> {
  const disposition = dispositionOf(serving, fileName)
  return {
    "Content-Type": mimeOf(extension),
    "X-Content-Type-Options": "nosniff",
    ...(disposition !== null && { "Content-Disposition": disposition }),
  }
}
