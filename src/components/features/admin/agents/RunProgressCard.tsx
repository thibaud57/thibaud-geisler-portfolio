import { CardHeading } from "@/components/features/admin/detail/CardHeading"
import { Card, CardContent } from "@/components/ui/card"
import type { RunTask } from "@/lib/agent-jobs/run-progress"

import { RunProgressList } from "./RunProgressList"

interface Props {
  description: string | null
  tasks: readonly RunTask[]
}

export function RunProgressCard({ description, tasks }: Props) {
  return (
    <Card size="sm">
      <CardHeading title="Avancement" description={description} />
      {tasks.length === 0 ? null : (
        <CardContent>
          <RunProgressList tasks={tasks} />
        </CardContent>
      )}
    </Card>
  )
}
