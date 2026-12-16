"use client"

import { Fragment, useRef, useState } from "react"
import { X } from "lucide-react"

import { describedBy } from "@/components/features/admin/form/field-aria"
import { Badge } from "@/components/ui/badge"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"

import { COMPANY_FIELD_LABELS } from "@/lib/crm/companies"
import { DUPLICATE_TOOL_MESSAGE } from "@/lib/schemas/company-tool"

// `id` vide : outil pas encore enregistré.
interface ToolEntry {
  id: string
  name: string
}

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
    name === "" || isDuplicate ? null : { id: previous?.id ?? "", name }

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

  const shownErrors = draftError ? [draftError] : errors

  return (
    <FormField id={id} label={COMPANY_FIELD_LABELS.tools} errors={shownErrors} help={HELP}>
      <div className="flex flex-col gap-2">
        {tools.length > 0 ? (
          <div role="list" className="flex flex-wrap gap-1.5">
            {tools.map((tool) => (
              <Badge key={normalizedName(tool.name)} variant="secondary" role="listitem">
                {tool.name}
                <button
                  type="button"
                  aria-label={`Retirer ${tool.name}`}
                  onClick={() => {
                    remove(tool)
                  }}
                >
                  <X className="size-3 text-muted-foreground" />
                </button>
              </Badge>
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
          </Fragment>
        ))}
      </div>
    </FormField>
  )
}
