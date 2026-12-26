import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import type { ThresholdView } from "@/lib/finances/treasury-views"

export function TreasuryAlerts({ alerts }: { alerts: readonly ThresholdView[] }) {
  return alerts.map(({ key, title, action }) => (
    <Alert key={key} variant="warning">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{action}</AlertDescription>
    </Alert>
  ))
}
