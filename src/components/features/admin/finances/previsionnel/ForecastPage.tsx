"use client"

import { useState } from "react"

import { CumulativeChart } from "@/components/features/admin/finances/previsionnel/CumulativeChart"
import { ForecastIndicators } from "@/components/features/admin/finances/previsionnel/ForecastIndicators"
import { ForecastTable } from "@/components/features/admin/finances/previsionnel/ForecastTable"
import { ScenarioCards } from "@/components/features/admin/finances/previsionnel/ScenarioCards"
import { PeriodSelect } from "@/components/features/admin/table/PeriodSelect"
import { AdminPageShell } from "@/components/layout/admin/AdminPageShell"
import { yearLabel } from "@/lib/finances/forecast-views"
import { scenarioYear } from "@/lib/finances/scenarios"
import type { ForecastData } from "@/server/queries/forecast"

export function ForecastPage({ today, years, scenarios }: ForecastData) {
  const currentYear = today.getUTCFullYear()
  // Sans choix, l'écran suit l'année du jour : au 1er janvier il passe seul à la suivante.
  const [chosenYear, setChosenYear] = useState<number | null>(null)
  const findYear = (wanted: number | null) => years.find((candidate) => candidate.year === wanted)
  // Une année choisie peut disparaître d'une relecture, celle du jour jamais.
  const year = findYear(chosenYear) ?? findYear(currentYear)
  if (!year) throw new Error(`Forecast year ${currentYear} is missing`)
  const current = year.year === currentYear
  const options = years.map((candidate) => String(candidate.year))

  return (
    <AdminPageShell
      title={`Prévisionnel ${year.year}`}
      subtitle="Le produit compte le travail du mois, l'encaissé l'argent arrivé sur le compte."
      actions={
        <PeriodSelect
          value={String(year.year)}
          onChange={(value) => {
            setChosenYear(Number(value))
          }}
          values={options}
          labels={Object.fromEntries(
            years.map((candidate) => [String(candidate.year), yearLabel(candidate.year, today)]),
          )}
        />
      }
    >
      <ForecastIndicators year={year} current={current} />
      <CumulativeChart year={year} />
      <ForecastTable key={year.year} months={year.months} />
      {current ? <ScenarioCards scenarios={scenarios} year={scenarioYear(today)} /> : null}
    </AdminPageShell>
  )
}
