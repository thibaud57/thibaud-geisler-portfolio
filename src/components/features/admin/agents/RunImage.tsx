"use client"

import { useState } from "react"
import Image from "next/image"
import { ImageOff } from "lucide-react"

import {
  Attachment,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
  AttachmentTrigger,
} from "@/components/ui/attachment"
import { runImagePath } from "@/lib/dev/run-thread"

// Côté de la vignette d'`AttachmentMedia`
const THUMBNAIL_SIZE = 40

interface Props {
  runId: string
  attachmentId: string
  caption: string
}

/** Image montrée par la session d'un run : vignette et légende, ouverte en grand dans un nouvel onglet. */
export function RunImage({ runId, attachmentId, caption }: Props) {
  const src = runImagePath(runId, attachmentId)
  // L'adresse en échec plutôt qu'un booléen : une autre image repart sans échec
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const failed = failedSrc === src

  return (
    // Anneau de focus en dedans : un élément du fil rogne ce qui en dépasse
    <Attachment state={failed ? "error" : "done"} className="w-full focus-within:ring-inset">
      <AttachmentMedia variant={failed ? "icon" : "image"}>
        {failed ? (
          <ImageOff />
        ) : (
          // `unoptimized` : l'optimiseur de `next/image` n'a pas la session que la route exige
          <Image
            src={src}
            alt={caption}
            width={THUMBNAIL_SIZE}
            height={THUMBNAIL_SIZE}
            unoptimized
            onError={() => {
              setFailedSrc(src)
            }}
          />
        )}
      </AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle>{caption}</AttachmentTitle>
        <AttachmentDescription>
          {failed ? "Image indisponible" : "Image de la session"}
        </AttachmentDescription>
      </AttachmentContent>
      <AttachmentTrigger asChild>
        <a
          href={src}
          target="_blank"
          rel="noreferrer"
          aria-label={`Ouvrir l'image en grand : ${caption}`}
          title={caption}
        />
      </AttachmentTrigger>
    </Attachment>
  )
}
