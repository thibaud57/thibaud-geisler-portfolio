import type { ReactNode } from "react"
import { XIcon } from "lucide-react"

import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment"
import { attachmentDescriptionOf, type PromptAttachment } from "@/lib/assistant/attachments"

import { AttachmentIcon } from "./AttachmentIcon"

interface Props {
  media: ReactNode
  title: string
  description: string
  state?: PromptAttachment["state"]
  onRemove: () => void
  className?: string | undefined
}

/** Ligne d'une saisie qui se retire avant l'envoi : une pièce jointe, une adresse. */
export function RemovableAttachment({
  media,
  title,
  description,
  state = "done",
  onRemove,
  className,
}: Props) {
  return (
    <Attachment size="sm" state={state} className={className}>
      <AttachmentMedia>{media}</AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle>{title}</AttachmentTitle>
        <AttachmentDescription>{description}</AttachmentDescription>
      </AttachmentContent>
      <AttachmentActions>
        {/* Dans un formulaire, un bouton sans type l'enverrait. */}
        <AttachmentAction type="button" aria-label={`Retirer ${title}`} onClick={onRemove}>
          <XIcon className="size-3.5" />
        </AttachmentAction>
      </AttachmentActions>
    </Attachment>
  )
}

export function PromptAttachmentItem({
  item,
  onRemove,
  className,
}: {
  item: PromptAttachment
  onRemove: (key: string) => void
  className?: string
}) {
  return (
    <RemovableAttachment
      media={<AttachmentIcon name={item.name} />}
      title={item.name}
      description={item.state === "error" ? item.reason : attachmentDescriptionOf(item)}
      state={item.state}
      className={className}
      onRemove={() => {
        onRemove(item.key)
      }}
    />
  )
}
