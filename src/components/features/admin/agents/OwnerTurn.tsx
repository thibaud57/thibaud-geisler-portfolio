import {
  Attachment,
  AttachmentContent,
  AttachmentMedia,
  AttachmentTitle,
  AttachmentTrigger,
} from "@/components/ui/attachment"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Message, MessageContent } from "@/components/ui/message"
import { runAttachmentPath } from "@/lib/agent-jobs/run-attachment-path"
import type { OwnerAttachment } from "@/lib/agent-jobs/thread"
import { isImageAttachment } from "@/lib/assistant/attachments"

import { AttachmentIcon } from "./AttachmentIcon"

// Le nom vient d'ici, la route ne le reçoit pas : `download` le pose sur le fichier enregistré
const linkPropsOf = (name: string) =>
  isImageAttachment(name)
    ? { target: "_blank", rel: "noreferrer", "aria-label": `Ouvrir ${name}` }
    : { download: name, "aria-label": `Télécharger ${name}` }

function OwnerFile({ name, href }: { name: string; href: string | null }) {
  return (
    // `min-w-0` : la largeur suit le nom, sans le plancher de la pièce horizontale
    <Attachment size="xs" className="min-w-0" title={name}>
      <AttachmentMedia>
        <AttachmentIcon name={name} />
      </AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle>{name}</AttachmentTitle>
      </AttachmentContent>
      {href === null ? null : (
        <AttachmentTrigger asChild>
          <a href={href} {...linkPropsOf(name)} />
        </AttachmentTrigger>
      )}
    </Attachment>
  )
}

interface Props {
  text: string
  attachments: readonly OwnerAttachment[]
  /** Run qui détient les pièces ; sans lui, comme sans identifiant de pièce, aucun lien. */
  runId: string | null
}

/** Ce que le propriétaire écrit dans un fil : sa bulle, ses pièces dessous. */
export function OwnerTurn({ text, attachments, runId }: Props) {
  return (
    <Message align="end">
      <MessageContent className="gap-1.5">
        {/* Un message fait de pièces seules n'a pas de bulle vide */}
        {text === "" ? null : (
          <Bubble variant="muted">
            <BubbleContent className="whitespace-pre-wrap">{text}</BubbleContent>
          </Bubble>
        )}
        {attachments.length === 0 ? null : (
          <div className="flex max-w-11/12 flex-wrap justify-end gap-1.5 self-end">
            {attachments.map(({ id, name }, index) => (
              // Deux pièces peuvent porter le même nom : le rang les distingue
              <OwnerFile
                key={`${index}-${name}`}
                name={name}
                href={runId === null || id === undefined ? null : runAttachmentPath(runId, id)}
              />
            ))}
          </div>
        )}
      </MessageContent>
    </Message>
  )
}
