"use client"

import { useCallback, useEffect, useRef, useState, useTransition, type Ref } from "react"
import { Check, CircleAlert, Trash2, Upload } from "lucide-react"
import { toast } from "sonner"

import { FileInput } from "@/components/features/admin/missions/FileInput"
import { RemovalConfirmation } from "@/components/features/admin/missions/RemovalConfirmation"
import { StoredFileChip } from "@/components/features/admin/missions/StoredFileChip"
import { ToolKindGlyph } from "@/components/features/admin/missions/cra/ToolKindGlyph"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import { useDeleteItem } from "@/components/features/admin/missions/workstreams/ItemRow"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { acceptAttribute } from "@/lib/accepted-files"
import { GENERIC_ERROR_TOAST, STALE_RECORD_TOAST } from "@/lib/admin/toasts"
import { buildGuardedAssetUrl } from "@/lib/assets"
import { cn } from "@/lib/utils"
import { reportRowsOf, type ReportToolRow } from "@/lib/missions/activity-report-content"
import { MISSION_DOCUMENT_EXTENSIONS } from "@/lib/missions/document-files"
import {
  depositActivityReportDocumentAction,
  removeActivityReportDocumentAction,
} from "@/server/actions/activity-reports"
import {
  initialActivityReportDocumentFormState,
  type ActivityReportDocumentFormState,
} from "@/server/actions/activity-reports.types"
import type { ClientMissionReport } from "@/server/queries/missions"

const ACCEPT = acceptAttribute(MISSION_DOCUMENT_EXTENSIONS)

const DEPOSIT_ERROR_TOASTS = {
  activity_report_not_found: "Ce CRA a été supprimé, recharge la page",
  activity_report_document_not_found: "Ce relevé a été supprimé, recharge la page",
  tool_not_expected: "Cet outil n'est plus attendu pour ce CRA, recharge la page",
  record_stale: STALE_RECORD_TOAST,
  unknown_error: GENERIC_ERROR_TOAST,
} as const satisfies Record<
  NonNullable<Extract<ActivityReportDocumentFormState, { ok: false }>["message"]>,
  string
>

type RowKind = ReportToolRow["kind"]
type DepositedRow = Extract<ReportToolRow, { kind: "deposited" }>
type ExpectedToolRow = ReportToolRow & { readonly toolId: string }

const isOfExpectedTool = (row: ReportToolRow): row is ExpectedToolRow => row.toolId !== null

interface Props {
  report: Pick<ClientMissionReport, "id" | "sentAt" | "documents" | "expectedTools">
}

export function ActivityReportDocumentsBlock({ report }: Props) {
  const rows = reportRowsOf(report)
  // Une ligne qui disparaît (CRA envoyé, outil retiré) emporte le focus : le bloc le recueille.
  const box = useRef<HTMLDivElement>(null)
  const focusBox = useCallback(() => {
    box.current?.focus()
  }, [])

  return (
    <div ref={box} tabIndex={-1} className="outline-hidden">
      {rows.length === 0 ? (
        <p className="text-muted-foreground">
          {report.expectedTools.length === 0
            ? "Aucun relevé attendu pour ce CRA."
            : "Aucun relevé déposé."}
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {rows.map((row) =>
            isOfExpectedTool(row) ? (
              // Une ligne par outil reste montée du dépôt au retrait : son focus et ses états ne sautent pas.
              <ToolRow
                key={`tool-${row.toolId}`}
                reportId={report.id}
                row={row}
                onVanish={focusBox}
              />
            ) : (
              <RemovedToolRow key={`document-${row.documentId}`} row={row} onVanish={focusBox} />
            ),
          )}
        </ul>
      )}
    </div>
  )
}

const ROW_CLASS = "flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"

// Glyphe du type devant le nom ; un outil retiré n'a plus de type connu.
function ToolName({ row }: { row: ReportToolRow }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-medium">
      {row.toolKind ? <ToolKindGlyph kind={row.toolKind} /> : null}
      {row.label}
    </span>
  )
}

