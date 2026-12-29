import { WIDE_CARDS_GRID } from "@/components/features/admin/display/cards-grid"
import { CardLine } from "@/components/features/admin/display/CardLine"
import { EmptyNote } from "@/components/features/admin/display/EmptyNote"
import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { DeleteScenarioDialog } from "@/components/features/admin/finances/previsionnel/DeleteScenarioDialog"
import { ScenarioFormDialog } from "@/components/features/admin/finances/previsionnel/ScenarioFormDialog"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { formatDays } from "@/lib/crm/opportunities"
import { formatBasisPoints, formatShare, formatWholeEuros } from "@/lib/currency"
import { scenarioRhythm } from "@/lib/finances/forecast-views"
import { SCENARIO_FIELD_LABELS, type ScenarioFigures } from "@/lib/finances/scenarios"
import { SECTION_TITLE_CLASS } from "@/lib/typography"
import type { ForecastData } from "@/server/queries/forecast"

type Scenario = ForecastData["scenarios"][number]

function ceilingHint({ ceiling }: ScenarioFigures): string | null {
  if (ceiling === null) return null
  return ceiling.tone === "destructive"
    ? "au-dessus du plafond micro"
    : `${formatShare(ceiling.share * 100)} du plafond micro`
}

function ScenarioCard({ scenario, year }: { scenario: Scenario; year: number }) {
  const { figures } = scenario
  const { levies } = figures

  return (
    <Card>
      <CardHeader>
        <CardTitle>{scenario.name}</CardTitle>
        <CardDescription>{scenarioRhythm(scenario)}</CardDescription>
        <CardAction className="inline-flex">
          <ScenarioFormDialog scenario={scenario} year={year} />
          <DeleteScenarioDialog scenario={scenario} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <CardLine label={SCENARIO_FIELD_LABELS.days}>{formatDays(figures.days)}</CardLine>
        <CardLine label={SCENARIO_FIELD_LABELS.revenue} hint={ceilingHint(figures)}>
          {formatWholeEuros(figures.revenueCents)}
        </CardLine>
        <CardLine
          label={SCENARIO_FIELD_LABELS.levies}
          hint={levies ? formatBasisPoints(levies.rateBp) : null}
        >
          {levies ? formatWholeEuros(levies.contributionsCents + levies.taxCents) : <EmptyValue />}
        </CardLine>
        <Separator />
        <CardLine
          label={SCENARIO_FIELD_LABELS.monthlyNet}
          hint={levies ? `${formatWholeEuros(levies.netCents)} sur l'année` : null}
        >
          {levies ? (
            <span className="font-medium">{formatWholeEuros(levies.monthlyNetCents)}</span>
          ) : (
            <EmptyValue />
          )}
        </CardLine>
      </CardContent>
    </Card>
  )
}

interface Props {
  scenarios: ForecastData["scenarios"]
  // L'année qui suit le jour de lecture.
  year: number
}

export function ScenarioCards({ scenarios, year }: Props) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className={SECTION_TITLE_CLASS}>Scénarios {year}</h2>
          <p className="text-sm text-muted-foreground">
            Des hypothèses, sans effet sur les autres écrans.
          </p>
        </div>
        <ScenarioFormDialog scenario={null} year={year} />
      </div>
      {scenarios.length === 0 ? (
        <EmptyNote>Aucun scénario pour le moment.</EmptyNote>
      ) : (
        <div className={WIDE_CARDS_GRID}>
          {scenarios.map((scenario) => (
            <ScenarioCard key={scenario.id} scenario={scenario} year={year} />
          ))}
        </div>
      )}
    </section>
  )
}
