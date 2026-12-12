import type { ComponentProps } from "react"
import { Paperclip } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { sizeLabel } from "@/lib/accepted-files"

interface Props extends Omit<ComponentProps<"a">, "children"> {
  fileName: string
  size: number
}

export function StoredFileChip({ fileName, size, ...link }: Props) {
  return (
    <Badge variant="outline" className="max-w-56" asChild>
      <a {...link}>
        <Paperclip />
        <span className="truncate">{fileName}</span>
        <span className="shrink-0 font-normal text-muted-foreground">{sizeLabel(size)}</span>
      </a>
    </Badge>
  )
}
