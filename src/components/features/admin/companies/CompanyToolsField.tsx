"use client"

import { Fragment, useRef, useState } from "react"
import { X } from "lucide-react"

import { describedBy } from "@/components/features/admin/form/field-aria"
import { OptionSelect } from "@/components/features/admin/form/OptionSelect"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"

import type { CompanyToolKind } from "@/generated/prisma/client"
import { COMPANY_FIELD_LABELS } from "@/lib/crm/companies"
import { COMPANY_TOOL_KIND_ICONS, COMPANY_TOOL_KIND_LABELS } from "@/lib/missions/activity-reports"
import { COMPANY_TOOL_KINDS, DUPLICATE_TOOL_MESSAGE } from "@/lib/schemas/company-tool"

// `id` vide : outil pas encore enregistré.
interface ToolEntry {
  id: string
  name: string
  kind: CompanyToolKind
}

const NEW_TOOL_KIND: CompanyToolKind = "AUTRE"

interface Props {
  id: string
  defaults: readonly ToolEntry[]
  errors?: readonly string[]
}

const HELP = "Chaque CRA attend un relevé par outil (capture ou PDF)."

const normalizedName = (name: string) => name.toLowerCase()

const sameName = (a: string, b: string) => normalizedName(a) === normalizedName(b)

export function CompanyToolsField({ id, defaults, errors }: Props) {
  const [tools, setTools] = useState<readonly ToolEntry[]>(defaults)
  const [draft, setDraft] = useState("")
  const [draftError, setDraftError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Un outil retiré puis retapé sous le même nom reprend son id : ses relevés restent rattachés.
  const removed = defaults.filter(
    (tool) => tool.id !== "" && !tools.some((entry) => entry.id === tool.id),
  )
  const name = draft.trim()
  const isDuplicate = tools.some((tool) => sameName(tool.name, name))
  const previous = removed.find((tool) => sameName(tool.name, name))
  // Un nom saisi sans Entrée part avec la fiche ; un doublon est ignoré à l'envoi, l'erreur n'apparaît qu'à l'ajout.
  const pending: ToolEntry | null =
    name === "" || isDuplicate
      ? null
      : { id: previous?.id ?? "", name, kind: previous?.kind ?? NEW_TOOL_KIND }

  function addDraft() {
    if (name === "") return
    if (pending === null) {
      setDraftError(DUPLICATE_TOOL_MESSAGE)
      return
    }
    setTools([...tools, pending])
    setDraft("")
    setDraftError(null)
  }

  // Sans ça, retirer une puce au clavier détruit l'élément focalisé et le focus retombe sur body.
  function remove(tool: ToolEntry) {
    setTools(tools.filter((entry) => entry !== tool))
    inputRef.current?.focus()
  }

  function changeKind(tool: ToolEntry, kind: CompanyToolKind) {
    setTools(tools.map((entry) => (entry === tool ? { ...entry, kind } : entry)))
  }

  const shownErrors = draftError ? [draftError] : errors

  return (
    <FormField id={id} label={COMPANY_FIELD_LABELS.tools} errors={shownErrors} help={HELP}>
      <div className="flex flex-col gap-2">
        {tools.length > 0 ? (
          <div role="list" className="flex flex-col gap-2">
            {tools.map((tool) => (
              <div
                key={normalizedName(tool.name)}
                role="listitem"
                className="flex items-center gap-2"
              >
                <span className="min-w-0 flex-1 truncate text-sm">{tool.name}</span>
                <div className="w-36 shrink-0">
                  <OptionSelect
                    aria-label={`Type de ${tool.name}`}
                    options={COMPANY_TOOL_KINDS}
                    labels={COMPANY_TOOL_KIND_LABELS}
                    icons={COMPANY_TOOL_KIND_ICONS}
                    value={tool.kind}
                    onValueChange={(kind) => {
                      changeKind(tool, kind)
                    }}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Retirer ${tool.name}`}
                  onClick={() => {
                    remove(tool)
                  }}
                >
                  <X />
                </Button>
              </div>
            ))}
          </div>
        ) : null}

        <Input
          ref={inputRef}
          id={id}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value)
            setDraftError(null)
          }}
          // Entrée ajoute l'outil au lieu d'envoyer la fiche.
          onKeyDown={(event) => {
            if (event.key !== "Enter") return
            event.preventDefault()
            addDraft()
          }}
          placeholder="Ajouter un outil, puis Entrée"
          aria-invalid={!!shownErrors?.length}
          aria-describedby={describedBy(id, HELP)}
        />

        {[...tools, ...(pending ? [pending] : [])].map((tool) => (
          <Fragment key={normalizedName(tool.name)}>
            <input type="hidden" name="toolIds" value={tool.id} />
            <input type="hidden" name="toolNames" value={tool.name} />
            <input type="hidden" name="toolKinds" value={tool.kind} />
          </Fragment>
        ))}
      </div>
    </FormField>
  )
}
