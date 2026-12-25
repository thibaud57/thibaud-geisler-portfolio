import { FileDown } from "lucide-react"

import { STANDALONE_LINK_CLASS } from "@/lib/typography"
import { cn } from "@/lib/utils"

interface Props {
  href: string
  // Nom accessible, qui dit de quel document il s'agit.
  label: string
  // Nom du fichier enregistré ; sans lui, celui que la route annonce.
  fileName?: string
  // Texte visible, quand le fichier peut être autre chose qu'un PDF.
  text?: string
}

export function PdfDownloadLink({ href, label, fileName, text = "PDF" }: Props) {
  return (
    <a
      href={href}
      download={fileName ?? true}
      aria-label={label}
      className={cn("inline-flex items-center gap-1.5", STANDALONE_LINK_CLASS)}
    >
      <FileDown aria-hidden className="size-4" />
      {text}
    </a>
  )
}
