import { AttachmentIcon } from "@/components/features/admin/agents/AttachmentIcon"
import {
  addressRowOf,
  AttachmentRow,
} from "@/components/features/admin/agents/PromptAttachmentItem"
import { CardHeading } from "@/components/features/admin/detail/CardHeading"
import { Card, CardContent } from "@/components/ui/card"
import { isAddressSource, SPEC_SESSION_FIELD_LABELS } from "@/lib/dev/spec-sessions"

const rowOf = (name: string) =>
  isAddressSource(name)
    ? addressRowOf(name)
    : { media: <AttachmentIcon name={name} />, title: name }

export function SessionSourcesCard({ sourceNames }: { sourceNames: readonly string[] }) {
  const empty = sourceNames.length === 0

  return (
    <Card size="sm">
      <CardHeading
        title={SPEC_SESSION_FIELD_LABELS.sources}
        description={empty ? "Aucune source déposée." : null}
      />
      {empty ? null : (
        <CardContent className="flex flex-col gap-2">
          {sourceNames.map((name, rank) => (
            // Deux sources peuvent porter le même nom : le rang les distingue
            <AttachmentRow key={`${rank}-${name}`} {...rowOf(name)} className="w-full" />
          ))}
        </CardContent>
      )}
    </Card>
  )
}
