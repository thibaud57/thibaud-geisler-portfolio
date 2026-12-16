import { LayoutDashboard } from "lucide-react"
import Link from "next/link"
import { notFound } from "next/navigation"

import { AdminFormContent, AdminFormPage } from "@/components/layout/admin/AdminFormPage"
import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { OpportunityForm } from "@/components/features/admin/opportunities/OpportunityForm"
import { OpportunityInterviewsCard } from "@/components/features/admin/opportunities/OpportunityInterviewsCard"
import { Button } from "@/components/ui/button"
import { ADMIN_OPPORTUNITIES_PATH } from "@/lib/admin/routes"
import { OPPORTUNITY_PAGE_SKELETON } from "@/components/features/admin/opportunities/opportunity-table-widths"
import { getCurrentUser } from "@/lib/get-current-user"
import { MISSION_LINK_LABEL, missionHrefOf } from "@/lib/missions/missions"
import { findCompanyOptions } from "@/server/queries/companies"
import { findOpportunityByIdForAdmin } from "@/server/queries/opportunities"
import { findPersonOptionsWithLeadRole } from "@/server/queries/persons"

async function EditOpportunitySection({ id }: { id: string }) {
  const [opportunity, referrerOptions, companyOptions] = await Promise.all([
    findOpportunityByIdForAdmin(id),
    findPersonOptionsWithLeadRole(),
    findCompanyOptions(),
  ])
  if (!opportunity) notFound()
  const missionHref = missionHrefOf(opportunity)

  return (
    <AdminFormContent
      breadcrumb={[
        { label: "Opportunités", href: ADMIN_OPPORTUNITIES_PATH },
        { label: opportunity.title },
      ]}
    >
      <OpportunityForm
        opportunity={opportunity}
        referrerOptions={referrerOptions}
        companyOptions={companyOptions}
        relatedCards={<OpportunityInterviewsCard opportunity={opportunity} />}
        actions={
          missionHref ? (
            <Button variant="outline" asChild>
              <Link href={missionHref}>
                <LayoutDashboard aria-hidden data-icon="inline-start" />
                <CompactLabel>{MISSION_LINK_LABEL}</CompactLabel>
              </Link>
            </Button>
          ) : null
        }
      />
    </AdminFormContent>
  )
}

export default async function EditOpportunityPage({
  params,
}: PageProps<"/admin/opportunites/[id]">) {
  await getCurrentUser()
  const { id } = await params

  return (
    <AdminFormPage skeleton={OPPORTUNITY_PAGE_SKELETON}>
      <EditOpportunitySection id={id} />
    </AdminFormPage>
  )
}
