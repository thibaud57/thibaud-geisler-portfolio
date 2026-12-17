import { Lexer, type Token, type Tokens } from "marked"

import type { CompanyToolKind } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import { toMonthValue } from "@/lib/crm/opportunities"
import { decodeHtmlEntities } from "@/lib/markdown-text"
import { safeExternalUrl } from "@/lib/url"

export interface PdfInline {
  readonly text: string
  readonly bold?: true
  readonly italic?: true
  readonly href?: string
}

export type PdfBlock =
  | { readonly kind: "heading"; readonly level: 1 | 2 | 3; readonly text: string }
  | { readonly kind: "paragraph"; readonly inlines: readonly PdfInline[] }
  | { readonly kind: "list"; readonly items: readonly (readonly PdfInline[])[] }

type InlineStyle = Omit<PdfInline, "text">

// Le PDF n'embarque pas de police emoji : un glyphe absent s'afficherait en carré vide.
const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u{FE0F}\u{200D}\u{20E3}]/gu

const withoutEmoji = (text: string): string => text.replace(EMOJI, "")

function inlinesOf(tokens: readonly Token[], style: InlineStyle = {}): PdfInline[] {
  return tokens.flatMap((token): PdfInline[] => {
    switch (token.type) {
      case "strong":
        return inlinesOf((token as Tokens.Strong).tokens, { ...style, bold: true })
      case "em":
        return inlinesOf((token as Tokens.Em).tokens, { ...style, italic: true })
      case "link": {
        // Le contenu vient aussi d'un agent : un `javascript:` ou un `file:` deviendrait une action du PDF envoyé au client.
        const href = safeExternalUrl((token as Tokens.Link).href)
        return inlinesOf((token as Tokens.Link).tokens, href === null ? style : { ...style, href })
      }
      case "del":
        return inlinesOf((token as Tokens.Del).tokens, style)
      case "codespan":
        return [{ ...style, text: withoutEmoji((token as Tokens.Codespan).text) }]
      case "br":
        return [{ ...style, text: "\n" }]
      default:
        return [
          {
            ...style,
            text: withoutEmoji(
              "text" in token ? decodeHtmlEntities(String(token.text)) : token.raw,
            ),
          },
        ]
    }
  })
}

// Liste serrée : les inlines d'un item sont dans un token `text` ; liste aérée : un `paragraph` par paragraphe.
function itemInlinesOf(item: Tokens.ListItem): PdfInline[] {
  const paragraphs = item.tokens.flatMap((token) =>
    token.type === "text" || token.type === "paragraph"
      ? [inlinesOf((token as Tokens.Text | Tokens.Paragraph).tokens ?? [token])]
      : [],
  )
  return paragraphs.flatMap((inlines, index) =>
    index === 0 ? inlines : [{ text: "\n" }, ...inlines],
  )
}

function listItemsOf(list: Tokens.List): PdfInline[][] {
  return list.items.flatMap((item) => {
    const nested = item.tokens
      .filter((token): token is Tokens.List => token.type === "list")
      .flatMap(listItemsOf)
    return [itemInlinesOf(item), ...nested]
  })
}

function blockOf(token: Token): PdfBlock[] {
  switch (token.type) {
    case "space":
    case "hr":
      return []
    case "heading": {
      const heading = token as Tokens.Heading
      const text = inlinesOf(heading.tokens)
        .map((inline) => inline.text)
        .join("")
        .trim()
      return [{ kind: "heading", level: Math.min(heading.depth, 3) as 1 | 2 | 3, text }]
    }
    case "paragraph":
      return [{ kind: "paragraph", inlines: inlinesOf((token as Tokens.Paragraph).tokens) }]
    case "list":
      return [{ kind: "list", items: listItemsOf(token as Tokens.List) }]
    default:
      // Citation, code, tableau : rendus en texte brut plutôt que perdus.
      return [{ kind: "paragraph", inlines: [{ text: token.raw.trim() }] }]
  }
}

export function markdownToPdfBlocks(markdown: string): PdfBlock[] {
  return Lexer.lex(markdown).flatMap(blockOf)
}

// Titre tel que `markdownToPdfBlocks` le rend, emoji retiré.
export const PRESENCE_HEADING = "Présence"

const isLevelOneHeading = (block: PdfBlock): block is Extract<PdfBlock, { kind: "heading" }> =>
  block.kind === "heading" && block.level === 1

// Les captures de présence et de temps s'insèrent à la fin de la section « Présence », avant le titre de premier niveau suivant.
export function splitAtPresenceEnd(blocks: readonly PdfBlock[]): {
  readonly before: PdfBlock[]
  readonly after: PdfBlock[]
  readonly hasPresence: boolean
} {
  const start = blocks.findIndex(
    (block) => isLevelOneHeading(block) && block.text === PRESENCE_HEADING,
  )
  if (start === -1) return { before: [], after: [...blocks], hasPresence: false }
  const next = blocks.findIndex((block, index) => index > start && isLevelOneHeading(block))
  const end = next === -1 ? blocks.length : next
  return { before: blocks.slice(0, end), after: blocks.slice(end), hasPresence: true }
}

export type BodySection = "presence" | "temps"

// Seules les captures de présence et de temps entrent dans le corps ; un relevé PDF, « Autre » ou d'un outil retiré reste en annexe.
export function bodySectionOf({
  kind,
  isImage,
}: {
  readonly kind: CompanyToolKind | null
  readonly isImage: boolean
}): BodySection | null {
  if (!isImage) return null
  switch (kind) {
    case "PRESENCE":
      return "presence"
    case "TEMPS":
      return "temps"
    case "AUTRE":
    case null:
      return null
    default:
      return assertNever(kind)
  }
}

export function activityReportPdfFileName(month: Date, clientName: string): string {
  const monthKey = toMonthValue(month)
  const client = clientName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  // Un client sans lettre latine ne laisse aucun segment : sans lui, pas de double souligné.
  return [monthKey, client, "CRA"].filter((part) => part !== "").join("_") + ".pdf"
}