// Après un dépôt ou un retrait, le contrôle principal de la ligne reprend le focus : celui qui
// l'avait a été remplacé ou désactivé. Une ligne qui disparaît le rend à `onVanish`.
function useRestoreFocus(
  wanted: RowKind | null,
  setWanted: (wanted: RowKind | null) => void,
  kind: RowKind,
  busy: boolean,
  onVanish: () => void,
) {
  const primary = useRef<HTMLButtonElement>(null)
  const requested = useRef(false)

  useEffect(() => {
    requested.current = wanted !== null
    if (wanted !== kind || busy) return
    setWanted(null)
    primary.current?.focus()
  }, [wanted, setWanted, kind, busy])

  useEffect(
    () => () => {
      if (requested.current) onVanish()
    },
    [onVanish],
  )

  return primary
}

// Un fichier par appel : un envoi groupé dépasserait la limite de corps des Server Actions.
function useDeposit(reportId: string, toolId: string, onDeposited: () => void) {
  const [depositing, startDeposit] = useTransition()

  function deposit(file: File) {
    startDeposit(async () => {
      const formData = new FormData()
      formData.set("file", file)
      const result = await depositActivityReportDocumentAction(
        reportId,
        toolId,
        initialActivityReportDocumentFormState,
        formData,
      ).catch(() => null)
      if (result?.ok) {
        onDeposited()
        toast.success("Relevé déposé")
        return
      }
      const fileError = result?.errors.file?.[0]
      toast.error(fileError ?? DEPOSIT_ERROR_TOASTS[result?.message ?? "unknown_error"])
    })
  }

  return { depositing, deposit }
}

function useRemoveDocument(documentId: string, onRemoved: () => void) {
  const [confirming, setConfirming] = useState(false)
  const { deleting, remove } = useDeleteItem(async () => {
    const result = await removeActivityReportDocumentAction(documentId)
    if (result.ok) onRemoved()
    setConfirming(false)
    return result
  }, "Relevé retiré")

  return { confirming, setConfirming, deleting, remove }
}

interface PickerButtonProps {
  label: string
  buttonRef: Ref<HTMLButtonElement>
  onPick: (file: File) => void
  disabled: boolean
}

// Bouton d'édition d'une ligne déposée, qui ouvre le sélecteur de fichier.
function ReplaceButton({ label, buttonRef, onPick, disabled }: PickerButtonProps) {
  const input = useRef<HTMLInputElement>(null)

  return (
    <>
      <FileInput ref={input} accept={ACCEPT} onPick={onPick} />
      <EditRowButton
        ref={buttonRef}
        label={label}
        disabled={disabled}
        onClick={() => {
          input.current?.click()
        }}
      />
    </>
  )
}

function DepositButton({ label, buttonRef, onPick, disabled }: PickerButtonProps) {
  const input = useRef<HTMLInputElement>(null)

  return (
    <>
      <FileInput ref={input} accept={ACCEPT} onPick={onPick} />
      <Button
        ref={buttonRef}
        type="button"
        variant="outline"
        size="sm"
        aria-label={label}
        disabled={disabled}
        onClick={() => {
          input.current?.click()
        }}
      >
        <Upload aria-hidden data-icon="inline-start" />
        Déposer
      </Button>
    </>
  )
}

