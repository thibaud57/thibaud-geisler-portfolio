"use client"

import { memo, useMemo } from "react"
import { Lexer } from "marked"
import ReactMarkdown, { type Components } from "react-markdown"
import remend from "remend"

import {
  MARKDOWN_REMARK_PLUGINS,
  markdownLinkComponents,
} from "@/components/markdown/MarkdownContent"
import { ADMIN_MARKDOWN_CLASS, LINK_CLASS } from "@/lib/typography"

// La sortie d'un agent mêle des données de prospects et des pages web non fiables : une image
// `![x](https://…?d=…)` ferait charger l'URL par le navigateur de l'admin sans clic, dès le streaming
// (exfiltration, la CSP autorise `img-src https:`). La bulle des jobs ne rend donc jamais d'image : au plus
// son texte alternatif (ADR-027).
const JOB_COMPONENTS: Components = {
  ...markdownLinkComponents(LINK_CLASS),
  img: ({ alt }) => alt ?? null,
}

// Pas d'`urlTransform` ni de plugin rehype : `defaultUrlTransform` et l'absence de HTML brut sont les
// garanties de `MarkdownContent`. `text-only` : en mode `protocol`, un lien incomplet
// devient un href que `defaultUrlTransform` vide.
const REMEND_OPTIONS = { linkMode: "text-only" } as const

// Le parseur de blocs de `marked` ne sert qu'à découper : le rendu reste celui de react-markdown.
// Une définition de lien de référence ne vaut donc que dans son propre bloc.
function splitBlocks(markdown: string): readonly string[] {
  return Lexer.lex(markdown)
    .filter((token) => token.type !== "space")
    .map((token) => token.raw)
}

const MarkdownBlock = memo(function MarkdownBlock({ markdown }: { markdown: string }) {
  return (
    <ReactMarkdown remarkPlugins={MARKDOWN_REMARK_PLUGINS} components={JOB_COMPONENTS}>
      {markdown}
    </ReactMarkdown>
  )
})

export function StreamingMarkdown({ markdown }: { markdown: string }) {
  const blocks = useMemo(() => splitBlocks(remend(markdown, REMEND_OPTIONS)), [markdown])

  // Clé par rang : le texte n'avance que par la fin, un bloc terminé ne change plus de contenu
  return (
    <div className={ADMIN_MARKDOWN_CLASS}>
      {blocks.map((block, index) => (
        <MarkdownBlock key={index} markdown={block} />
      ))}
    </div>
  )
}
