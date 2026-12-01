import { Sparkles } from "lucide-react"

import { PageJobButtonSlot } from "@/components/features/admin/agents/JobButtonSlot"
import { ReviewFormDialog } from "@/components/features/admin/weekly-reviews/ReviewFormDialog"
import { ReviewsTable } from "@/components/features/admin/weekly-reviews/ReviewsTable"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { ADMIN_HEADER_ACTIONS_CLASS } from "@/components/layout/admin/AdminPageShell"
import { reviewSkeletonWidths } from "@/components/features/admin/weekly-reviews/review-table-widths"
import { REVIEW_VIEW_PAGES, type ReviewView } from "@/lib/crm/review-views"
import { findAllWeeklyReviewsForAdmin } from "@/server/queries/weekly-reviews"

async function ReviewsSection({ view }: { view: ReviewView }) {
  const reviews = await findAllWeeklyReviewsForAdmin()
  return <ReviewsTable reviews={reviews} view={view} />
}

// L'action se lit « Préparer avec l'agent » : l'icône d'assistance remplace celle du job.
const PREPARE_ICON = <Sparkles aria-hidden data-icon="inline-start" />

interface Props {
  view: ReviewView
}

export function ReviewsViewPage({ view }: Props) {
  const { title, subtitle } = REVIEW_VIEW_PAGES[view]

  return (
    <AdminListPage
      title={title}
      subtitle={subtitle}
      actions={
        <span className={ADMIN_HEADER_ACTIONS_CLASS}>
          <PageJobButtonSlot
            job="WEEKLY_REVIEW"
            label="Préparer avec l'agent"
            icon={PREPARE_ICON}
          />
          <ReviewFormDialog review={null} />
        </span>
      }
      skeletonWidths={reviewSkeletonWidths(view)}
    >
      <ReviewsSection view={view} />
    </AdminListPage>
  )
}