function RemoveControl({
  label,
  removal,
  disabled,
}: {
  label: string
  removal: ReturnType<typeof useRemoveDocument>
  disabled: boolean
}) {
  const { confirming, setConfirming, deleting, remove } = removal
  const trigger = useRef<HTMLButtonElement>(null)

  return (
    <Popover open={confirming} onOpenChange={setConfirming}>
      <PopoverTrigger asChild>
        <RowActionButton
          ref={trigger}
          aria-label={`Retirer le relevé ${label}`}
          disabled={disabled}
        >
          <Trash2 aria-hidden className="size-4" />
        </RowActionButton>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        // Retiré, le relevé laisse le focus à sa ligne ; annulé, il revient au déclencheur.
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (trigger.current?.isConnected && !trigger.current.disabled) trigger.current.focus()
        }}
      >
        <RemovalConfirmation
          message="Retirer ce relevé et son fichier ?"
          confirmLabel="Retirer"
          deleting={deleting}
          onCancel={() => {
            setConfirming(false)
          }}
          onConfirm={remove}
        />
      </PopoverContent>
    </Popover>
  )
}

// Ligne d'un relevé déposé : « Remplacer » n'existe que pour un outil encore attendu, où se redéposer.
function DepositedLine({
  row,
  replacement,
  onRemoved,
}: {
  row: DepositedRow
  replacement?: {
    buttonRef: Ref<HTMLButtonElement>
    onPick: (file: File) => void
    depositing: boolean
  }
  onRemoved: () => void
}) {
  const removal = useRemoveDocument(row.documentId, onRemoved)
  const depositing = replacement?.depositing ?? false
  const busy = depositing || removal.deleting

  return (
    <li className={cn(ROW_CLASS, "items-start")}>
      <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
      {/* Le fichier passe sous le nom : la ligne garde sa largeur quel que soit le nom du fichier. */}
      <span className="flex min-w-0 flex-col items-start gap-1">
        <ToolName row={row} />
        <StoredFileChip
          href={buildGuardedAssetUrl(row.fileKey)}
          target="_blank"
          rel="noopener noreferrer"
          fileName={row.fileName}
          size={row.size}
        />
      </span>
      <span className="ml-auto flex items-center gap-2">
        {depositing ? <span className="text-xs text-muted-foreground">Dépôt…</span> : null}
        {replacement ? (
          <ReplaceButton
            label={`Remplacer le relevé ${row.label}`}
            buttonRef={replacement.buttonRef}
            onPick={replacement.onPick}
            disabled={busy}
          />
        ) : null}
        <RemoveControl label={row.label} removal={removal} disabled={busy} />
      </span>
    </li>
  )
}

function ToolRow({
  reportId,
  row,
  onVanish,
}: {
  reportId: string
  row: ExpectedToolRow
  onVanish: () => void
}) {
  const [wanted, setWanted] = useState<RowKind | null>(null)
  const { depositing, deposit } = useDeposit(reportId, row.toolId, () => {
    setWanted("deposited")
  })
  const primary = useRestoreFocus(wanted, setWanted, row.kind, depositing, onVanish)

  if (row.kind === "deposited") {
    return (
      <DepositedLine
        row={row}
        replacement={{ buttonRef: primary, onPick: deposit, depositing }}
        onRemoved={() => {
          setWanted("missing")
        }}
      />
    )
  }

  return (
    <li className={ROW_CLASS}>
      <CircleAlert aria-hidden className="size-4 shrink-0 text-warning" />
      <ToolName row={row} />
      <span className="text-warning">manquant</span>
      <span className="ml-auto flex items-center gap-2">
        {depositing ? <span className="text-xs text-muted-foreground">Dépôt…</span> : null}
        <DepositButton
          label={`Déposer le relevé ${row.label}`}
          buttonRef={primary}
          onPick={deposit}
          disabled={depositing}
        />
      </span>
    </li>
  )
}

// Document d'un outil retiré : il n'a plus d'outil attendu où se remplacer, il ne se retire que.
function RemovedToolRow({ row, onVanish }: { row: DepositedRow; onVanish: () => void }) {
  const [wanted, setWanted] = useState<RowKind | null>(null)
  useRestoreFocus(wanted, setWanted, row.kind, false, onVanish)

  return (
    <DepositedLine
      row={row}
      onRemoved={() => {
        setWanted("missing")
      }}
    />
  )
}
