"use client"

import { LinkIcon } from "lucide-react"
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react"
import { z } from "zod"

import {
  PromptAttachmentItem,
  RemovableAttachment,
} from "@/components/features/admin/agents/PromptAttachmentItem"
import { FileDropZone } from "@/components/features/admin/form/FileDropZone"
import { revealInView } from "@/components/features/admin/form/FormError"
import { FormField } from "@/components/ui/form-field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { acceptedFilesHint } from "@/lib/accepted-files"
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_EXTENSIONS,
  ATTACHMENT_LIMITS,
  type PromptAttachment,
} from "@/lib/assistant/attachments"
import { SPEC_SESSION_FIELD_LABELS } from "@/lib/dev/spec-sessions"
import { specSessionUrlSchema } from "@/lib/schemas/dev-spec-session"
import { HTTP_SCHEME } from "@/lib/url"

const FILES_HINT = acceptedFilesHint(
  ATTACHMENT_EXTENSIONS,
  ATTACHMENT_LIMITS.maxBytes,
  ATTACHMENT_LIMITS.maxCount,
)
const URL_PROMPT = "Ajouter une URL"

interface Props {
  attachments: readonly PromptAttachment[]
  onAttach: (files: readonly File[]) => void
  onRemove: (key: string) => void
  urls: readonly string[]
  onUrlsChange: (urls: readonly string[]) => void
  // Refus du serveur sur les pièces, puis sur les adresses.
  errors?: readonly string[] | undefined
  urlErrors?: readonly string[] | undefined
  // Refus d'une adresse tapée sans être ajoutée.
  draftErrors?: readonly string[] | undefined
}

/** Les sources d'une session : des fichiers et des adresses, retirables avant l'envoi. */
export function SourcesField({
  attachments,
  onAttach,
  onRemove,
  urls,
  onUrlsChange,
  errors,
  urlErrors,
  draftErrors,
}: Props) {
  const id = useId()
  const [draft, setDraft] = useState("")
  const [refusal, setRefusal] = useState<readonly string[] | null>(null)
  // Le refus réglé par le propriétaire : seul un nouvel envoi en apporte un autre.
  const [settled, setSettled] = useState<readonly string[]>()
  const pendingErrors = draftErrors === settled ? undefined : draftErrors
  const addressErrors = refusal ?? pendingErrors ?? urlErrors ?? []
  const addressRef = useRef<HTMLDivElement>(null)

  // Chaque envoi rend son propre tableau : le refus revient en vue même après un défilement.
  useEffect(() => {
    if (draftErrors) revealInView(addressRef.current)
  }, [draftErrors])

  function add() {
    if (draft.trim() === "") return
    const parsed = specSessionUrlSchema.safeParse(draft)
    if (!parsed.success) {
      setRefusal(z.flattenError(parsed.error).formErrors)
      return
    }
    if (!urls.includes(parsed.data)) onUrlsChange([...urls, parsed.data])
    setDraft("")
    setRefusal(null)
    setSettled(draftErrors)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return
    // Entrée ajoute l'adresse, elle ne lance pas la session.
    event.preventDefault()
    add()
  }

  return (
    <div role="group" aria-labelledby={`${id}-label`} className="flex flex-col gap-2">
      <Label id={`${id}-label`}>{SPEC_SESSION_FIELD_LABELS.sources}</Label>
      <FileDropZone
        id={`${id}-files`}
        multiple
        accept={ATTACHMENT_ACCEPT}
        hint={FILES_HINT}
        onSelectMany={onAttach}
        errors={errors}
      />
      <div ref={addressRef}>
        <FormField id={`${id}-url`} errors={addressErrors}>
          <InputGroup>
            <InputGroupAddon>
              <LinkIcon aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              id={`${id}-url`}
              name="urlDraft"
              placeholder={URL_PROMPT}
              aria-label={URL_PROMPT}
              aria-invalid={addressErrors.length > 0}
              aria-describedby={`${id}-url-error`}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value)
                setRefusal(null)
                if (event.target.value.trim() === "") setSettled(draftErrors)
              }}
              onKeyDown={handleKeyDown}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton onClick={add}>Ajouter</InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </FormField>
      </div>
      {attachments.length + urls.length > 0 ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(--spacing(60),100%),1fr))] gap-2">
          {attachments.map((item) => (
            <PromptAttachmentItem
              key={item.key}
              item={item}
              onRemove={onRemove}
              className="w-full"
            />
          ))}
          {urls.map((url) => (
            <RemovableAttachment
              key={url}
              media={<LinkIcon />}
              title={url.replace(HTTP_SCHEME, "")}
              description={new URL(url).host}
              className="w-full"
              onRemove={() => {
                onUrlsChange(urls.filter((other) => other !== url))
              }}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}
