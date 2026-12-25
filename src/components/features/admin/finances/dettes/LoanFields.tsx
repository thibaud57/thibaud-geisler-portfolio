import { CompanyCombobox } from "@/components/features/admin/form/CompanyCombobox"
import { DateField } from "@/components/features/admin/form/DateField"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { NotesField } from "@/components/features/admin/form/NotesField"
import { NumberField } from "@/components/features/admin/form/NumberField"
import { RadioField } from "@/components/features/admin/form/RadioField"
import { ReadOnlyField } from "@/components/features/admin/form/ReadOnlyField"
import { SelectField } from "@/components/features/admin/form/SelectField"
import type { LoanDirection, LoanKind } from "@/generated/prisma/client"
import { formatEuroCents } from "@/lib/currency"
import { dateOnlyToLocal } from "@/lib/date-time"
import {
  balanceDayFor,
  isPrivateLoan,
  latestBalance,
  LOAN_COUNTERPARTY_LABELS,
  LOAN_DIRECTION_LABELS,
  LOAN_DIRECTIONS,
  LOAN_FIELD_LABELS as LABELS,
  LOAN_KIND_ICONS,
  LOAN_KIND_LABELS,
  LOAN_KINDS,
  LOAN_PHASE_NATURE_LABELS,
  loanLenders,
  phaseOn,
  writablePhase,
  type LoanPhaseLine,
} from "@/lib/finances/loans"
import { hundredths } from "@/lib/schemas/fields"
import type { LoanFormState } from "@/server/actions/loans.types"
import type { CompanyOption } from "@/server/queries/companies"
import type { AdminLoan } from "@/server/queries/finances"

// Ce que ses contrôles exigent ou qui survit à un changement de champ ; le reste est non contrôlé.
export interface LoanValue {
  readonly kind: LoanKind
  readonly direction: LoanDirection
  readonly companyId: string | null
  readonly counterpartyName: string
  readonly startedOn: Date | undefined
  readonly balanceOn: Date | undefined
  // Une date choisie à la main ne suit plus le montant.
  readonly balanceOnChosen: boolean
}

export function loanValueOf(loan: AdminLoan | null, today: Date): LoanValue {
  return {
    kind: loan?.kind ?? "CONSOMMATION",
    direction: loan?.direction ?? "EMPRUNTE",
    companyId: loan?.company?.id ?? null,
    counterpartyName: loan?.counterpartyName ?? "",
    startedOn: loan ? dateOnlyToLocal(loan.startedOn) : undefined,
    balanceOn: dateOnlyToLocal(loan ? latestBalance(loan).on : today),
    balanceOnChosen: false,
  }
}

interface Props {
  idPrefix: string
  // null : création.
  loan: AdminLoan | null
  companies: readonly CompanyOption[]
  today: Date
  value: LoanValue
  onChange: (value: LoanValue) => void
  errors: LoanFormState["errors"]
}

interface SituationProps {
  id: string
  name: "paymentCents" | "insuranceCents" | "rateBp"
  label: string
  placeholder: string
  help?: string
  max?: number
  errors: readonly string[] | undefined
  // Valeur enregistrée, vide sans phase du jour.
  stored: number | null
  // Raison de la lecture seule, `null` quand le champ se saisit.
  lock: string | null
  format: (stored: number) => string
}

// Hors amortissement, la phase du jour ne s'écrit pas d'ici : le champ se lit, sa valeur part quand même.
function SituationField({ stored, lock, format, name, help, errors, ...field }: SituationProps) {
  if (lock === null) {
    return (
      <NumberField
        {...field}
        name={name}
        decimal
        min={0}
        step={0.01}
        defaultValue={hundredths(stored)}
        help={help}
        errors={errors}
      />
    )
  }
  return (
    <>
      <ReadOnlyField
        id={field.id}
        label={field.label}
        value={stored === null ? "" : format(stored)}
        help={lock}
      />
      <input type="hidden" name={name} value={hundredths(stored ?? 0)} />
    </>
  )
}

const lockOf = (phase: LoanPhaseLine | null): string | null => {
  if (phase === null) return "Aucune phase en cours"
  return writablePhase(phase) ? null : `Phase en cours : ${LOAN_PHASE_NATURE_LABELS[phase.nature]}`
}

const rateText = (rateBp: number) => (rateBp / 100).toLocaleString("fr-FR")

