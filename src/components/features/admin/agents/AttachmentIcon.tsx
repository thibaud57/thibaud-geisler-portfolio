import { FileTextIcon, ImageIcon } from "lucide-react"

import { isImageAttachment } from "@/lib/assistant/attachments"

/** Glyphe d'une pièce, dans la saisie comme dans le fil : image ou document. */
export function AttachmentIcon({ name }: { name: string }) {
  return isImageAttachment(name) ? <ImageIcon /> : <FileTextIcon />
}
