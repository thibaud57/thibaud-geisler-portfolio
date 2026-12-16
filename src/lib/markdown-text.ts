// L'éditeur de l'admin (@tiptap/markdown) enregistre un texte en encodant `&`, `<`, `>` en entités et en
// échappant d'un antislash la syntaxe markdown en ligne. Une règle qui lit ou écrit ce markdown passe par ces
// deux fonctions pour comparer du texte et non sa forme encodée. Réécrites ici plutôt qu'importées de
// @tiptap/core, qui tirerait l'éditeur dans le rendu serveur du PDF.

const NAMED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"' } as const satisfies Record<
  string,
  string
>

const ENTITY = /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|(amp|lt|gt|quot));/g
const MARKDOWN_ESCAPE = /\\([\\`*_[\]~])/g
const MARKDOWN_SYNTAX = /([\\`*_[\]~])/g
const HTML_SPECIALS = /[&<>]/g
const ENCODED_HTML = { "&": "&amp;", "<": "&lt;", ">": "&gt;" } as const
const MAX_CODE_POINT = 0x10ffff

// Une référence numérique hors d'Unicode reste telle quelle : `String.fromCodePoint` lèverait.
const codePointOr = (point: number, match: string): string =>
  point <= MAX_CODE_POINT ? String.fromCodePoint(point) : match

// `marked` défait les antislashs mais garde les entités : son texte ne passe que par ce décodage.
export function decodeHtmlEntities(text: string): string {
  return text.replace(
    ENTITY,
    (
      match: string,
      decimal: string | undefined,
      hex: string | undefined,
      name: keyof typeof NAMED_ENTITIES | undefined,
    ) => {
      if (decimal !== undefined) return codePointOr(Number(decimal), match)
      if (hex !== undefined) return codePointOr(parseInt(hex, 16), match)
      if (name !== undefined) return NAMED_ENTITIES[name]
      return match
    },
  )
}

export const markdownTextOf = (markdown: string): string =>
  decodeHtmlEntities(markdown.replace(MARKDOWN_ESCAPE, "$1"))

export const markdownTextFor = (text: string): string =>
  text
    .replace(HTML_SPECIALS, (char) => ENCODED_HTML[char as keyof typeof ENCODED_HTML])
    .replace(MARKDOWN_SYNTAX, "\\$1")
