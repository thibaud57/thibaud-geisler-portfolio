import { AuditsViewPage } from "@/components/features/admin/dev/audits/AuditsViewPage"
import { getCurrentUser } from "@/lib/get-current-user"

export default async function AdminDevFindingsPage() {
  await getCurrentUser()

  return <AuditsViewPage view="findings" />
}