export function LoanFields({ idPrefix, loan, companies, today, value, onChange, errors }: Props) {
  const phase = loan ? phaseOn(loan.phases, today) : null
  const lock = loan ? lockOf(phase) : null
  const balance = loan ? latestBalance(loan) : null
  const counterpartyLabel = LOAN_COUNTERPARTY_LABELS[value.direction]
  const lenders = loanLenders(companies, loan?.company?.id ?? null)

  return (
    <>
      <FieldInput
        id={`${idPrefix}-name`}
        name="name"
        label={LABELS.name}
        defaultValue={loan?.name ?? ""}
        placeholder="Prêt auto"
        errors={errors.name}
      />
      <SelectField
        id={`${idPrefix}-kind`}
        name="kind"
        label={LABELS.kind}
        options={LOAN_KINDS}
        labels={LOAN_KIND_LABELS}
        icons={LOAN_KIND_ICONS}
        value={value.kind}
        onValueChange={(kind) => {
          onChange({ ...value, kind })
        }}
        errors={errors.kind}
      />
      <RadioField
        id={`${idPrefix}-direction`}
        name="direction"
        label={LABELS.direction}
        options={LOAN_DIRECTIONS}
        labels={LOAN_DIRECTION_LABELS}
        value={value.direction}
        onValueChange={(direction) => {
          onChange({ ...value, direction })
        }}
        errors={errors.direction}
      />
      {isPrivateLoan(value.kind) ? (
        <FieldInput
          id={`${idPrefix}-counterpartyName`}
          name="counterpartyName"
          label={counterpartyLabel}
          value={value.counterpartyName}
          onChange={(event) => {
            onChange({ ...value, counterpartyName: event.target.value })
          }}
          placeholder="Jane Doe"
          errors={errors.counterpartyName}
        />
      ) : (
        <CompanyCombobox
          id={`${idPrefix}-companyId`}
          label={counterpartyLabel}
          options={lenders}
          value={value.companyId}
          onChange={(companyId) => {
            onChange({ ...value, companyId })
          }}
          nullable={false}
          errors={errors.companyId}
        />
      )}
      <NumberField
        id={`${idPrefix}-capitalCents`}
        name="capitalCents"
        label={LABELS.capital}
        decimal
        min={0}
        step={0.01}
        placeholder="9000"
        defaultValue={hundredths(loan?.capitalCents ?? null)}
        errors={errors.capitalCents}
      />
      <DateField
        id={`${idPrefix}-startedOn`}
        name="startedOn"
        label={LABELS.startedOn}
        value={value.startedOn}
        onChange={(startedOn) => {
          onChange({ ...value, startedOn })
        }}
        required
        errors={errors.startedOn}
      />
      <NumberField
        id={`${idPrefix}-balanceCents`}
        name="balanceCents"
        label={LABELS.balance}
        decimal
        min={0}
        step={0.01}
        placeholder="5405,93"
        defaultValue={hundredths(balance?.balanceCents ?? null)}
        // À la création, la date est déjà celle du jour.
        onChange={(event) => {
          if (!balance || value.balanceOnChosen) return
          const day = balanceDayFor(event.target.value, balance, today)
          onChange({ ...value, balanceOn: dateOnlyToLocal(day) })
        }}
        help="Le dernier chiffre donné par la banque"
        errors={errors.balanceCents}
      />
      <DateField
        id={`${idPrefix}-balanceOn`}
        name="balanceOn"
        label={LABELS.balanceOn}
        value={value.balanceOn}
        onChange={(balanceOn) => {
          onChange({ ...value, balanceOn, balanceOnChosen: true })
        }}
        required
        errors={errors.balanceOn}
      />
      <SituationField
        id={`${idPrefix}-paymentCents`}
        name="paymentCents"
        label={LABELS.payment}
        placeholder="180"
        help="Hors assurance"
        stored={phase?.paymentCents ?? null}
        lock={lock}
        format={formatEuroCents}
        errors={errors.paymentCents}
      />
      <SituationField
        id={`${idPrefix}-insuranceCents`}
        name="insuranceCents"
        label={LABELS.insurance}
        placeholder="4"
        help="Vide : pas d'assurance"
        stored={phase?.insuranceCents ?? null}
        lock={lock}
        format={formatEuroCents}
        errors={errors.insuranceCents}
      />
      <SituationField
        id={`${idPrefix}-rateBp`}
        name="rateBp"
        label={LABELS.rate}
        placeholder="3,9"
        max={100}
        stored={phase?.rateBp ?? null}
        lock={lock}
        format={rateText}
        errors={errors.rateBp}
      />
      <NumberField
        id={`${idPrefix}-chargeDay`}
        name="chargeDay"
        label={LABELS.chargeDay}
        min={1}
        max={31}
        step={1}
        placeholder="10"
        defaultValue={loan?.chargeDay ?? ""}
        errors={errors.chargeDay}
      />
      <div className="sm:col-span-2">
        <NotesField
          id={`${idPrefix}-notes`}
          label={LABELS.notes}
          defaultValue={loan?.notes}
          placeholder="Une précision utile"
          errors={errors.notes}
        />
      </div>
    </>
  )
}
