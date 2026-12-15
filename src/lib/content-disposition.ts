import type { FileServing } from "@/lib/file-types"

// `encodeURIComponent` laisse `'()*`, hors des `attr-char` de la RFC 8187 qu'agent-os exige
const encodeAttrChars = (value: string): string =>
  encodeURIComponent(value).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  )

/** En-tête `Content-Disposition` : un nom accentué ne passe pas tel quel dans un en-tête HTTP. */
export const contentDispositionOf = (
  name: string,
  disposition: FileServing = "attachment",
): string => `${disposition}; filename*=UTF-8''${encodeAttrChars(name)}`
