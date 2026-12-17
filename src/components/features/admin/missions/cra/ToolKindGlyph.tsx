import { FocusableTooltip } from "@/components/features/admin/display/FocusableTooltip"
import type { CompanyToolKind } from "@/generated/prisma/client"
import { COMPANY_TOOL_KIND_ICONS, COMPANY_TOOL_KIND_LABELS } from "@/lib/missions/activity-reports"

// Glyphe du type d'un outil de relevé devant son nom, libellé en infobulle et en nom accessible.
export function ToolKindGlyph({ kind, focusable }: { kind: CompanyToolKind; focusable?: boolean }) {
  const Icon = COMPANY_TOOL_KIND_ICONS[kind]
  return (
    <FocusableTooltip label={COMPANY_TOOL_KIND_LABELS[kind]} focusable={focusable}>
      <Icon aria-hidden className="size-4" />
    </FocusableTooltip>
  )
}
