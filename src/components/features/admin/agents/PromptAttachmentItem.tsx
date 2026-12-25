import type { ReactNode } from "react"
import { LinkIcon, XIcon } from "lucide-react"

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
import { HTTP_SCHEME } from "@/lib/url"

import { AttachmentIcon } from "./AttachmentIcon"

interface RowProps {
  media: ReactNode
  title: string
  description?: string
  state?: PromptAttachment["state"]
  className?: string | undefined
  children?: ReactNode
}

export function AttachmentRow({
  media,
  title,
  description,
  state = "done",
  className,
  children,
}: RowProps) {
  return (
    <Attachment size="sm" state={state} className={className}>
      <AttachmentMedia>{media}</AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle>{title}</AttachmentTitle>
        {description === undefined ? null : (
          <AttachmentDescription>{description}</AttachmentDescription>
        )}
      </AttachmentContent>
      {children}
    </Attachment>
  )
}

/** Ce que la ligne d'une adresse montre : son glyphe, elle-même sans son protocole et son domaine. */
export const addressRowOf = (url: string) => ({
  media: <LinkIcon />,
  title: url.replace(HTTP_SCHEME, ""),
  description: new URL(url).host,
})

/** Ligne d'une saisie qui se retire avant l'envoi : une pièce jointe, une adresse. */
export function RemovableAttachment({
  onRemove,
  ...row
}: Omit<RowProps, "children"> & { onRemove: () => void }) {
  return (
    <AttachmentRow {...row}>
      <AttachmentActions>
        {/* Dans un formulaire, un bouton sans type l'enverrait. */}
        <AttachmentAction type="button" aria-label={`Retirer ${row.title}`} onClick={onRemove}>
          <XIcon className="size-3.5" />
        </AttachmentAction>
      </AttachmentActions>
    </AttachmentRow>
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
