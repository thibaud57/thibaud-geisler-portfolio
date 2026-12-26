import { ForecastPage } from "@/components/features/admin/finances/previsionnel/ForecastPage"
import { getCurrentUser } from "@/lib/get-current-user"
import { findForecastForAdmin } from "@/server/queries/forecast"

export default async function AdminForecastPage() {
  await getCurrentUser()
  const forecast = await findForecastForAdmin(new Date())

  return <ForecastPage {...forecast} />
}
