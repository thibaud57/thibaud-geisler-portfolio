import { FileTextIcon, ImageIcon } from "lucide-react"

import { isImageAttachment } from "@/lib/assistant/attachments"

export function AttachmentIcon({ name }: { name: string }) {
  return isImageAttachment(name) ? <ImageIcon /> : <FileTextIcon />
}
